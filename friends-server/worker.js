const origins=new Set(['null','https://appassets.androidplatform.net']);
const headers={
 'x-robots-tag':'noindex, nofollow, noarchive, nosnippet',
 'cache-control':'private, no-store','vary':'Origin','x-content-type-options':'nosniff',
 'content-security-policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
 'referrer-policy':'no-referrer'
};
class Problem extends Error {
 constructor(status,message){super(message);this.status=status}
}
function requireValue(ok,status=400,message='check your details.'){
 if(!ok)throw new Problem(status,message);
}
async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
async function limit(db,key,max,seconds){
 const now=Math.floor(Date.now()/1000);
 const slot=Math.floor(now/seconds);
 const row=await db.prepare(`INSERT INTO limits(key,hits,expires) VALUES(?,1,?)
   ON CONFLICT(key) DO UPDATE SET hits=hits+1 WHERE hits<=? RETURNING hits`)
   .bind(key+':'+slot,(slot+1)*seconds,max).first();
 requireValue(row&&row.hits<=max,429,'too many requests. try again later.');
 if(row.hits===1)await db.prepare('DELETE FROM limits WHERE key IN (SELECT key FROM limits WHERE expires<=? LIMIT 50)').bind(now).run();
}
async function input(req){
 requireValue(req.headers.get('content-type')?.split(';')[0]==='application/json',415);
 requireValue(req.body&&Number(req.headers.get('content-length')||0)<=2048,413);
 const reader=req.body.getReader(),decoder=new TextDecoder();
 let size=0,text='';
 for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.length;
   if(size>2048){await reader.cancel();throw new Problem(413,'request too large.')}
   text+=decoder.decode(value,{stream:true});
 }
 let data;
 try{data=JSON.parse(text+decoder.decode())}catch{throw new Problem(400,'invalid request.')}
 requireValue(data&&typeof data==='object'&&!Array.isArray(data));
 return data;
}
async function handle(req,db,route){
 const token=req.headers.get('authorization')||'';
 requireValue(/^Bearer [0-9a-f]{64}$/.test(token),401,'device key required.');
 const hash=await digest(token.slice(7));
 const account=()=>db.prepare('SELECT id,name FROM users WHERE token=?').bind(hash).first();
 const me=await account();
 const data=route==='notes'?{}:await input(req);
 const validName=typeof data.name==='string'&&/^[a-z0-9_]{3,20}$/.test(data.name);
 if(route==='register'){
   if(me)return {name:me.name};
   requireValue(validName);
   const ip=req.headers.get('cf-connecting-ip')||'unknown';
   await limit(db,'join:'+await digest(ip+':'+Math.floor(Date.now()/180000)),15,180);
   await db.prepare('INSERT OR IGNORE INTO users(name,token) VALUES(?,?)').bind(data.name,hash).run();
   const saved=await account();
   requireValue(saved,409,'that username is taken. try another.');
   return {name:saved.name};
 }
 if(route==='delete'){
   await db.prepare('DELETE FROM users WHERE token=?').bind(hash).run();
   return {ok:true};
 }
 requireValue(me,401,'this device is no longer linked.');
 const id=me.id;
 if(route==='notes'){
   const rows=await db.prepare(`SELECT u.name,
      CASE WHEN f.accepted=1 THEN u.display ELSE '' END AS display,
      CASE WHEN f.accepted=1 THEN u.bio ELSE '' END AS bio,
      CASE WHEN f.accepted=1 THEN u.note ELSE '' END AS noteText,
      CASE WHEN f.accepted=1 THEN u.song END AS appleId,
      CASE WHEN f.accepted=1 THEN u.country END AS country,
      CASE WHEN f.accepted=1 THEN u.start ELSE 0 END AS noteStart,
      CASE WHEN f.accepted=1 THEN 'friend' WHEN f.sender=? THEN 'sent' ELSE 'received' END AS status
      FROM friends f JOIN users u ON u.id=CASE WHEN f.sender=? THEN f.recipient ELSE f.sender END
      WHERE f.sender=? OR f.recipient=? ORDER BY f.rowid DESC`).bind(id,id,id,id).all();
   return rows.results;
 }
 if(route==='share'){
   const {sharing,noteText='',display='',appleId=null,country=null,noteStart=0}=data;
   requireValue(typeof sharing==='boolean'&&typeof noteText==='string'&&noteText.length<=120&&
     !/[\x00-\x09\x0b-\x1f\x7f]/.test(noteText)&&typeof display==='string'&&display.length<=24&&
     /^[\p{L}\p{N} .’'_-]*$/u.test(display));
   requireValue(country===null||typeof country==='string'&&/^[a-z]{2}$/.test(country));
   requireValue((appleId===null||Number.isSafeInteger(appleId)&&appleId>0&&appleId<1e12)&&
     Number.isFinite(noteStart)&&noteStart>=0&&noteStart<30);
   const bio=data.bio;
   requireValue(bio===undefined||typeof bio==='string'&&bio.length<=160&&
     !/[\x00-\x09\x0b-\x1f\x7f]/.test(bio),400,'use up to 160 characters for your bio.');
   if(sharing||bio!==undefined)await limit(db,'edit:'+id,60,60);
   await db.prepare('UPDATE users SET display=?,note=?,song=?,country=?,start=?,bio=COALESCE(?,bio) WHERE id=?')
     .bind(sharing||bio?display:'',sharing?noteText:'',sharing?appleId:null,sharing&&appleId?country:null,sharing&&appleId?noteStart:0,bio??null,id).run();
   return {ok:true};
 }
 const {name,action}=data;
 requireValue(validName&&name!==me.name&&['invite','accept','remove'].includes(action));
 if(action==='invite')await limit(db,'invite:'+id,30,3600);
 const other=await db.prepare('SELECT id FROM users WHERE name=?').bind(name).first();
 requireValue(other,404,'username not found. ask them to enable username requests.');
 const pair=[id,other.id].sort((a,b)=>a-b).join(':');
 if(action==='invite'){
   const saved=await db.prepare(`INSERT OR IGNORE INTO friends(pair,sender,recipient)
     SELECT ?,?,? WHERE (SELECT count(*) FROM friends WHERE sender=? OR recipient=?)<100
      AND (SELECT count(*) FROM friends WHERE sender=? OR recipient=?)<100`)
     .bind(pair,id,other.id,id,id,other.id,other.id).run();
   requireValue(saved.meta.changes,409,'check existing requests or your friends list.');
 }else if(action==='accept'){
   const saved=await db.prepare('UPDATE friends SET accepted=1 WHERE pair=? AND recipient=? AND accepted=0').bind(pair,id).run();
   requireValue(saved.meta.changes,409,'no pending request.');
 }else{
   await db.prepare('DELETE FROM friends WHERE pair=? AND (sender=? OR recipient=?)').bind(pair,id,id).run();
 }
 return {ok:true};
}

export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 const route=path.match(/^\/music\/mobile\/(register|notes|share|friends|delete)$/)?.[1];
 const origin=req.headers.get('origin');
 const method=route==='notes'?'GET':'POST';
 const preflight=req.method==='OPTIONS'&&req.headers.get('access-control-request-method')===method;
 const authorizedRequest=req.method===method&&/^Bearer [0-9a-f]{64}$/.test(req.headers.get('authorization')||'');
 if(!route||!origins.has(origin)||(!preflight&&!authorizedRequest)){
   return new Response(null,{status:404,headers});
 }
 const cors={...headers,...(origin?{'access-control-allow-origin':origin}:{})};
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...cors,
   'access-control-allow-methods':method,'access-control-allow-headers':'authorization,content-type','access-control-max-age':'600'}});
 try{
   requireValue(req.method===method,405,'method not allowed.');
   return Response.json(await handle(req,env.DB,route),{headers:cors});
 }catch(error){
   const known=error instanceof Problem;
   return Response.json({detail:known?error.message:'service unavailable. try again.'},
     {status:known?error.status:503,headers:cors});
 }
}};
