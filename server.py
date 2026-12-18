"""Run with python server.py. Set OPENNOTE_DB to change the database location."""
import hashlib
import json
import hmac
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
from threading import Lock, BoundedSemaphore
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from contextlib import closing

from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import RedirectResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
import uvicorn
from catalog import router as catalog_router, lookup

root = Path(__file__).parent.resolve()
dbfile = Path(os.getenv("OPENNOTE_DB", Path.home()/".opennote"/"accounts.sqlite3"))
dbfile.parent.mkdir(exist_ok=True, mode=0o700, parents=True)
dbfile.touch(mode=0o600,exist_ok=True)
cookie = "opennote_session"
app = FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
app.include_router(catalog_router)
mobile = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount('/music/mobile', mobile)
lock = Lock()
hash_slots = BoundedSemaphore(3)
attempts = {}
lifetime = 7 * 86400

def connect():
    db = sqlite3.connect(dbfile,timeout=4)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db

with closing(connect()) as db:
    db.executescript("""
    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, salt BLOB NOT NULL,
      verifier BLOB NOT NULL, avatar INTEGER NOT NULL, song INTEGER NOT NULL,
      email TEXT, updates INTEGER NOT NULL DEFAULT 0, sharing INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, uid INTEGER REFERENCES profiles(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS mobile_keys (
      token TEXT PRIMARY KEY, uid INTEGER UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS friends (
        sender INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        recipient INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        accepted INTEGER NOT NULL DEFAULT 0, CHECK(sender != recipient),
        PRIMARY KEY(sender,recipient));
    CREATE UNIQUE INDEX IF NOT EXISTS friendship ON friends(min(sender,recipient),max(sender,recipient));
    """)

    columns = {r['name'] for r in db.execute('PRAGMA table_info(profiles)')}
    if 'bio' not in columns:
        db.execute("ALTER TABLE profiles ADD COLUMN bio TEXT NOT NULL DEFAULT ''")
    if 'share_bio' not in columns:
        db.execute("ALTER TABLE profiles ADD COLUMN share_bio INTEGER NOT NULL DEFAULT 0")
    if 'genres' not in columns:
        db.execute("ALTER TABLE profiles ADD COLUMN genres TEXT NOT NULL DEFAULT ''")
    if 'badges' not in columns:
        db.execute("ALTER TABLE profiles ADD COLUMN badges TEXT NOT NULL DEFAULT '[]'")
    if 'note_text' not in columns:
        db.execute("ALTER TABLE profiles ADD COLUMN note_text TEXT NOT NULL DEFAULT ''")
    if 'apple' not in columns:
        db.execute("ALTER TABLE profiles ADD COLUMN apple TEXT")
        if 'spotify' in columns:
            db.execute("""UPDATE profiles SET apple=spotify WHERE json_valid(spotify)
                       AND json_type(spotify,'$.appleId')='integer'""")
    if 'display' not in columns:
        db.execute("ALTER TABLE profiles ADD COLUMN display TEXT NOT NULL DEFAULT ''")

@mobile.exception_handler(RequestValidationError)
@app.exception_handler(RequestValidationError)
async def invalid_input(req, exc):
    return JSONResponse({'detail':'invalid account details.'},400)

@app.middleware("http")
async def protect(req:Request, call_next):
    api = req.url.path.startswith('/music/api/')
    if api and req.method == 'POST':
        # The cookie API requires a same-origin JSON request.
        if (req.headers.get('x-opennote')!='1' or req.headers.get('sec-fetch-site','same-origin')!='same-origin'
            or req.headers.get('content-type','').split(';')[0]!='application/json'):
            return JSONResponse({'detail':'invalid request'},403)
        if not req.headers.get('content-length','').isdigit() or int(req.headers['content-length'])>4096:
            return JSONResponse({'detail':'request too large'},413)
    response = await call_next(req)
    if req.url.path.startswith('/music'):
        response.headers.update({
         'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data: https://is1-ssl.mzstatic.com https://is2-ssl.mzstatic.com https://is3-ssl.mzstatic.com https://is4-ssl.mzstatic.com https://is5-ssl.mzstatic.com; connect-src 'self' https://audio-ssl.itunes.apple.com; media-src 'self' blob: https://audio-ssl.itunes.apple.com; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
         'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
         'Permissions-Policy':'microphone=(), camera=(), geolocation=()'})
    if api: response.headers['Cache-Control']='no-store'
    return response

