"""Public Apple song previews and optional portrait frames for album artwork."""
import json
import os
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from collections import deque, OrderedDict
from functools import lru_cache
from threading import Lock, BoundedSemaphore
from urllib.parse import urlencode, urlsplit, urljoin, parse_qs
from urllib.request import build_opener, HTTPRedirectHandler, Request

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

router = APIRouter(prefix='/music/api')
slots = BoundedSemaphore(4)
lock = Lock()
recent = deque()
art_url = re.compile(r'https://is[1-5]-ssl\.mzstatic\.com/image/thumb/[a-zA-Z0-9._%/~+-]+')
audio_url = re.compile(r'https://audio-ssl\.itunes\.apple\.com/itunes-assets/[a-zA-Z0-9._%/~+-]+\.m4a')


class AppleOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urlsplit(urljoin(req.full_url, newurl))
        if target.scheme != 'https' or target.netloc not in ('itunes.apple.com', 'music.apple.com', 'lrclib.net'):
            raise ValueError('unexpected redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def read(url, *, token=None):
    with lock:
        now = time.monotonic()
        while recent and recent[0] < now - 60:
            recent.popleft()
        if len(recent) >= 36:
            raise HTTPException(429, 'please try again in a minute.')
        recent.append(now)
    if not slots.acquire(False):
        raise HTTPException(503, 'please retry in a moment.')
    try:
        req = Request(url, headers={'Accept-Language': 'en-US','User-Agent':'opennote music player/1.0'})
        if token:
            if urlsplit(url).netloc != 'api.music.apple.com' or not url.startswith('https://'):
                raise ValueError('unexpected API host')
            req.add_unredirected_header('Authorization', 'Bearer ' + token)
        with build_opener(AppleOnly()).open(req, timeout=6) as res:
            return res.read(3_000_000).decode('utf-8', 'replace')
    except (OSError, ValueError):
        raise HTTPException(502, 'the music service is unavailable. try again later.')
    finally:
        slots.release()


class Search(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    term: str = Field(min_length=1, max_length=512)


def song(item, country='us'):
    album_id, song_id = item.get('collectionId'), item.get('trackId')
    src, art = item.get('previewUrl') or '', item.get('artworkUrl100') or ''
    if not (type(album_id) is int and type(song_id) is int and 0 < song_id < 10**12
            and 0 < album_id < 10**12 and isinstance(src, str) and isinstance(art, str)
            and audio_url.fullmatch(src) and art_url.fullmatch(art) and item.get('kind') == 'song'
            and all(isinstance(item.get(k), str) and item[k] for k in ('trackName','artistName','collectionName'))):
        return None
    return dict(id=f'apple-{song_id}', appleId=song_id, albumId=album_id, title=item['trackName'].lower(),
                artist=item['artistName'].lower(), album=item['collectionName'].lower(),
                thumb=art, cover=art.replace('/100x100bb.', '/1200x1200bb.'), src=src,
                store=f'https://music.apple.com/{country}/album/{album_id}?i={song_id}',
                preview=True, duration=30, fullDuration=round((item.get('trackTimeMillis') or 0)/1000),
                lines=[], bpm=84, genre=item.get('primaryGenreName') or '')


def music_song(item, country='us'):
    """Normalize an Apple Music API Song resource through the same URL checks."""
    attrs = item['attributes']
    albums = item.get('relationships', {}).get('albums', {}).get('data', [])
    album = albums[0]['id'] if albums else urlsplit(attrs['url']).path.rstrip('/').split('/')[-1]
    art = attrs['artwork']['url'].replace('{w}', '100').replace('{h}', '100').replace('{f}', 'jpg')
    return song(dict(kind='song', trackId=int(item['id']), collectionId=int(album),
                     trackName=attrs['name'], artistName=attrs['artistName'], collectionName=attrs['albumName'],
                     previewUrl=attrs['previews'][0]['url'], artworkUrl100=art,
                     trackTimeMillis=attrs.get('durationInMillis'), primaryGenreName=(attrs.get('genreNames') or [''])[0]), country)


def parse_link(term):
    # Extract only numerical IDs. Never fetch a submitted URL.
    if not re.match(r'^(?:https?://|music\.apple\.com/)', term, re.I):
        if len(term) > 170:
            raise HTTPException(400, 'try a shorter song title or artist name.')
        return 'search', term
    try:
        url = urlsplit(term if '://' in term else 'https://' + term)
        path = re.fullmatch(r'/(?:[a-z]{2}/)?(song|album|artist)/(?:[^/]+/)?([1-9][0-9]{0,11})/?', url.path)
        if url.scheme == 'https' and url.netloc.lower() == 'music.apple.com' and path:
            query = parse_qs(url.query, keep_blank_values=True)
            if path[1] != 'album':
                return path[1], int(path[2])
            if 'i' not in query:
                return 'album', int(path[2])
            if re.fullmatch(r'[1-9][0-9]{0,11}', query['i'][0]):
                return 'song', int(query['i'][0])
    except ValueError:
        pass
    raise HTTPException(400, 'paste an apple music song, album or artist link, or search by name.')


def fetch_items(kind, value, token, country):
    if token:
        base = f'https://api.music.apple.com/v1/catalog/{country}/'
        if kind == 'search':
            url = base + 'search?' + urlencode({'term':value, 'types':'songs', 'limit':25, 'include[songs]':'artists'})
        elif kind == 'song':
            url = base + f'songs/{value}?include=albums'
        else:
            url = base + f'albums/{value}/tracks'
        data = json.loads(read(url, token=token))
        if kind == 'search':
            return data['results'].get('songs', {}).get('data', [])
        return data['data']
    if kind == 'search':
        path = 'search?' + urlencode(dict(term=value, entity='song', limit=200))
    elif kind in ('album','artist'):
        path = f'lookup?id={value}&entity=song&limit=200'
    else:
        path = f'lookup?id={value}'
    return json.loads(read('https://itunes.apple.com/' + path + '&country=' + country))['results']


# Only keep verified catalog metadata, never preview audio or user-supplied URLs.
tracks = OrderedDict()


def remember(rows):
    with lock:
        now = time.monotonic()
        for row in rows:
            tracks[row['appleId']] = (now, row)
            tracks.move_to_end(row['appleId'])
        while len(tracks) > 1024:
            tracks.popitem(last=False)


def search_key(text):
    return ''.join(c for c in unicodedata.normalize('NFD', text.casefold()) if not unicodedata.combining(c)).strip()


def store_results(kind, value, country):
    token = os.environ.get('APPLE_MUSIC_DEVELOPER_TOKEN', '').strip() if kind != 'artist' else ''
    for auth in ([token, ''] if token else ['']):
        try:
            items = fetch_items(kind, value, auth, country)
            rows = {}
            artist_id = None
            for item in items:
                try:
                    row = music_song(item, country) if auth else song(item, country)
                    if not row or (kind == 'song' and row['appleId'] != value) or (kind == 'album' and row['albumId'] != value):
                        continue
                    rows[row['appleId']] = row
                    if kind == 'search' and country == 'hu' and not artist_id and search_key(row['artist']) == search_key(value):
                        candidate = item['relationships']['artists']['data'][0]['id'] if auth else item.get('artistId')
                        if re.fullmatch(r'[1-9][0-9]{0,11}', str(candidate)):
                            artist_id = int(candidate)
                except (KeyError, IndexError, ValueError, TypeError, AttributeError):
                    continue
            if artist_id:
                try:
                    for track in store_results('artist', artist_id, country):
                        rows.setdefault(track['appleId'], track)
                except HTTPException:
                    pass  # Keep the name search if the artist lookup fails.
            if rows or not auth:
                return list(rows.values())
        except HTTPException as error:
            if not auth or error.status_code != 502:
                raise
        except (KeyError, ValueError, TypeError, AttributeError):
            if not auth:
                raise HTTPException(502, 'couldn’t read these results. try another search.')


def results(kind, value, preferred='us'):
    rows = {}
    if kind == 'search':
        with ThreadPoolExecutor(max_workers=2) as pool:
            searches = [pool.submit(store_results, kind, value, country) for country in ('hu', 'us')]
            failures = []
            for search in searches:
                try:
                    for track in search.result():
                        rows.setdefault(track['appleId'], track)
                except HTTPException as error:
                    failures.append(error)
            if len(failures) == len(searches):
                raise failures[0]
        match = search_key(value)
        songs = sorted(rows.values(), key=lambda t: 0 if search_key(t['artist']) == match else
                       1 if search_key(t['title']) == match else 2)
    else:
        try:
            songs = store_results(kind, value, preferred)
        except HTTPException as error:
            if error.status_code != 502:
                raise
            songs = []
        if not songs:
            songs = store_results(kind, value, 'hu' if preferred == 'us' else 'us')
    remember(songs)
    return songs


def lookup(song_id, preferred='us'):
    with lock:
        hit = tracks.get(song_id)
        if hit and time.monotonic() - hit[0] < 3600:
            return hit[1]
    matches = results('song', song_id, preferred)
    if not matches:
        raise HTTPException(404, 'this song has no available preview. try another release.')
    return matches[0]


@router.post('/catalog')
def catalog(data: Search):
    term = unicodedata.normalize('NFC', data.term.strip())
    if not term:
        raise HTTPException(400, 'enter a song or artist.')
    kind, value = parse_link(term)
    preferred = 'hu' if re.match(r'^(?:https://)?music\.apple\.com/hu/', term, re.I) else 'us'
    if kind == 'song':
        return [lookup(value, preferred)]
    return results(kind, value, preferred)


class Album(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    albumId: int = Field(ge=1, le=999999999999)


def portrait_frame(page):
    # Read only the album's public preview frame. Never execute page scripts.
    key = '"tallVideoArtwork":'
    start = page.find(key)
    if start == -1:
        return None
    try:
        artwork, _ = json.JSONDecoder().raw_decode(page[start+len(key):].lstrip())
        url = artwork['dictionary']['motionDetailTall']['previewFrame']['url']
        url = url.replace('{w}', '1200').replace('{h}', '1600').replace('{f}', 'jpg')
        if art_url.fullmatch(url):
            return url
    except (KeyError, ValueError, TypeError, AttributeError):
        return None


@lru_cache(maxsize=256)
def frame(album_id, hour):
    return portrait_frame(read(f'https://music.apple.com/us/album/{album_id}'))


@router.post('/portrait')
def portrait(data: Album):
    return {'portrait': frame(data.albumId, int(time.time() // 3600))}


class LyricQuery(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    recording: int | None = Field(default=None, ge=1, le=999999999)
    artist: str = Field(default='', max_length=160)
    title: str = Field(default='', max_length=190)
    album: str = Field(default='', max_length=170)
    duration: int = Field(default=0, ge=0, le=86400)


def lyric_key(value):
    return ' '.join(re.findall(r'\w+',value.casefold()))


@lru_cache(maxsize=64)
def lyric_lookup(recording, artist, title, album, duration, hour):
    base = 'https://lrclib.net/api/'
    try:
        if recording:
            row = json.loads(read(base + 'get/' + str(recording)))
        else:
            if not artist.strip() or not title.strip():
                return None
            query = urlencode({'artist_name':artist,'track_name':title})
            rows = json.loads(read(base + 'search?' + query))
            matches = [r for r in rows if lyric_key(r['trackName']) == lyric_key(title)
                       and lyric_key(artist) in (lyric_key(r['artistName']), lyric_key(re.split(r', |; | & | feat\. ', r['artistName'])[0]))
                       and (r.get('syncedLyrics') or r.get('plainLyrics') or r.get('instrumental') is True)
                       and (not duration or abs(r['duration']-duration) <= 5)]
            if not matches:
                return None
            row = min(matches, key=lambda x: (not x.get('syncedLyrics'), not x.get('plainLyrics'), lyric_key(x['albumName'])!=lyric_key(album),
                                             abs(x['duration']-duration), not x.get('hasWordSync')))
        text = row.get('syncedLyrics') or row.get('plainLyrics')
        if not text and row.get('instrumental') is True:
            return dict(instrumental=True,id=row['id'])
        if text and len(text)<=64000:
            result = dict(text=text, timed=bool(row.get('syncedLyrics')), id=row['id'])
            words = row.get('lyricsfile')
            if row.get('syncedLyrics') and isinstance(words, str) and len(words)<=250000:
                result['words'] = words
            if not recording and row.get('syncedLyrics'):
                alternatives = [r for r in matches if r.get('hasWordSync')
                                and isinstance(r.get('lyricsfile'), str) and len(r['lyricsfile'])<=250000
                                and r['lyricsfile']!=words and abs(r['duration']-row['duration'])<=3]
                if alternatives:
                    result['alternate'] = min(alternatives, key=lambda r: abs(r['duration']-row['duration']))['lyricsfile']
            return result
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


@router.post('/lyrics')
def lyric_result(data: LyricQuery):
    return {'lyrics': lyric_lookup(data.recording, data.artist, data.title, data.album,
                                    data.duration, int(time.time() // 3600))}


class SongPage(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    path: str = Field(pattern=r'^[a-zA-Z0-9-]{1,212}-lyrics$')


@router.post('/genius')
def song_page(data: SongPage):
    return {'html': read('https://genius.com/' + data.path)}
