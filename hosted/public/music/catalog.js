function applePath(value) {
 const term=value.trim();
 if(!/^(?:https?:\/\/|music\.apple\.com\/)/i.test(term)){
   if(term.length>170)throw Error('try a shorter song title or artist name.');
   return 'search?'+new URLSearchParams({term,entity:'song',limit:'25'});
 }
 const url=new URL(term.includes('://')?term:'https://'+term);
 const m=url.pathname.match(/^\/(?:[a-z]{2}\/)?(album|song)\/(?:[^/]+\/)?([1-9]\d{0,11})\/?$/);
 if(url.origin!=='https://music.apple.com'||!m)throw Error('use an apple music song or album link.');
 const album=m[1]==='album'&&!url.searchParams.has('i');
 const id=m[1]==='album'?(url.searchParams.get('i')??m[2]):m[2];
 if(!/^[1-9]\d{0,11}$/.test(id))throw Error('check your apple music link.');
 return 'lookup?id='+id+(album?'&entity=song&limit=200':'');
}
export async function catalog(term){
 const path=applePath(term);
 const data=await searchApple(path);
 const songs=[];
 for(const item of data.results.slice(0,201)){
   if(!item||typeof item!=='object')continue;
   const {trackId:appleId,collectionId:albumId,artworkUrl100:thumb,previewUrl:src}=item;
   if(item.kind!=='song'||!Number.isSafeInteger(appleId)||!Number.isSafeInteger(albumId)||
      !/^https:\/\/is[1-5]-ssl\.mzstatic\.com\/image\/thumb\//.test(thumb)||
      !/^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/.+\.m4a$/.test(src)||
      ![item.trackName,item.artistName,item.collectionName].every(v=>typeof v==='string'&&v.length&&v.length<=512)||
      ![appleId,albumId].every(v=>v>0&&v<1e12)||typeof thumb!=='string'||typeof src!=='string')continue;
   songs.push({id:'apple-'+appleId,appleId,albumId,thumb,src,preview:true,bpm:84,lines:[],
    title:item.trackName.toLowerCase(),artist:item.artistName.toLowerCase(),album:item.collectionName.toLowerCase(),
    cover:thumb.replace('/100x100bb.','/1200x1200bb.'),genre:item.primaryGenreName||'',
    duration:30,fullDuration:Math.round((item.trackTimeMillis||0)/1000),
    store:'https://music.apple.com/us/album/'+albumId+'?i='+appleId});
 }
 for(const track of songs){
   if(cache.size>=500)cache.delete(cache.keys().next().value);
   cache.set(track.appleId,track);
 }
 return songs;
}

// Apple's public JSONP API runs inside a disposable opaque-origin frame.
// It receives only the search term or ID, never notes or profile information.
function searchApple(path){
 if(!/^(search|lookup)\?[A-Za-z0-9+_.%*&=-]+$/.test(path))throw Error('check your search.');
 return new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe');
  frame.hidden=true;frame.setAttribute('sandbox','allow-scripts');
  frame.referrerPolicy='no-referrer';
  function done(data){
   clearTimeout(timer);
   window.removeEventListener('message',receive);
   frame.remove();
   if(Array.isArray(data?.results))resolve(data);
   else reject(Error('apple music is unavailable. try again later.'));
  }
  function receive(event){
   if(event.source===frame.contentWindow&&event.origin==='null')done(event.data);
  }
  const timer=setTimeout(()=>done(null),11000);
  window.addEventListener('message',receive);
  frame.src='api/catalog-frame#'+encodeURIComponent(path);
  document.body.append(frame);
 });
}
const cache=new Map(),pending=new Map();
async function resolveApple(appleId,previews){
 const found=previews.find(t=>t.appleId===appleId)||cache.get(appleId);
 if(found)return found;
 if(!pending.has(appleId)){
   pending.set(appleId,catalog('https://music.apple.com/us/song/'+appleId)
    .then(songs=>songs.find(t=>t.appleId===appleId)||null).catch(()=>null).finally(()=>pending.delete(appleId)));
 }
 return pending.get(appleId);
}
export async function resolveNote(profile,previews){
 const id=profile?.apple?.appleId;
 if(id){
   const song=await resolveApple(id,previews);
   profile.apple=song?{...song,noteStart:profile.apple.noteStart||0}:null;
   if(!profile.apple)profile.unavailableId=id;
 }
}