# iOS loads the bundle from file: and Android uses WebViewAssetLoader's
# origin. Neither origin authenticates a device. These routes ignore cookies.
mobile_origins = ['null', 'https://appassets.androidplatform.net']


@mobile.middleware('http')
async def guard_mobile(req: Request, call_next):
    if req.headers.get('origin') not in [None, *mobile_origins]:
        return JSONResponse({'detail':'invalid origin'}, 403)
    if req.method == 'POST':
        if req.headers.get('content-type','').split(';')[0] != 'application/json':
            return JSONResponse({'detail':'expected json'}, 415)
        if not req.headers.get('content-length','').isdigit() or int(req.headers['content-length']) > 4096:
            return JSONResponse({'detail':'request too large'}, 413)
    response = await call_next(req)
    response.headers['Cache-Control'] = 'no-store'
    return response


mobile.add_middleware(CORSMiddleware, allow_origins=mobile_origins,
                      allow_methods=['GET','POST'], allow_headers=['Authorization','Content-Type'])


class Preferences(BaseModel):
    model_config = ConfigDict(extra='forbid',strict=True)
    avatar: int = Field(ge=0,le=5)
    song: int = Field(ge=0,le=5)
    noteStart: float = Field(default=0,ge=0,lt=30)
    appleId: int | None = Field(default=None, ge=1, lt=10**12)
    noteText: str | None = Field(default=None, max_length=120)
    genres: str | None = Field(default=None,max_length=120)
    display: str = Field(default='',max_length=24)
    bio: str | None = Field(default=None,max_length=160)
    shareBio: bool | None = None
    updates: bool = False
    sharing: bool = False
    email: str = Field(default='',max_length=254)

class Credentials(BaseModel):
    model_config = ConfigDict(extra='forbid',strict=True)
    name: str = Field(max_length=20)
    genres: str | None = Field(default=None,max_length=120)
    display: str = Field(default='',max_length=24)
    password: str = Field(max_length=128)
    signup: bool
    avatar: int = Field(ge=0,le=5)
    song: int = Field(ge=0,le=5)
    noteStart: float = Field(default=0,ge=0,lt=30)
    appleId: int | None = Field(default=None, ge=1, lt=10**12)
    noteText: str | None = Field(default=None, max_length=120)
    accepted: bool = False

def digest(value):
    return hashlib.sha256(value.encode()).digest()

def token(req):
    return digest(req.cookies.get(cookie,''))

def device_key(req):
    auth = req.headers.get('authorization', '')
    if not re.fullmatch(r'Bearer [a-f0-9]{64}', auth):
        raise HTTPException(401, 'invalid device key.')
    return digest(auth[7:])


def user(db, req):
    if req.app is mobile:
        row = db.execute('SELECT p.* FROM profiles p JOIN mobile_keys k ON k.uid=p.id WHERE k.token=?',
                         (device_key(req),)).fetchone()
        if not row:
            raise HTTPException(401, 'reconnect your username from profile.')
        return row
    return db.execute('SELECT p.* FROM profiles p JOIN sessions s ON p.id=s.uid WHERE s.token=? AND s.expires>?',(token(req),time.time())).fetchone()

def apple_note(song_id, start, previous=None, country=None):
    if song_id is None:
        return None
    if previous and json.loads(previous)['appleId'] == song_id:
        return json.dumps({**json.loads(previous),"noteStart":start})
    # Resolve media URLs from a catalog ID on the server.
    track = lookup(song_id, country) if country else lookup(song_id)
    return json.dumps({**track,"noteStart":start}, separators=(',', ':'))


def bio_text(value):
    text = value.strip().lower()
    if len(text) > 160 or re.search(r'[\x00-\x09\x0b-\x1f\x7f]', text):
        raise HTTPException(400,'use up to 160 characters for your bio.')
    return text

def note_text(value):
    text = (value or '').strip().lower()
    if len(text) > 120 or re.search(r'[\x00-\x09\x0b-\x1f\x7f]', text):
        raise HTTPException(400,'use up to 120 characters of plain text.')
    return text


