import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import worker from './worker.js';
const db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()){
 if(f.startsWith('0005')){
   db.exec(`insert into profiles(uid,name,library,avatar,spotify) values
     ('one','one','first',0,'{"appleId":123,"noteStart":3}'),
     ('two','two','second',0,'{"spotifyId":"4Na0siMtWOW9pJoWJ1Ponv","songStart":108}'),
     ('three','three','third',0,'{"spotifyId":"other"}')`);
 }
 db.exec(readFileSync('drizzle/'+f,'utf8'));
 if(f.startsWith('0005')){
   const read=id=>db.prepare('select apple,spotify from profiles where uid=?').get(id);
   assert.equal(JSON.parse(read('one').apple).noteStart,3);
   assert.deepEqual(JSON.parse(read('two').apple),{appleId:1097861833,noteStart:0});
   assert.equal(read('three').apple,null);
   assert.equal(JSON.parse(read('three').spotify).spotifyId,'other');
   db.exec("delete from profiles where uid in ('one','two','three')");
 }
 if(f.startsWith('0000'))db.exec("insert into profiles(uid,name,library,avatar,note_text) values('old','existing','saved',2,'preserved')");
}
const env={DB:{prepare(q){const stmt=db.prepare(q);return {bind(...args){return {
 first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})
}}}}},ASSETS:{fetch:async()=>new Response('page',{headers:{'Content-Type':'text/html'}})}};
const profiles=new Map();
const origin='https://example.com';
async function call(uid,route,data,expected=200,extra={}){
 const post=data!==undefined;
 const headers={'X-Opennote':'1','Content-Type':'application/json','Origin':origin,'Sec-Fetch-Site':'same-origin'};
 if(uid)headers['oai-authenticated-user-id']=uid;
 if(profiles.has(uid))headers['X-Opennote-Profile']=profiles.get(uid).library;
 const req=new Request(origin+'/music/api/'+route,{method:post?'POST':'GET',
  body:post?(typeof data==='string'?data:JSON.stringify(data)):undefined,headers:{...headers,...extra}});
 const res=await worker.fetch(req,env);
 assert.equal(res.status,expected,route+' for '+uid);
 assert.match(res.headers.get('Cache-Control'),/no-store/);
 assert.equal(res.headers.get('X-Content-Type-Options'),'nosniff');
 const result=await res.json();
 if(res.ok&&['auth','settings'].includes(route))profiles.set(uid,result);
 return result;
}
const old=(await call('old','me')).me;
assert.equal(old.revision,0);
assert.equal(old.noteText,'preserved');
assert.equal((await call('','me')).me,null);
await call('','settings',{},401);
await call('','notes',undefined,401);
const a={genres:'indie rock, r&b',name:'user1',accepted:true,noteText:'Hello',avatar:2,appleId:1234};
await call('a','auth',{...a,display:'<invalid>'},400);
assert.equal((await call('a','auth',{...a,display:' First Light '})).display,'first light');
await call('b','auth',{...a,name:'user2'});
await call('c','auth',{...a,name:'user3'});
await call('a','settings',{revision:0,updates:true,email:'user@example.invalid'});
await call('a','friends',{name:'user2',action:'invite'});
const pending=(await call('b','notes'))[0];
assert.equal(pending.noteText,'');
assert.equal(pending.apple,null);
assert.deepEqual(Object.keys(pending).sort(),['apple','avatar','display','name','noteText','status','verified']);
await call('a','friends',{name:'user2',action:'accept'},409);
await call('b','friends',{name:'user1',action:'accept'});
assert.equal((await call('b','notes'))[0].noteText,'');
await call('a','settings',{revision:1,sharing:true,display:'test'});
assert.equal((await call('b','notes'))[0].noteText,'hello');
assert.equal((await call('b','notes'))[0].apple.appleId,1234);
assert.deepEqual(await call('c','notes'),[]);
await call('a','settings',{revision:2,appleId:null});
assert.equal((await call('b','notes'))[0].apple,null);
await call('a','settings',{revision:3,sharing:false,updates:false});
await call('a','settings',{revision:3,noteText:'stale',sharing:true},409);
const current=await call('a','settings',{revision:4,noteText:'private text'});
assert.equal(current.email,'');
assert.equal(current.sharing,false);
assert.equal((await call('b','notes'))[0].noteText,'');
await call('a','delete',{},409,{'X-Opennote-Profile':profiles.get('b').library});
await call('a','delete',{},403,{Origin:'https://other.invalid'});
await call('a','delete',{},403,{'Sec-Fetch-Site':'cross-site'});
await call('a','settings',{revision:5,sharing:1},400);
await call('a','settings',{revision:5,noteText:'a'.repeat(121)},400);
await call('a','settings',{revision:5,unknown:1},400);
await call('a','settings','malformed',400);
await call('a','settings',' '.repeat(4100),413);
await call('a','lyrics',{recording:'abc',artist:'x',title:'x'},400);
await call('a','settings',{revision:5,sharing:true});
await call('b','friends',{name:'user1',action:'remove'});
assert.deepEqual(await call('b','notes'),[]);
for(let i=0;i<15;i++)await call('c','friends',{name:'missing',action:'invite'},400);
await call('c','friends',{name:'missing',action:'invite'},429);
await call('a','friends',{name:'user2',action:'invite'});
await call('a','delete',{});
assert.deepEqual(await call('b','notes'),[]);
assert.equal((await call('a','me')).me,null);
const html=await worker.fetch(new Request(origin+'/music/'),env);
assert.match(html.headers.get('Content-Security-Policy'),/script-src 'self' 'wasm-unsafe-eval';/);
assert.equal(html.headers.get('X-Frame-Options'),'DENY');
const frame=await worker.fetch(new Request(origin+'/music/api/catalog-frame'),env);
assert.match(frame.headers.get('Content-Security-Policy'),/sandbox allow-scripts$/);
const htmlBody=await frame.text();
assert.ok(htmlBody.includes("https://itunes.apple.com/"));
const fetchOriginal=globalThis.fetch;
try{
 let count=0;
 globalThis.fetch=async()=>{count++;return Response.redirect("https://other.invalid/")};
 await call('b','portrait',{albumId:123},502);
 assert.equal(count,1);
 globalThis.fetch=async()=>Response.json({id:9,syncedLyrics:'sample'});
 assert.equal((await call('b','lyrics',{recording:9})).lyrics.text,'sample');
}finally{globalThis.fetch=fetchOriginal}
console.log('migration, account isolation, sharing, stale saves, input limits, headers and music service checks passed');

