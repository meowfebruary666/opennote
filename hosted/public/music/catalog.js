import {appleCatalog} from './apple.js';

export async function catalog(term){
 const songs=await appleCatalog(term,searchApple);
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
