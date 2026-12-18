import assert from 'node:assert/strict';
import {appleArtists,appleCatalog,cachedPreview,artistMatch,releases,episodes} from '../public/apple.js';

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
 assert.equal(paths.length,4);
 assert.ok(paths.some(p=>p.endsWith("country=gb")));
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
const artists=await appleArtists('belga',async path=>{
 const p=new URLSearchParams(path.split('?')[1]);
 assert.equal(p.get('entity'),'musicArtist');
 return {results:[{artistName:'other',artistId:11},{artistName:'Bëlga',artistId:12},{artistId:'13'}]};
});
assert.deepEqual(artists.map(row=>row.artistId),[12,11]);
assert.equal(artists[0].country,'hu');
const jp=await appleCatalog('https://music.apple.com/jp/artist/123',async path=>{
 assert.match(path,/country=jp$/);
 return {results:[song(33)]};
});
assert.equal(jp[0].country,'jp');
assert.equal(cachedPreview(jp[0]).country,'jp');
const region=await appleCatalog('title',async path=>{
 if(!path.endsWith('country=de'))throw Error('wrong region');
 return {results:[song(55)]};
},'de');
assert.equal(region[0].appleId,55);
console.log('artist names, region selection and local preview cache passed');

const [kubik]=await appleArtists('Lil Kubik a Creeper',()=>assert.fail('expected a direct artist match'));
assert.equal(kubik.artistId,1466296494);
assert.equal(kubik.country,'hu');
const songs=await appleCatalog('lil kubik creeper',async path=>{
 assert.match(path,/^lookup\?id=1466296494&entity=song&limit=200&country=hu$/);
 return {results:[{...song(42,kubik.name),artistId:kubik.artistId}]};
});
assert.deepEqual(artistMatch(kubik.name,songs),kubik);
assert.equal(artistMatch('krubi',[{artist:'krúbi',artistId:123,country:'hu'}]).artistId,123);
assert.equal(artistMatch('title',songs),null);
const record={collectionId:8,collectionName:'first',trackCount:10,artworkUrl100:song(1).artworkUrl100};
const albums=await releases(kubik,async path=>{
 assert.match(path,/^lookup\?id=1466296494&entity=album/);
 return {results:[{wrapperType:'artist'},{...record,collectionId:7,collectionName:'short - EP'},
  record,record,{...record,collectionId:9,artworkUrl100:'http://example.org/a'}]};
});
assert.deepEqual(albums.map(a=>[a.albumId,a.short]),[[7,true],[8,false]]);
assert.match(albums[1].cover,/1200x1200bb\.jpg$/);
const episode={kind:'podcast-episode',trackId:1000631183559,trackName:'interview with Lil Kubik a Creeper',
 previewUrl:'https://anchor.fm/s/abc/audio.mp3',trackTimeMillis:72000};
const podcasts=await episodes(kubik,async path=>{
 assert.match(path,/entity=podcastEpisode/);
 return {results:[episode,episode,{...episode,trackId:2,trackName:'other name'},
  {...episode,trackId:3,previewUrl:'https://anchor.fm.example.org/a'},
  {...episode,trackId:4,previewUrl:'http://anchor.fm/a'},
  {...episode,trackId:5,previewUrl:'https://host@anchor.fm/a'}]};
});
assert.deepEqual(podcasts.map(e=>[e.id,e.duration]),[['episode-1000631183559',72]]);
console.log('artist lookups, release types and episode filtering passed');
