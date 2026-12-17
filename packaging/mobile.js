import {accountRequest} from './accounts.js';
async function lyrics(q){
 const path=q.recording?'get/'+q.recording:'search?'+new URLSearchParams({artist_name:q.artist,track_name:q.title});
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),4500);
 let res;
 try{res=await fetch('https://lrclib.net/api/'+path,{credentials:'omit',signal:controller.signal})}
 finally{clearTimeout(timeout)}
 if(!res.ok)return null;
 const data=await res.json();
 const norm=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const artistKey=s=>norm(s.replace(/; |, /g,' & '));
 const matches=q.recording?[data]:data.filter(r=>r.artistName&&r.trackName&&norm(r.trackName)===norm(q.title)&&
   [artistKey(r.artistName),artistKey(r.artistName.split(/, |; | & | feat\. /i)[0])].includes(artistKey(q.artist))&&
   (!q.duration||Math.abs(r.duration-q.duration)<=5)&&(r.syncedLyrics||r.plainLyrics))
   .sort((a,b)=>Number(!!b.syncedLyrics)-Number(!!a.syncedLyrics)||
      Number(norm(b.albumName||'')===norm(q.album))-Number(norm(a.albumName||'')===norm(q.album))||
      Math.abs(a.duration-q.duration)-Math.abs(b.duration-q.duration)||
      Number(!!b.hasWordSync)-Number(!!a.hasWordSync));
 const row=matches[0];
 const alternate=matches.find(r=>r!==row&&r.hasWordSync&&r.lyricsfile?.length<=250000&&
   Math.abs(r.duration-row.duration)<=3&&r.lyricsfile!==row.lyricsfile);
 const text=row?.syncedLyrics||row?.plainLyrics;
 return text&&text.length<=64000?{text,timed:!!row.syncedLyrics,id:row.id,alternate:alternate?.lyricsfile,
   words:row.syncedLyrics&&row.lyricsfile?.length<=250000?row.lyricsfile:undefined}:null;
}
window.opennoteMobile=async(path,data)=>{
 if(path==='genius'){
   if(!/^[a-zA-Z0-9-]{1,212}-lyrics$/.test(data.path))return {html:null};
   const ios=window.webkit?.messageHandlers?.music;
   const page='genius/'+data.path;
   if(ios)return {html:await ios.postMessage(page)};
   const res=await fetch(page,{credentials:'omit'});
   return {html:res.ok?await res.text():null};
 }
 if(path==='spotify'){
   if(!/^[a-zA-Z0-9]{22}$/.test(data.id))throw Error('invalid spotify track.');
   const kind=data.kind||'track';
   if(!['track','album','artist','playlist'].includes(kind))throw Error('invalid spotify link.');
   const page='spotify/'+(kind==='track'?'':kind+'/')+data.id,ios=window.webkit?.messageHandlers?.music;
   if(ios)return {html:await ios.postMessage(page)};
   const res=await fetch(page,{credentials:'omit'});
   if(!res.ok)throw Error('spotify is unavailable. check your connection.');
   return {html:await res.text()};
 }
 if(path==='lyrics')return {lyrics:await lyrics(data)};
 return accountRequest(path,data);
};
