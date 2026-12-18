import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import worker from './worker.js';
const db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
const env={DB:{prepare(q){const stmt=db.prepare(q);return {bind(...args){return {
 first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})
}}}}}};
const base='https://example.test/music/mobile/';
const device=(k,origin='null')=>async(route,body,status=200)=>{
 const req=new Request(base+route,{method:body?'POST':'GET',headers:{origin,authorization:'Bearer '+k.repeat(64),'content-type':'application/json'},body:JSON.stringify(body)});
 const res=await worker.fetch(req,env);
 const data=await res.json();
 assert.equal(res.status,status,JSON.stringify(data));
 assert.equal(res.headers.get('access-control-allow-origin'),origin);
 return data;
};
const a=device('a'),b=device('b','https://appassets.androidplatform.net'),c=device('c');
for(const path of ['/','/robots.txt','notes','register','share','friends','delete']){
 const res=await worker.fetch(new Request(new URL(path,base)),env);
 assert.equal(res.status,404);
 assert.equal(await res.text(),'');
 assert.match(res.headers.get('x-robots-tag'),/noindex/);
}
const preflight=await worker.fetch(new Request(base+'share',{method:'OPTIONS',headers:{origin:'null','access-control-request-method':'POST'}}),env);
assert.equal(preflight.status,204);
assert.equal((await worker.fetch(new Request(base+'notes',{headers:{origin:'https://example.org'}}),env)).status,404);
await a('register',{name:'alice'});
await b('register',{name:'alice'},409);
await b('register',{name:'bob'});
await c('register',{name:'eve'});
await a('share',{sharing:true,noteText:'first',appleId:123,country:'jp',noteStart:3.5});
await a('friends',{name:'bob',action:'invite'});
await a('friends',{name:'bob',action:'accept'},409);
assert.equal((await b('notes'))[0].noteText,'');
assert.equal((await b('notes'))[0].appleId,null);
assert.equal((await b('notes'))[0].country,null);
await b('friends',{name:'alice',action:'accept'});
assert.deepEqual(await b('notes'),[{name:'alice',display:'',status:'friend',noteText:'first',appleId:123,country:'jp',noteStart:3.5}]);
await a('share',{sharing:true,noteText:'change'});
assert.equal((await b('notes'))[0].noteText,'change');
assert.deepEqual(await c('notes'),[]);
await a('share',{sharing:false});
assert.equal((await b('notes'))[0].noteText,'');
await b('friends',{name:'alice',action:'remove'});
assert.deepEqual(await a('notes'),[]);
await a('friends',{name:'bob',action:'invite'});
await a('delete',{});
assert.deepEqual(await b('notes'),[]);
await a('notes',undefined,401);
console.log('mobile sharing, access control, updates and deletion passed');
