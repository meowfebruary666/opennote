const securityHeaders={
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
 'X-Frame-Options':'DENY',
 'Cross-Origin-Resource-Policy':'same-origin'
};
const csp="default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-src 'self'; frame-ancestors 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self'; img-src 'self' blob: data: https://is1-ssl.mzstatic.com https://is2-ssl.mzstatic.com https://is3-ssl.mzstatic.com https://is4-ssl.mzstatic.com https://is5-ssl.mzstatic.com; connect-src 'self' https://audio-ssl.itunes.apple.com; media-src 'self' blob: https://audio-ssl.itunes.apple.com";
const json=(data,status=200)=>Response.json(data,{status,headers:{
 ...securityHeaders,'Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
}});
function check(ok,msg='invalid details.',status=400){if(!ok)throw json({detail:msg},status)}
const id=n=>Number.isSafeInteger(n)&&n>0&&n<1e12;
const username=n=>typeof n==='string'&&/^[a-z0-9_]{3,20}$/.test(n);
const matchAvatar=n=>Number.isInteger(n)&&n>=0&&n<=5;
const stale='profile changed. reload opennote before saving again.';
function displayName(value){
 check(typeof value==='string'&&value.length<=24&&/^[\p{L}\p{N} .’'_-]*$/u.test(value),'check your display name.');
 return value.trim().toLowerCase();
}
function noteText(text){
 check(typeof text==='string');
 const clean=text.trim().toLowerCase();
 check(clean.length<=120&&!/[\x00-\x09\x0b-\x1f\x7f]/.test(clean),'use up to 120 characters.');
 return clean;
}
function fields(p,allowed){
 check(Object.keys(p).every(k=>allowed.includes(k)));
}
async function boundedText(message,limit,remote=false){
 const fail=()=>{throw json({detail:remote?'music response too large.':'request too large.'},remote?502:413)};
 if(Number(message.headers.get('content-length'))>limit)fail();
 if(!message.body)return '';
 const reader=message.body.getReader(),decoder=new TextDecoder();
 let result='',size=0;
 try{
  while(true){
   const {value,done}=await reader.read();
   if(done)return result+decoder.decode();
   size+=value.byteLength;
   if(size>limit){reader.cancel().catch(()=>{});fail()}
   result+=decoder.decode(value,{stream:true});
  }
 }finally{reader.releaseLock()}
}
async function payload(req){
 check(req.headers.get('X-Opennote')==='1'&&req.headers.get('content-type')==='application/json','invalid request.',403);
 const raw=await boundedText(req,4096);
 let input;
 try{input=JSON.parse(raw)}catch{check(false,'invalid json.')}
 check(input&&typeof input==='object'&&!Array.isArray(input));
 return input;
}
// Best-effort burst control for read-only music requests within a worker.
// Friend invitation limits are stored with each account in the database.
const bursts=new Map();
function limitMusic(uid){
 const key=uid||'anonymous',now=Date.now();
 let bucket=bursts.get(key);
 if(!bucket||now>=bucket.reset){
  if(bursts.size>=1024)bursts.delete(bursts.keys().next().value);
  bucket={reset:now+60000,count:0};
  bursts.set(key,bucket);
 }
 check(++bucket.count<=60,'please wait a minute before trying again.',429);
}
async function remote(url){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),9000);
 try{
  let target=new URL(url);
  const allowed=target.origin;
  check(['https://lrclib.net','https://music.apple.com','https://genius.com'].includes(allowed));
  for(let i=0;i<3;i++){
   const r=await fetch(target.href,{signal:controller.signal,redirect:'manual',credentials:'omit',
     headers:{'Accept-Language':'en-US','User-Agent':'opennote music notes/1.0'}});
   if([301,302,303,307,308].includes(r.status)){
    const location=r.headers.get('location');
    r.body?.cancel().catch(()=>{});
    if(!location)break;
    target=new URL(location,target);
    if(target.origin!==allowed||target.username||target.password)break;
    continue;
   }
   if(!r.ok)break;
   return await boundedText(r,allowed==='https://music.apple.com'?3000000:1500000,true);
  }
  throw Error();
 }catch{throw json({detail:'the music service is unavailable.'},502)}
 finally{clearTimeout(timer)}
}
function selection(n,start=0){
 check(Number.isFinite(start)&&start>=0&&start<30);
 if(n==null)return null;
 check(id(n));
 return JSON.stringify({appleId:n,noteStart:start});
}
async function lyrics(q){
 let path;
 if('recording' in q){
   fields(q,['recording']);check(id(q.recording));
   path='get/'+q.recording;
 }else{
   fields(q,['title','artist','album','duration']);
   check([q.title,q.artist].every(s=>typeof s==='string'&&s.trim()&&s.length<=190));
   check(typeof q.album==='string'&&q.album.length<=190);
   check(Number.isInteger(q.duration)&&q.duration>=0&&q.duration<=86400);
   path='search?'+new URLSearchParams({artist_name:q.artist,track_name:q.title});
 }
 const data=JSON.parse(await remote('https://lrclib.net/api/'+path));
 const norm=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const artistKey=s=>norm(s.replace(/; |, /g,' & '));
 const matches=q.recording?[data]:data.filter(r=>r.artistName&&r.trackName&&norm(r.trackName)===norm(q.title)&&
   [artistKey(r.artistName),artistKey(r.artistName.split(/, |; | & | feat\. /i)[0])].includes(artistKey(q.artist))&&
   (!q.duration||Math.abs(r.duration-q.duration)<=5)&&(r.syncedLyrics||r.plainLyrics||r.instrumental===true))
   .sort((a,b)=>Number(!!b.syncedLyrics)-Number(!!a.syncedLyrics)||
      Number(!!b.plainLyrics)-Number(!!a.plainLyrics)||
      Number(norm(b.albumName||'')===norm(q.album))-Number(norm(a.albumName||'')===norm(q.album))||
      Math.abs(a.duration-q.duration)-Math.abs(b.duration-q.duration)||
      Number(!!b.hasWordSync)-Number(!!a.hasWordSync));
 const row=matches[0];
 const alternate=matches.find(r=>r!==row&&r.hasWordSync&&r.lyricsfile?.length<=250000&&
   Math.abs(r.duration-row.duration)<=3&&r.lyricsfile!==row.lyricsfile);
 const text=row?.syncedLyrics||row?.plainLyrics;
 if(!text&&row?.instrumental===true)return {instrumental:true,id:row.id};
 return text&&text.length<=64000?{text,timed:!!row.syncedLyrics,id:row.id,alternate:alternate?.lyricsfile,
   words:row.syncedLyrics&&row.lyricsfile?.length<=250000?row.lyricsfile:undefined}:null;
}
async function portrait(n){
 check(id(n));
 const text=await remote('https://music.apple.com/us/album/'+n);
 const m=text.match(/"tallVideoArtwork":.{0,4000}?"motionDetailTall":.{0,3000}?"previewFrame":.{0,500}?"url":"([^"]+)"/);
 const url=m?.[1].replace('{w}','1200').replace('{h}','1600').replace('{f}','jpg');
 return /^https:\/\/is[1-5]-ssl\.mzstatic\.com\/image\/thumb\/[a-zA-Z0-9._%/~+-]+$/.test(url)?url:null;
}
function genres(value){
 check(typeof value==='string'&&value.length<=120);
 const tags=[...new Set(value.toLowerCase().split(/[,;，]/).map(g=>g.trim().replace(/\s+/g,' ')).filter(Boolean))];
 check(tags.length&&tags.length<=8&&tags.join(', ').length<=120&&tags.every(g=>
   g.length<=32&&/[\p{L}\p{N}]/u.test(g)&&/^[\p{L}\p{M}\p{N} &+.'’()/-]+$/u.test(g)),'enter 1–8 genres, separated by commas.');
 return tags.join(', ');
}
async function badgeAction(sql,me,p){
 check(['owner','admin'].includes(me.role),'badge access required.',403);
 fields(p,['name','action','symbol','label']);
 check(username(p.name)&&['award','remove'].includes(p.action));
 check(['star','heart','bolt','moon','disc','wave','diamond','music'].includes(p.symbol));
 check(typeof p.label==='string'&&/^[a-z0-9][a-z0-9 -]{0,23}$/.test(p.label)&&p.label.trim()===p.label&&
   !/\b(owner|admin|verified|member|writer|listener|collector|staff|official)\b/.test(p.label),'choose a custom badge name.');
 const target=await sql('SELECT uid,library,badges,revision FROM profiles WHERE name=?',p.name).first();
 check(target,'check the username.',404);
 const before=JSON.parse(target.badges),after=before.filter(b=>b.label!==p.label);
 if(p.action==='award')after.push({label:p.label,symbol:p.symbol});
 else check(before.length!==after.length,'no badge with that name.',404);
 check(after.length<=8,'remove a badge first.');
 const result=await sql(`UPDATE profiles SET badges=?,revision=revision+1 WHERE uid=? AND library=? AND revision=?
   AND EXISTS(SELECT 1 FROM profiles WHERE uid=? AND library=? AND role IN ('owner','admin'))`,
   JSON.stringify(after),target.uid,target.library,target.revision,me.uid,me.library).run();
 check(result.meta.changes,stale,409);
 return json({ok:true});
}
function view(p){
 if(!p)return null;
 return {genres:p.genres,role:p.role,badges:JSON.parse(p.badges),revision:p.revision,name:p.name,display:p.display,library:p.library,avatar:p.avatar,song:0,apple:JSON.parse(p.apple),noteText:p.note_text,
   verifiedEmail:p.verified_email||'',email:p.email||'',sharing:!!p.sharing,updates:!!p.updates};
}
function mailReady(env){
 return Boolean(env.RESEND_API_KEY&&env.VERIFICATION_FROM);
}
async function codeHash(env,uid,email,code){
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(env.RESEND_API_KEY),
  {name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=await crypto.subtle.sign('HMAC',key,enc.encode(JSON.stringify(['opennote',uid,email,code])));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
async function verification(env,sql,me,route,p){
 const uid=me.uid,now=Date.now();
 if(route==='email-remove'){
   fields(p,[]);
   await sql("UPDATE verification SET email='',digest='',verified=0 WHERE uid=?",uid).run();
   return json({verifiedEmail:''});
 }
 check(mailReady(env),'email delivery is not configured yet.',503);
 if(route==='email-send'){
   fields(p,['email']);
   const email=typeof p.email==='string'?p.email.trim().toLowerCase():'';
   check(email.length<=254&&/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email),'enter a valid email address.');
   const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
   const hash=await codeHash(env,uid,email,code);
   await sql("UPDATE verification SET email='',digest='' WHERE verified=0 AND sent<? AND email<>''",now-600000).run();
   const result=await sql(`INSERT INTO verification(uid,email,digest,sent)
     SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM verification WHERE email=? AND sent>?)
     ON CONFLICT(uid) DO UPDATE SET email=excluded.email,digest=excluded.digest,sent=excluded.sent,attempts=0
     WHERE verification.sent<=? AND verification.verified=0`,
     uid,email,hash,now,email,now-60000,now-60000).run();
   check(result.meta.changes,'wait a minute before resending or remove the verified email first.',429);
   let delivered=false;
   try{
     const response=await fetch('https://api.resend.com/emails',{
       method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
       headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
       body:JSON.stringify({from:env.VERIFICATION_FROM,to:[email],subject:'your opennote verification code',
         text:'your opennote code is '+code+'. it expires in 10 minutes. do not share this code. if you didn’t request it, ignore this email.'})
     });
     delivered=response.ok;
   }catch{}
   if(!delivered){
     await sql("UPDATE verification SET digest='' WHERE uid=? AND digest=?",uid,hash).run();
     throw json({detail:'couldn’t send a code. try again in a minute.'},502);
   }
   return json({sent:true});
 }
 fields(p,['code']);
 check(typeof p.code==='string'&&/^\d{8}$/.test(p.code),'enter your eight-digit code.');
 const row=await sql('SELECT email,digest FROM verification WHERE uid=? AND verified=0',uid).first();
 check(row?.digest,'request a new code.');
 const hash=await codeHash(env,uid,row.email,p.code);
 const result=await sql(`UPDATE verification SET attempts=attempts+1,
    verified=CASE WHEN digest=? THEN 1 ELSE 0 END,
    digest=CASE WHEN digest=? OR attempts>=4 THEN '' ELSE digest END
    WHERE uid=? AND digest=? AND verified=0 AND attempts<5 AND sent>?`,
    hash,hash,uid,row.digest,now-600000).run();
 check(result.meta.changes&&hash===row.digest,'incorrect or expired code. try again or request a new code.');
 return json({verifiedEmail:row.email});
}

async function api(req,env,route){
 const uid=req.headers.get('oai-authenticated-user-id');
 const db=env.DB;
 const sql=(q,...params)=>db.prepare(q).bind(...params);
 const profile=()=>sql(`SELECT p.*,v.email AS verified_email FROM profiles p
   LEFT JOIN verification v ON p.uid=v.uid AND v.verified=1 WHERE p.uid=?`,uid).first();
 async function friends(){
  const {results}=await sql(`SELECT p.name,p.avatar,p.display,
   CASE WHEN f.accepted=1 THEN p.badges END AS badges,
   EXISTS (SELECT 1 FROM verification v WHERE v.uid=p.uid AND v.verified=1 AND f.accepted=1) AS verified,
   CASE WHEN f.accepted=1 AND p.sharing=1 THEN p.apple END AS apple,
   CASE WHEN f.accepted=1 AND p.sharing=1 THEN p.note_text ELSE '' END AS noteText,
   CASE WHEN f.accepted=1 THEN 'friend' WHEN f.sender=? THEN 'sent' ELSE 'received' END AS status
   FROM friends f JOIN profiles p ON p.uid=CASE WHEN f.sender=? THEN f.recipient ELSE f.sender END
   WHERE f.sender=? OR f.recipient=? ORDER BY f.created DESC`,uid,uid,uid,uid).all();
  return results.map(({badges,...r})=>({...r,...(badges?{badges:JSON.parse(badges)}:{}),apple:JSON.parse(r.apple)}));
 }
 const site=req.headers.get('sec-fetch-site');
 check(!site||site==='same-origin'||site==='none','invalid request.',403);
 const origin=req.headers.get('origin');
 check((!origin&&req.method==='GET')||origin===new URL(req.url).origin,'invalid origin.',403);
 // Only the platform supplies these headers. Bind the initial reservation to
 // the site owner's verified sign-in, then authorize by the stored uid's role.
 const owner=!!uid&&!!env.OPENNOTE_OWNER_EMAIL&&req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase()===env.OPENNOTE_OWNER_EMAIL.trim().toLowerCase();
 if(req.method==='GET'&&route==='me')return json({ownerInvite:owner,me:uid?view(await profile()):null,authenticated:!!uid,mailReady:mailReady(env)});
 check(req.method===(route==='notes'?'GET':'POST'),'method not allowed.',405);
 const p=req.method==='POST'?await payload(req):{};
 if(route==='lyrics'||route==='portrait'||route==='genius'){
  limitMusic(uid);
  if(route==='genius'){
    fields(p,['path']);
    check(typeof p.path==='string'&&/^[a-zA-Z0-9-]{1,212}-lyrics$/.test(p.path));
    return json({html:await remote('https://genius.com/'+p.path)});
  }
  if(route==='lyrics')return json({lyrics:await lyrics(p)});
  fields(p,['albumId']);
  return json({portrait:await portrait(p.albumId)});
 }
 check(uid,'sign in to continue.',401);
 const me=await profile();
 if(route==='auth'){
  fields(p,['genres','name','accepted','avatar','appleId','noteStart','noteText','display']);
  check(!me&&p.accepted===true&&username(p.name),'choose a username and accept the terms.');
  check(matchAvatar(p.avatar));
  check(p.name!=='siberia'||owner,'that username is reserved.',403);
  const role=owner&&p.name==='siberia'?'owner':'member';
  const result=await sql('INSERT OR IGNORE INTO profiles(uid,name,avatar,library,apple,note_text,display,genres,role) VALUES (?,?,?,?,?,?,?,?,?)',
    uid,p.name,p.avatar,crypto.randomUUID(),selection(p.appleId,p.noteStart),noteText(p.noteText??''),displayName(p.display??''),genres(p.genres),role).run();
  check(result.meta.changes,'that name is taken.',409);
  return json(view(await profile()));
 }
 check(me,'choose a username first.',401);
 // This binding prevents a stale page from acting on a different signed-in
 // profile. The identity itself always comes from the Sites dispatcher.
 check(req.headers.get('X-Opennote-Profile')===me.library,stale,409);
 if(['email-send','email-confirm','email-remove'].includes(route))return verification(env,sql,me,route,p);
 if(route==='notes')return json(await friends());
 if(route==='badges')return badgeAction(sql,me,p);
 if(route==='settings'){
  fields(p,['genres','avatar','display','appleId','noteStart','noteText','sharing','updates','email','revision']);
  check(p.revision===me.revision,stale,409);
  if('avatar' in p)check(matchAvatar(p.avatar));
  if('sharing' in p)check(typeof p.sharing==='boolean');
  if('display' in p)p.display=displayName(p.display);
  if('updates' in p||'email' in p){
   check(typeof p.updates==='boolean');
   if(p.updates)check(typeof p.email==='string'&&p.email.length<=254&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email),'check your email.');
  }
  const result=await sql(`UPDATE profiles SET genres=?,avatar=?,display=?,apple=?,note_text=?,sharing=?,updates=?,email=?,revision=revision+1
    WHERE uid=? AND library=? AND revision=?`,
    'genres' in p?genres(p.genres):me.genres,p.avatar??me.avatar,p.display??me.display,'appleId' in p?selection(p.appleId,p.noteStart):me.apple,
    'noteText' in p?noteText(p.noteText):me.note_text,Number(p.sharing??me.sharing),Number(p.updates??me.updates),
    'updates' in p?(p.updates?p.email:null):me.email,uid,me.library,me.revision).run();
  check(result.meta.changes,stale,409);
  return json(view(await profile()));
 }
 if(route==='delete'){
  fields(p,[]);
  // D1 cascades removal through both friendship foreign keys.
  const result=await sql('DELETE FROM profiles WHERE uid=? AND library=?',uid,me.library).run();
  check(result.meta.changes,stale,409);
  return json({});
 }
 if(route==='friends'){
  fields(p,['action','name']);
  check(username(p.name)&&['invite','accept','remove'].includes(p.action));
  if(p.action==='invite'){
   const now=Date.now(),cutoff=now-180000;
   const limit=await sql(`UPDATE profiles SET
     invite_count=CASE WHEN invite_window<=? THEN 1 ELSE invite_count+1 END,
     invite_window=CASE WHEN invite_window<=? THEN ? ELSE invite_window END
     WHERE uid=? AND library=? AND (invite_window<=? OR invite_count<15)`,cutoff,cutoff,now,uid,me.library,cutoff).run();
   check(limit.meta.changes,'please wait before adding more friends.',429);
  }
  const other=(await sql('SELECT uid FROM profiles WHERE name=?',p.name).first())?.uid;
  check(other&&other!==uid,'check your friend’s username.');
  const pair=JSON.stringify([uid,other].sort());
  if(p.action==='invite'){
   const result=await sql('INSERT OR IGNORE INTO friends(pair,sender,recipient,created) VALUES(?,?,?,?)',pair,uid,other,Date.now()).run();
   check(result.meta.changes,'already connected or pending.',409);
  }else if(p.action==='accept'){
   const result=await sql('UPDATE friends SET accepted=1 WHERE sender=? AND recipient=? AND accepted=0',other,uid).run();
   check(result.meta.changes,'request no longer pending.',409);
  }else{
   await sql('DELETE FROM friends WHERE pair=?',pair).run();
  }
  return json(await friends());
 }
 return json({},404);
}
// The catalog bridge gets an opaque origin, no storage, no app code, and
// no access to the parent document. Search terms stay in the URL fragment.
function catalogFrame(origin){
 const nonce=crypto.randomUUID().replaceAll('-','');
 const policy="default-src 'none'; script-src 'nonce-"+nonce+"' https://itunes.apple.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";
 const html=`<!doctype html><meta charset="utf-8"><title>apple music search</title>
 <script nonce="${nonce}">
 if(window.parent!==window&&self.origin==='null'){
   const path=decodeURIComponent(location.hash.slice(1));
   if(path.length<=2500&&/^(search|lookup)\\?[A-Za-z0-9+_.%*&=-]+$/.test(path)){
     const script=document.createElement('script');
     window.opennoteResults=data=>parent.postMessage(data,${JSON.stringify(origin)});
     script.src='https://itunes.apple.com/'+path+'&callback=opennoteResults';
     script.onerror=()=>window.opennoteResults(null);
     document.head.append(script);
   }
 }
 </script>`;
 return new Response(html,{headers:{...securityHeaders,'X-Frame-Options':'SAMEORIGIN',
   'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':policy,'Cache-Control':'no-store'}});
}
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(url.pathname==='/music/api/catalog-frame'&&req.method==='GET')return catalogFrame(url.origin);
 if(url.pathname.startsWith('/music/api/')){
   try{return await api(req,env,url.pathname.slice(11))}
   catch(e){
     if(e instanceof Response)return e;
     console.error('opennote request failed',e.name);
     return json({detail:'service unavailable. try again in a moment.'},503);
   }
 }
 if(url.pathname==='/'||url.pathname==='/music')return Response.redirect(url.origin+'/music/',302);
 // Serve the document in the Worker so static asset routing cannot skip
 // the document's frame and permissions policies.
 const page=(url.pathname==='/music/'||url.pathname==='/music/index.html');
 const asset=page&&typeof appHTML!=='undefined'
   ?new Response(appHTML,{headers:{'Content-Type':'text/html; charset=utf-8'}})
   :await env.ASSETS.fetch(req);
 const headers=new Headers(asset.headers);
 for(const [name,value] of Object.entries(securityHeaders))headers.set(name,value);
 headers.set('Content-Security-Policy',csp);
 if(page)headers.set('Cache-Control','private, no-store');
 return new Response(asset.body,{status:asset.status,statusText:asset.statusText,headers});
}};
