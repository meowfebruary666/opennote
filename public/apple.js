const key=text=>text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').trim();
const validId=id=>Number.isSafeInteger(id)&&id>0&&id<1e12;

function query(value){
 const term=value.trim().normalize('NFC');
 if(!/^(?:https?:\/\/|music\.apple\.com\/)/i.test(term)){
   if(!term||term.length>170)throw Error('check your song title or artist name.');
   return {kind:'search',term,stores:['hu','us']};
 }
 const url=new URL(term.includes('://')?term:'https://'+term);
 const m=url.pathname.match(/^\/(?:([a-z]{2})\/)?(album|song|artist)\/(?:[^/]+\/)?([1-9]\d{0,11})\/?$/);
 if(url.origin!=='https://music.apple.com'||!m)throw Error('use an apple music song, album or artist link.');
 const track=m[2]==='album'&&url.searchParams.has('i');
 const id=track?url.searchParams.get('i'):m[3];
 if(!/^[1-9]\d{0,11}$/.test(id))throw Error('check your apple music link.');
 return {kind:track?'song':m[2],id:Number(id),stores:m[1]==='hu'?['hu','us']:['us','hu']};
}

function normalize(item,country){
 if(item?.kind!=='song')return null;
 const {trackId:appleId,collectionId:albumId,artworkUrl100:thumb,previewUrl:src}=item;
 if(!validId(appleId)||!validId(albumId)||typeof thumb!=='string'||typeof src!=='string'||
    !/^https:\/\/is[1-5]-ssl\.mzstatic\.com\/image\/thumb\//.test(thumb)||
    !/^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/.+\.m4a$/.test(src)||
    ![item.trackName,item.artistName,item.collectionName].every(v=>typeof v==='string'&&v.length&&v.length<=512))return null;
 return {id:'apple-'+appleId,appleId,albumId,thumb,src,preview:true,bpm:84,lines:[],
   title:item.trackName.toLowerCase(),artist:item.artistName.toLowerCase(),album:item.collectionName.toLowerCase(),
   cover:thumb.replace('/100x100bb.','/1200x1200bb.'),genre:item.primaryGenreName||'',
   duration:30,fullDuration:Math.round((item.trackTimeMillis||0)/1000),
   store:'https://music.apple.com/'+country+'/album/'+albumId+'?i='+appleId};
}

// Validate cached previews just like new catalog results.
export function cachedPreview(track){
 if(!track)return null;
 const country=track.store?.startsWith('https://music.apple.com/hu/')?'hu':'us';
 return normalize({kind:'song',trackId:track.appleId,collectionId:track.albumId,trackName:track.title,
   artistName:track.artist,collectionName:track.album,previewUrl:track.src,artworkUrl100:track.thumb,
   trackTimeMillis:track.fullDuration*1000,primaryGenreName:track.genre},country);
}

async function fromStore({kind,id,term},country,request){
 const params=kind==='search'?{term}:{id};
 if(kind!=='song')Object.assign(params,{entity:'song',limit:200});
 const path=(kind==='search'?'search?':'lookup?')+new URLSearchParams({...params,country});
 const data=await request(path);
 if(!Array.isArray(data?.results))throw Error('apple music is unavailable.');
 const songs=[];
 const artist=term&&key(term);
 let artistId;
 for(const item of data.results.slice(0,201)){
   const track=normalize(item,country);
   if(!track||kind==='song'&&track.appleId!==id||kind==='album'&&track.albumId!==id)continue;
   if(kind==='search'&&country==='hu'&&key(track.artist)===artist&&validId(item.artistId)){
     artistId??=item.artistId;
   }
   songs.push(track);
 }
 // Name searches can omit most of an artist's albums even on the first page.
 if(artistId){
   const extra=await fromStore({kind:'artist',id:artistId},country,request).catch(()=>[]);
   songs.push(...extra);
 }
 return songs;
}

export async function appleCatalog(value,request){
 const q=query(value);
 if(q.kind!=='search'){
   const [first,second]=q.stores;
   const songs=await fromStore(q,first,request).catch(()=>[]);
   return songs.length?songs:fromStore(q,second,request);
 }
 const replies=await Promise.allSettled(q.stores.map(country=>fromStore(q,country,request)));
 if(replies.every(r=>r.status==='rejected'))throw replies[0].reason;
 const tracks=new Map();
 for(const reply of replies){
   for(const track of reply.value||[]){
     if(!tracks.has(track.appleId))tracks.set(track.appleId,track);
   }
 }
 const match=key(q.term);
 const rank=t=>key(t.artist)===match?0:key(t.title)===match?1:2;
 return [...tracks.values()].sort((a,b)=>rank(a)-rank(b));
}
