const key=text=>text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').trim();
const validId=id=>Number.isSafeInteger(id)&&id>0&&id<1e12;

const defaultStores=['hu','us','gb'];
const regionCode=value=>typeof value==='string'&&/^[a-z]{2}$/.test(value);

function query(value,region){
 const term=value.trim().normalize('NFC');
 if(!/^(?:https?:\/\/|music\.apple\.com\/)/i.test(term)){
   if(!term||term.length>170)throw Error('check your song title or artist name.');
   return {kind:'search',term,stores:regionCode(region)?[region]:defaultStores};
 }
 const url=new URL(term.includes('://')?term:'https://'+term);
 const m=url.pathname.match(/^\/(?:([a-z]{2})\/)?(album|song|artist)\/(?:[^/]+\/)?([1-9]\d{0,11})\/?$/);
 if(url.origin!=='https://music.apple.com'||!m)throw Error('use an apple music song, album or artist link.');
 const track=m[2]==='album'&&url.searchParams.has('i');
 const id=track?url.searchParams.get('i'):m[3];
 if(!/^[1-9]\d{0,11}$/.test(id))throw Error('check your apple music link.');
 return {kind:track?'song':m[2],id:Number(id),stores:[...new Set([m[1]||'us',...defaultStores])]};
}

function normalize(item,country){
 if(item?.kind!=='song')return null;
 const {trackId:appleId,collectionId:albumId,artworkUrl100:thumb,previewUrl:src}=item;
 if(!validId(appleId)||!validId(albumId)||typeof thumb!=='string'||typeof src!=='string'||
    !/^https:\/\/is[1-5]-ssl\.mzstatic\.com\/image\/thumb\//.test(thumb)||
    !/^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/.+\.m4a$/.test(src)||
    ![item.trackName,item.artistName,item.collectionName].every(v=>typeof v==='string'&&v.length&&v.length<=512))return null;
 return {id:'apple-'+appleId,appleId,albumId,country,artistId:validId(item.artistId)?item.artistId:null,thumb,src,preview:true,bpm:84,lines:[],
   title:item.trackName.toLowerCase(),artist:item.artistName.toLowerCase(),album:item.collectionName.toLowerCase(),
   cover:thumb.replace('/100x100bb.','/1200x1200bb.'),genre:item.primaryGenreName||'',
   duration:30,fullDuration:Math.round((item.trackTimeMillis||0)/1000),
   store:'https://music.apple.com/'+country+'/album/'+albumId+'?i='+appleId};
}