const deviceA=(await call('b','me')).me;
const deviceB=(await call('b','me')).me;
assert.equal(deviceA.library,deviceB.library);
await call('b','settings',{revision:deviceA.revision,noteText:'changed on phone'});
assert.equal((await call('b','me')).me.noteText,'changed on phone');
await call('b','settings',{revision:deviceB.revision,noteText:'stale on tablet'},409);
await call('b','email-send',{email:'listener@example.invalid'},503);
env.RESEND_API_KEY='mock-only';
env.VERIFICATION_FROM='sender@example.invalid';
let verificationCode;
try{
 globalThis.fetch=async (url,options)=>{
   assert.equal(url,'https://api.resend.com/emails');
   verificationCode=JSON.parse(options.body).text.match(/\d{8}/)[0];
   return Response.json({id:'simulated'});
 };
 const address={email:'listener@example.invalid'};
 await call('','email-send',address,401);
 await call('b','email-send',{email:'bad'},400);
 await call('b','email-send',address);
 await call('b','email-send',address,429);
 await call('b','email-confirm',{code:verificationCode==='00000000'?'11111111':'00000000'},400);
 await call('b','email-confirm',{code:verificationCode});
 await call('b','email-confirm',{code:verificationCode},400);
 assert.equal((await call('b','me')).me.verifiedEmail,address.email);
 assert.equal((await call('c','me')).me.verifiedEmail,'');
 await call('b','email-remove',{});
 assert.equal((await call('b','me')).me.verifiedEmail,'');
 await call('b','email-send',address,429);
 db.exec("UPDATE verification SET sent=0");
 await call('b','email-send',address);
 db.exec("UPDATE verification SET sent=0");
 await call('b','email-confirm',{code:verificationCode},400);
 await call('b','email-send',address);
 const incorrect=verificationCode==='00000000'?'11111111':'00000000';
 for(let i=0;i<5;i++)await call('b','email-confirm',{code:incorrect},400);
 await call('b','email-confirm',{code:verificationCode},400);
 await call('b','delete',{});
 assert.equal(db.prepare('SELECT count(*) n FROM verification').get().n,0);
}finally{globalThis.fetch=fetchOriginal}
console.log('cross-device reads, conflict protection and verification tests passed');

env.OPENNOTE_OWNER_EMAIL='operator@example.invalid';
const header={'oai-authenticated-user-email':'operator@example.invalid'};
const reserve={...a,name:'siberia'};
await call('outsider','auth',reserve,403);
await call('outsider','auth',{...a,role:'owner'},400);
await call('outsider','auth',{...a,genres:' '},400);
assert.equal((await call('operator','auth',reserve,200,header)).role,'owner');
assert.equal((await call('operator','me')).me.role,'owner');
await call('b','auth',{...a,name:'user2'});
const badge={name:'user2',action:'award',label:'early bird',symbol:'star'};
await call('b','badges',badge,403);
await call('operator','badges',{...badge,symbol:'<svg>'},400);
await call('operator','badges',{...badge,label:'verified'},400);
await call('operator','badges',badge);
assert.deepEqual((await call('b','me')).me.badges,[{label:'early bird',symbol:'star'}]);
await call('operator','badges',{...badge,action:'remove'});
assert.deepEqual((await call('b','me')).me.badges,[]);
await call('operator','settings',{revision:0,genres:' Rock , jazz, rock '});
assert.equal((await call('operator','me')).me.genres,'rock, jazz');
await call('operator','delete',{});
await call('outsider','auth',reserve,403);
console.log('reserved identity, badge permissions and genre changes passed');
await call('b','friends',{action:'invite',name:'user3'});
await call('operator','auth',reserve,200,header);
await call('operator','badges',badge);
assert.ok(!('badges' in (await call('c','notes'))[0]));
await call('c','friends',{action:'accept',name:'user2'});
const friend=(await call('c','notes'))[0];
assert.equal(friend.badges[0].label,'early bird');
assert.ok(!('genres' in friend)&&!('role' in friend));
console.log('badge and taste visibility passed');
const selectionRevision=(await call('b','me')).me.revision;
await call('b','settings',{revision:selectionRevision,appleId:1234,noteStart:30},400);
await call('b','settings',{revision:selectionRevision,appleId:1234,noteStart:7.5,sharing:true});
assert.equal((await call('c','notes'))[0].apple.noteStart,7.5);
assert.equal((await call('b','me')).me.apple.noteStart,7.5);