def music_genres(value):
    names=list(dict.fromkeys(' '.join(g.lower().split()) for g in re.split('[,;，]',value or '') if g.strip()))
    if (not 1<=len(names)<=8 or len(', '.join(names))>120 or
        any(not re.fullmatch(r"[\w &+.'’()/-]{1,32}",g) or not any(c.isalnum() for c in g) for g in names)):
        raise HTTPException(400,'enter 1–8 genres, separated by commas.')
    return ', '.join(names)

def role(row):
    # Self-hosted installations bind the owner to one specific account.
    owner=os.getenv('OPENNOTE_OWNER_LIBRARY','')
    return 'owner' if owner and hmac.compare_digest(owner,hashlib.sha256(row['salt']).hexdigest()) else 'member'

def view(row):
    if row is None: return None
    return dict(bio=row['bio'],shareBio=bool(row['share_bio']),genres=row['genres'],role=role(row),badges=json.loads(row['badges']),noteText=row['note_text'],apple=json.loads(row['apple']) if row['apple'] else None,
                display=row['display'],library=hashlib.sha256(row['salt']).hexdigest(),name=row['name'],avatar=row['avatar'],song=row['song'],email=row['email'] or '',
                updates=bool(row['updates']),sharing=bool(row['sharing']))

@app.get('/music/api/me')
def me(req:Request):
    with closing(connect()) as db:
        return {'me':view(user(db,req))}

def contacts(db, uid):
    rows = db.execute("""
        SELECT p.name, p.avatar, p.display, CASE WHEN f.accepted=1 AND p.share_bio=1 THEN p.bio ELSE '' END AS bio, CASE WHEN f.accepted=1 THEN p.badges END AS badges,
          CASE WHEN f.accepted=1 AND p.sharing=1 THEN p.song END AS song,
          CASE WHEN f.accepted=1 AND p.sharing=1 THEN p.apple END AS apple,
          CASE WHEN f.accepted=1 AND p.sharing=1 THEN p.note_text ELSE '' END AS noteText,
          CASE WHEN f.accepted=1 THEN 'friend'
               WHEN f.sender=? THEN 'sent' ELSE 'received' END AS status
        FROM friends f JOIN profiles p
        ON p.id=CASE WHEN f.sender=? THEN f.recipient ELSE f.sender END
        WHERE f.sender=? OR f.recipient=? ORDER BY f.rowid DESC
        """, (uid,)*4)
    return [{**row, 'badges':json.loads(row['badges'] or '[]'), 'apple': json.loads(row['apple']) if row['apple'] else None} for row in rows]

@mobile.get('/notes')
@app.get('/music/api/notes')
def notes(req:Request):
    with closing(connect()) as db:
        row = user(db,req)
        return contacts(db,row['id']) if row else []

class FriendAction(BaseModel):
    model_config = ConfigDict(extra='forbid',strict=True)
    name: str = Field(pattern=r'^[a-z0-9_]{3,20}$')
    action: str = Field(pattern=r'^(invite|accept|remove)$')

@mobile.post('/friends')
@app.post('/music/api/friends')
def connect_friend(req:Request, action:FriendAction):
    with closing(connect()) as db, db:
        me=user(db,req)
        if not me: raise HTTPException(401,'please log in again.')
        uid=me['id']
        if action.action=='invite':
            with lock:
                window=attempts.setdefault(('friends',uid),[time.time(),0])
                if window[0]<time.time()-180: window[:]=[time.time(),0]
                window[1]+=1
                if window[1]>15: raise HTTPException(429,'please wait before adding more friends.')
        target=db.execute('SELECT id FROM profiles WHERE name=?',(action.name,)).fetchone()
        if not target or target['id']==uid: raise HTTPException(400,'check your friend’s username.')
        other=target['id']
        if action.action=='invite':
            try:
                db.execute('INSERT INTO friends(sender,recipient) VALUES (?,?)',(uid,other))
            except sqlite3.IntegrityError:
                raise HTTPException(409,'already connected or a request is pending.')
        elif action.action=='accept':
            result=db.execute('UPDATE friends SET accepted=1 WHERE sender=? AND recipient=? AND accepted=0',(other,uid))
            if not result.rowcount: raise HTTPException(409,'request no longer pending.')
        else:
            db.execute('DELETE FROM friends WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)',(other,uid,uid,other))
        return contacts(db,uid)

