let loading;
function index(){
 if(!loading)loading=new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src='song-index.js';
   script.onload=()=>resolve(globalThis.opennoteTracks);
   script.onerror=()=>{
     loading=null;
     reject(Error('couldn’t load songs. try again or paste a spotify track link.'));
   };
   document.head.append(script);
 });
 return loading;
}
const normalize=text=>text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
 .replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export async function searchTracks(term,existing){
 const query=normalize(term);
 if(!query)return [];
 const words=query.split(' ');
 const matches=[],seen=new Set();
 function add(song){
   const key=normalize(song.title+' '+song.artist);
   if(seen.has(key))return;
   seen.add(key);
   matches.push(song);
 }
 for(const song of existing){
   const text=normalize([song.title,song.artist,song.album,song.genre].join(' '));
   if(words.every(w=>text.includes(w)))add(song);
 }
 const rows=await index();
 const hits=[];
 for(const row of rows){
   const [id,title,artist,album,genre]=row;
   const text=row[5]??=normalize([title,artist,album,genre].join(' '));
   if(!words.every(w=>text.includes(w)))continue;
   const name=normalize(title),by=normalize(artist);
   const score=name===query||by===query?3:name.startsWith(query)||by.startsWith(query)?2:
     words.every(w=>(name+' '+by).includes(w))?1:0;
   hits.push({score,id,title,artist,album,genre});
 }
 for(const hit of hits.sort((a,b)=>b.score-a.score)){
   if(matches.length>=24)break;
   add({spotifyId:hit.id,id:'spotify-'+hit.id,preview:true,pending:true,duration:30,
     title:hit.title.toLowerCase(),artist:hit.artist.toLowerCase(),album:hit.album.toLowerCase(),genre:hit.genre});
 }
 return matches;
}

// Migrate only unambiguous matches. A different edition may have a different clip.
const legacyMatches=new Map();
export async function matchSavedTrack(saved){
 if(!saved.title||!saved.artist)return null;
 const title=normalize(saved.title),artist=normalize(saved.artist),album=normalize(saved.album||'');
 if(!title||!artist)return null;
 const key=JSON.stringify([title,artist,album]);
 if(legacyMatches.has(key))return legacyMatches.get(key);
 const rows=await index();
 let result=null;
 for(const [id,name,by,release] of rows){
   if(normalize(name)!==title||normalize(by)!==artist||album&&normalize(release)!==album)continue;
   if(result){result=null;break}
   result=id;
 }
 legacyMatches.set(key,result);
 return result;
}
