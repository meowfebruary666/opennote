import assert from 'node:assert/strict';
import {appleCatalog,cachedPreview} from '../public/apple.js';

function song(trackId,artistName='Krúbi'){
 return {
   kind:'song',trackId,artistName,artistId:123,collectionId:22,
   trackName:'title',collectionName:'album',
   artworkUrl100:'https://is1-ssl.mzstatic.com/image/thumb/Music/100x100bb.jpg',
   previewUrl:'https://audio-ssl.itunes.apple.com/itunes-assets/example.m4a'
 };
}
const paths=[];
async function search(path){
 paths.push(path);
 const params=new URLSearchParams(path.split('?')[1]);
 assert.equal(params.get('limit'),'200');
 if(path.startsWith('lookup?')){
   assert.equal(params.get('id'),'123');
   assert.equal(params.get('country'),'hu');
   return {results:[{wrapperType:'artist'},song(1),song(2),{...song(3),previewUrl:''}]};
 }
 if(params.get('country')==='us')return {results:[song(1),song(4,'other')]};
 return {results:[song(5,'other'),song(1)]};
}

for(const name of ['Kru\u0301bi','krubi']){
 paths.length=0;
 const tracks=await appleCatalog(name,search);
 assert.equal(paths.length,3);
 assert.equal(new URLSearchParams(paths[0].split('?')[1]).get('term'),name.normalize('NFC'));
 assert.deepEqual(tracks.map(t=>t.appleId),[1,2,5,4]);
 assert.equal(tracks[0].artist,'krúbi');
 assert.deepEqual(cachedPreview(tracks[0]),tracks[0]);
 assert.equal(cachedPreview({...tracks[0],src:'https://example.com/song.m4a'}),null);
 assert.match(tracks[0].store,/\/hu\/album\//);
 assert.match(tracks.at(-1).store,/\/us\/album\//);
}
assert.equal((await appleCatalog('https://music.apple.com/hu/artist/krubi/123',search)).length,2);
const fallback=await appleCatalog('https://music.apple.com/us/song/7',async path=>{
 if(path.endsWith('country=us'))return {results:[]};
 return {results:[song(2),song(7)]};
});
assert.deepEqual(fallback.map(t=>t.appleId),[7]);
const partial=await appleCatalog('krúbi',async path=>{
 if(path.startsWith('lookup?')||path.endsWith('country=us'))throw Error('offline');
 return {results:[song(1)]};
});
assert.equal(partial.length,1);
await assert.rejects(appleCatalog('https://music.apple.com.invalid/hu/artist/123',search));
await assert.rejects(appleCatalog('artist',async()=>{throw Error('offline')}),/offline/);
console.log('hungarian artist search, duplicate filtering, links and fallback passed');