def display_name(value):
    display=value.strip().lower()
    if display and (len(display)>24 or not re.fullmatch(r"[\w .’'-]+",display)):
        raise HTTPException(400,'use letters, numbers, spaces or simple punctuation for your display name.')
    return display

@app.post('/music/api/auth')
def auth(req:Request, credentials:Credentials):
    name=credentials.name.strip().lower()
    pwd=credentials.password
    if not re.fullmatch('[a-z0-9_]{3,20}',name) or not 10<=len(pwd)<=128:
        raise HTTPException(400,'use 3–20 letters, numbers or underscores and a password of at least 10 characters.')
    now = time.time()
    with lock:
        for key in list(attempts):
            if attempts[key][0]<now-180: del attempts[key]
        for key,limit in [(('ip',req.client.host),45),(('name',name),10)]:
            window=attempts.setdefault(key,[now,0])
            window[1]+=1
            if window[1]>limit: raise HTTPException(429,'too many tries. please wait three minutes.')
    if credentials.signup and not credentials.accepted: raise HTTPException(400,'please review the terms first.')
    with closing(connect()) as db, db:
        row=db.execute('SELECT * FROM profiles WHERE name=?',(name,)).fetchone()
        salt=row['salt'] if row else secrets.token_bytes(16)
        with hash_slots:
            check=hashlib.scrypt(pwd.encode(),salt=salt,n=32768,r=8,p=2,maxmem=67108864)
        if credentials.signup:
            apple = apple_note(credentials.appleId,credentials.noteStart)
            try:
                db.execute('INSERT INTO profiles (name,salt,verifier,avatar,song,apple,note_text,display,genres) VALUES(?,?,?,?,?,?,?,?,?)',
                           (name,salt,check,credentials.avatar,credentials.song,apple,note_text(credentials.noteText),display_name(credentials.display),music_genres(credentials.genres)))
            except sqlite3.IntegrityError:
                raise HTTPException(409,'that username is taken.')
            row=db.execute('SELECT * FROM profiles WHERE name=?',(name,)).fetchone()
        elif not row or not hmac.compare_digest(check,row['verifier']):
            raise HTTPException(401,'check your username and password.')
        secret=secrets.token_urlsafe(32)
        db.execute('DELETE FROM sessions WHERE expires<? OR token=?',(now,token(req)))
        db.execute('INSERT INTO sessions VALUES (?,?,?)',(digest(secret),row['id'],int(now)+lifetime))
        response=JSONResponse(view(row))
        response.set_cookie(cookie,secret,max_age=lifetime,httponly=True,samesite='strict',
                            path='/music/api/',secure=req.url.hostname not in ['localhost','127.0.0.1'])
        return response

@app.post('/music/api/settings')
def settings(req:Request,p:Preferences):
    display=display_name(p.display)
    if p.updates and not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',p.email):
        raise HTTPException(400,'enter a valid email address.')
    with closing(connect()) as db, db:
        row=user(db,req)
        if not row: raise HTTPException(401,'please log in again.')
        apple = apple_note(p.appleId, p.noteStart, row['apple'])
        text = row['note_text'] if p.noteText is None else note_text(p.noteText)
        db.execute('UPDATE profiles SET avatar=?,song=?,apple=?,note_text=?,email=?,updates=?,sharing=?,display=?,genres=?,bio=COALESCE(?,bio),share_bio=COALESCE(?,share_bio) WHERE id=?',
                   (p.avatar,p.song,apple,text,p.email if p.updates else None,p.updates,p.sharing,display,row['genres'] if p.genres is None else music_genres(p.genres),None if p.bio is None else bio_text(p.bio),p.shareBio,row['id']))
        return view(user(db,req))