// Validate cached previews just like new catalog results.
export function cachedPreview(track){
 if(!track)return null;
 const country=regionCode(track.country)?track.country:track.store?.match(/^https:\/\/music\.apple\.com\/([a-z]{2})\//)?.[1]||'us';
 return normalize({kind:'song',trackId:track.appleId,artistId:track.artistId,collectionId:track.albumId,trackName:track.title,
   artistName:track.artist,collectionName:track.album,previewUrl:track.src,artworkUrl100:track.thumb,
   trackTimeMillis:track.fullDuration*1000,primaryGenreName:track.genre},country);
}

async function fromStore({kind,id,term,stores},country,request){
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
   if(kind==='search'&&country===stores[0]&&key(track.artist)===artist&&validId(item.artistId)){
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

async function acrossStores(stores,lookup){
 const replies=await Promise.allSettled(stores.map(lookup));
 if(replies.every(r=>r.status==='rejected'))throw replies[0].reason;
 return replies.flatMap(r=>r.value||[]);
}

export async function appleArtists(value,request,region){
 const {term,stores}=query(value,region);
 if(!term)throw Error('enter an artist name.');
 const artists=new Map();
 const featured=featuredArtist(term,region);
 if(featured)return [featured];
 const rows=await acrossStores(stores,async country=>{
   const params=new URLSearchParams({term,entity:'musicArtist',limit:25,country});
   const data=await request('search?'+params);
   if(!Array.isArray(data?.results))throw Error('apple music is unavailable.');
   return data.results.slice(0,25).map(item=>({artistId:item?.artistId,name:item?.artistName,country}));
 });
 for(const {artistId,name,country} of rows){
   if(!validId(artistId)||typeof name!=='string'||!name.trim()||name.length>512||artists.has(artistId))continue;
   artists.set(artistId,{artistId,name:name.toLowerCase(),country});
 }
 return [...artists.values()].sort((a,b)=>Number(key(b.name)===key(term))-Number(key(a.name)===key(term)));
}

export async function appleCatalog(value,request,region){
 const q=query(value,region);
 const featured=q.kind==='search'&&featuredArtist(q.term,region);
 if(featured){
   for(const country of new Set([featured.country,...q.stores])){
     const tracks=await fromStore({kind:'artist',id:featured.artistId},country,request).catch(()=>[]);
     if(tracks.length)return tracks;
   }
 }
 if(q.kind!=='search'){
   let failure;
   for(const country of q.stores){
     try{
       const songs=await fromStore(q,country,request);
       if(songs.length)return songs;
     }catch(error){failure=error}
   }
   if(failure)throw failure;
   return [];
 }
 const tracks=new Map();
 const songs=await acrossStores(q.stores,country=>fromStore(q,country,request));
 for(const song of songs){
   if(!tracks.has(song.appleId))tracks.set(song.appleId,song);
 }
 const match=key(q.term);
 const rank=t=>key(t.artist)===match?0:key(t.title)===match?1:2;
 return [...tracks.values()].sort((a,b)=>rank(a)-rank(b));
}

export function featuredArtist(value,region){
 const name=key(value).replace(/[^a-z0-9]+/g,' ').trim();
 if(!['lil kubik a creeper','lil kubik creeper'].includes(name))return null;
 return {name:'lil kubik a creeper',artistId:1466296494,country:regionCode(region)?region:'hu'};
}

export function artistMatch(term,songs,region){
 const exact=featuredArtist(term,region);
 if(exact)return exact;
 const song=songs.find(t=>validId(t.artistId)&&key(t.artist)===key(term));
 return song?{name:song.artist,artistId:song.artistId,country:song.country}:null;
}

function artwork(url){
 return typeof url==='string'&&/^https:\/\/is[1-5]-ssl\.mzstatic\.com\/image\/thumb\//.test(url)?url:null;
}

export async function releases(artist,request){
 const {artistId,country}=artist;
 if(!validId(artistId)||!regionCode(country))throw Error('check the artist.');
 const params=new URLSearchParams({id:artistId,entity:'album',limit:200,country});
 const data=await request('lookup?'+params);
 const records=new Map();
 for(const item of data.results.slice(0,201)){
   const albumId=item?.collectionId,thumb=artwork(item?.artworkUrl100);
   if(!validId(albumId)||!thumb||typeof item.collectionName!=='string'||records.has(albumId))continue;
   const title=item.collectionName.toLowerCase();
   records.set(albumId,{albumId,title,thumb,country,cover:thumb.replace('/100x100bb.','/1200x1200bb.'),
     genre:item.primaryGenreName||'',year:item.releaseDate?.slice(0,4)||'',count:item.trackCount,
     short:/ - (single|ep)$/.test(title)||item.trackCount<4});
 }
 return [...records.values()];
}

const podcastHosts=new Set(['anchor.fm','traffic.libsyn.com','traffic.megaphone.fm','feeds.soundcloud.com',
 'podcasts.captivate.fm','cdn.simplecast.com','audio.simplecast.com','media.transistor.fm','audioboom.com',
 'mcdn.podbean.com','sphinx.acast.com','chtbl.com','art19.com','rss.art19.com','dts.podtrac.com']);
export async function episodes({name,country},request){
 if(!name||!regionCode(country))return [];
 const params=new URLSearchParams({term:name.slice(0,155),media:'podcast',entity:'podcastEpisode',limit:25,country});
 const data=await request('search?'+params);
 const result=new Map();
 const words=s=>' '+key(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
 for(const item of data.results.slice(0,25)){
   if(item?.kind!=='podcast-episode'||!Number.isSafeInteger(item.trackId)||item.trackId<=0||typeof item.trackName!=='string'||
     !words(item.trackName+' '+(item.collectionName||'')).includes(words(name)))continue;
   let url;
   try{url=new URL(item.previewUrl)}catch{continue}
   if(url.protocol!=='https:'||url.port||url.username||url.password||!podcastHosts.has(url.hostname))continue;
   result.set(item.trackId,{episode:true,id:'episode-'+item.trackId,src:url.href,
    title:item.trackName.toLowerCase(),artist:String(item.collectionName||'podcast').toLowerCase(),
    thumb:artwork(item.artworkUrl160),duration:Math.round((item.trackTimeMillis||0)/1000)});
 }
 return [...result.values()];
}
