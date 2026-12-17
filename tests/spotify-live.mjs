import assert from 'node:assert/strict';
import {playSpotifyAt,authorization,takeCallback,finishSpotify,connected,liveSearch,disconnect} from '../public/spotify-live.js';
const saved=new Map();
globalThis.localStorage=globalThis.sessionStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
globalThis.window={};
globalThis.location=new URL('https://example.org/music/');
globalThis.history={replaceState(_,__,url){location.href=new URL(url,location)}};
const client='4c28a1a9c05847e5b3c301e083074066';
saved.set('opennote-spotify-client','ab'.repeat(16));
const url=new URL(await authorization('listener'));
const q=url.searchParams;
assert.equal(q.get('client_id'),client);
assert.equal(url.origin,'https://accounts.spotify.com');
assert.equal(q.get('redirect_uri'),'https://example.org/music/');
assert.equal(q.get('code_challenge_method'),'S256');
assert.equal(q.has('client_secret'),false);
assert.equal(q.get('scope'),'user-modify-playback-state');
location.search='?state='+q.get('state')+'&code=test';
const callback=takeCallback();
assert.equal(location.search,'');
await assert.rejects(finishSpotify(callback,'guest'));
await assert.rejects(finishSpotify(new URLSearchParams('state=wrong&code=test'),'listener'));
let exchanges=0;
globalThis.fetch=async (target,options)=>{
 const u=new URL(target);
 assert.equal(options.credentials,'omit');
 assert.equal(options.redirect,'error');
 if(u.origin==='https://accounts.spotify.com'){
   const form=options.body;
   assert.equal(form.get('client_id'),client);
   assert.equal(form.has('client_secret'),false);
   if(!exchanges++){
     assert.equal(form.get('code'),'test');
     const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(form.get('code_verifier')));
     assert.equal(Buffer.from(hash).toString('base64url'),q.get('code_challenge'));
     return Response.json({access_token:'test-access',refresh_token:'test-refresh',expires_in:1});
   }
   assert.equal(form.get('refresh_token'),'test-refresh');
   return Response.json({access_token:'renewed',expires_in:3600});
 }
 assert.equal(u.origin,'https://api.spotify.com');
 if(u.pathname==='/v1/me/player/play'){
   assert.equal(options.method,'PUT');
   assert.equal(options.headers.Authorization,'Bearer renewed');
   assert.deepEqual(JSON.parse(options.body),{uris:['spotify:track:6RUKPb4LETWmmr3iAEQktW'],position_ms:182500});
   return new Response(null,{status:204});
 }
 assert.equal(u.pathname,'/v1/search');
 assert.equal(options.headers.Authorization,'Bearer renewed');
 assert.equal(u.searchParams.get('q'),'a & b');
 const item={id:'6RUKPb4LETWmmr3iAEQktW',name:'Sample',artists:[{name:'Artist'}],album:{images:[{url:'https://invalid.example/a'}]},preview_url:'https://invalid.example/b'};
 return Response.json({tracks:{items:[item],next:u.searchParams.get('offset')==='0'?'https://untrusted.invalid/':null}});
};
await finishSpotify(callback,'listener');
assert.ok(connected('listener'));
assert.ok(!connected('guest'));
await assert.rejects(finishSpotify(callback,'listener'));
const page=await liveSearch('listener','a & b');
assert.equal(page.next,10);
await playSpotifyAt('listener',page.songs[0],182.5);
await assert.rejects(playSpotifyAt('listener',{...page.songs[0],fullDuration:180},182.5));
assert.equal(page.songs[0].title,'sample');
assert.equal(page.songs[0].src,null);
assert.equal(page.songs[0].cover,null);
assert.equal((await liveSearch('listener','a & b',page.next)).next,null);
assert.deepEqual([...saved.values()],['ab'.repeat(16)]);
disconnect();
await assert.rejects(liveSearch('listener','a & b'));
window.opennoteMobile=true;
const mobile=new URL(await authorization('listener'));
assert.equal(mobile.searchParams.get('client_id'),client);
assert.equal(mobile.searchParams.get('redirect_uri'),'app.opennote.notes://spotify/callback');
disconnect();
console.log('spotify pkce, callback isolation, refresh, result pages, url filtering and disconnect passed');