class Username(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    name: str = Field(pattern=r'^[a-z0-9_]{3,20}$')


@mobile.post('/register')
def register_device(req: Request, data: Username):
    key = device_key(req)
    now = time.time()
    with lock:
        for ip in list(attempts):
            if attempts[ip][0] < now-180:
                del attempts[ip]
        window = attempts.setdefault(('register',req.client.host), [now,0])
        window[1] += 1
        if window[1] > 15:
            raise HTTPException(429, 'please wait before registering again.')
    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        existing = db.execute('SELECT name FROM profiles JOIN mobile_keys ON id=uid WHERE token=?',
                              (key,)).fetchone()
        if existing:
            return {'name': existing['name']}
        # Device identities have no password login.
        cursor = db.execute('INSERT OR IGNORE INTO profiles(name,salt,verifier,avatar,song) VALUES(?,?,?,?,?)',
                            (data.name,secrets.token_bytes(16),b'',0,0))
        if not cursor.rowcount:
            raise HTTPException(409, 'that username is taken. try another.')
        db.execute('INSERT INTO mobile_keys VALUES (?,?)', (key,cursor.lastrowid))
    return {'name': data.name}


class SharedNote(BaseModel):
    bio: str | None = Field(default=None, max_length=160)
    country: str | None = Field(default=None, pattern=r"^[a-z]{2}$")
    model_config = ConfigDict(extra='forbid', strict=True)
    sharing: bool
    noteText: str = Field(default='', max_length=120)
    appleId: int | None = Field(default=None, ge=1, lt=10**12)
    noteStart: float = Field(default=0, ge=0, lt=30)
    display: str = Field(default='', max_length=24)


@mobile.post('/share')
def share_note(req: Request, data: SharedNote):
    with closing(connect()) as db, db:
        row = user(db, req)
        song = apple_note(data.appleId,data.noteStart,row['apple'],data.country) if data.sharing else None
        text = note_text(data.noteText) if data.sharing else ''
        db.execute('''UPDATE profiles SET apple=?,note_text=?,display=?,sharing=?,bio=COALESCE(?,bio),share_bio=COALESCE(?,share_bio)
                      WHERE id=(SELECT uid FROM mobile_keys WHERE token=?)''',
                   (song,text,display_name(data.display),data.sharing,None if data.bio is None else bio_text(data.bio),None if data.bio is None else bool(data.bio),device_key(req)))
    return {'ok': True}


@mobile.post('/delete')
def delete_device(req: Request):
    with closing(connect()) as db, db:
        db.execute('DELETE FROM profiles WHERE id=(SELECT uid FROM mobile_keys WHERE token=?)',
                   (device_key(req),))
    return {'ok': True}


class Badge(BaseModel):
    model_config = ConfigDict(extra='forbid',strict=True)
    name: str = Field(pattern=r'^[a-z0-9_]{3,20}$')
    action: str = Field(pattern=r'^(award|remove)$')
    symbol: str = Field(pattern=r'^(star|heart|bolt|moon|disc|wave|diamond|music)$')
    label: str = Field(pattern=r'^[a-z0-9][a-z0-9 -]{0,23}$')

@app.post('/music/api/badges')
def grant_badge(req:Request,p:Badge):
    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        me=user(db,req)
        if not me or role(me)!='owner': raise HTTPException(403,'badge access required.')
        if p.label.strip()!=p.label or re.search(r'\b(owner|admin|verified|member|writer|listener|collector|staff|official)\b',p.label):
            raise HTTPException(400,'choose a custom badge name.')
        target=db.execute('SELECT badges FROM profiles WHERE name=?',(p.name,)).fetchone()
        if not target: raise HTTPException(404,'check the username.')
        badges=json.loads(target['badges'])
        updated=[b for b in badges if b['label']!=p.label]
        if p.action=='award': updated.append(dict(label=p.label,symbol=p.symbol))
        elif len(updated)==len(badges): raise HTTPException(404,'no badge with that name.')
        if len(updated)>8: raise HTTPException(400,'remove a badge first.')
        db.execute('UPDATE profiles SET badges=? WHERE name=?',(json.dumps(updated),p.name))
        return {'ok':True}

@app.post('/music/api/{action}')
def leave(req:Request,action:str):
    with closing(connect()) as db, db:
        if action=='delete':
            row=user(db,req)
            if not row: raise HTTPException(401,'please log in again.')
            db.execute('DELETE FROM profiles WHERE id=?',(row['id'],))
        elif action=='logout':
            db.execute('DELETE FROM sessions WHERE token=?',(token(req),))
        else: raise HTTPException(404)
        response=JSONResponse({'ok':True})
        response.delete_cookie(cookie,path='/music/api/')
        return response

@app.get('/music')
def music():
    return RedirectResponse('/music/')

app.mount('/music',StaticFiles(directory=root/'public',html=True),name='opennote')

@app.get('/')
def home():
    return RedirectResponse('/music/')

if __name__=='__main__':
    uvicorn.run(app,host='0.0.0.0',port=int(os.getenv('PORT','3000')),access_log=False)
