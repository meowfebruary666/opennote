import {accountRequest} from './accounts.js';
import {appleArtists,appleCatalog,releases,episodes} from '../public/apple.js';

async function searchApple(path){
 const ios=window.webkit?.messageHandlers?.apple;
 if(ios)return JSON.parse(await ios.postMessage(path));
 const response=await fetch('catalog/'+path);
 if(!response.ok)throw Error('apple music is unavailable.');
 return response.json();
}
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
   (!q.duration||Math.abs(r.duration-q.duration)<=5)&&(r.syncedLyrics||r.plainLyrics||r.instrumental===true))
   .sort((a,b)=>Number(!!b.syncedLyrics)-Number(!!a.syncedLyrics)||
      Number(!!b.plainLyrics)-Number(!!a.plainLyrics)||
      Number(norm(b.albumName||'')===norm(q.album))-Number(norm(a.albumName||'')===norm(q.album))||
      Math.abs(a.duration-q.duration)-Math.abs(b.duration-q.duration)||
      Number(!!b.hasWordSync)-Number(!!a.hasWordSync));
 const row=matches[0];
 const alternate=matches.find(r=>r!==row&&r.hasWordSync&&r.lyricsfile?.length<=250000&&
   Math.abs(r.duration-row.duration)<=3&&r.lyricsfile!==row.lyricsfile);
 const text=row?.syncedLyrics||row?.plainLyrics;
 if(!text&&row?.instrumental===true)return {instrumental:true,id:row.id};
 return text&&text.length<=64000?{text,timed:!!row.syncedLyrics,id:row.id,alternate:alternate?.lyricsfile,
   words:row.syncedLyrics&&row.lyricsfile?.length<=250000?row.lyricsfile:undefined}:null;
}
window.opennoteMobile=async(path,data)=>{
 if(path==='genius'){
   if(!/^[a-zA-Z0-9-]{1,212}-lyrics$/.test(data.path))return {html:null};
   const ios=window.webkit?.messageHandlers?.apple;
   const page='genius/'+data.path;
   if(ios)return {html:await ios.postMessage(page)};
   const res=await fetch(page,{credentials:'omit'});
   return {html:res.ok?await res.text():null};
 }
 if(path==='portrait'){
   const id=data.albumId;
   if(!Number.isSafeInteger(id)||id<1||id>=1e12)return {portrait:null};
   const page='portrait/'+id,ios=window.webkit?.messageHandlers?.apple;
   const source=ios?await ios.postMessage(page):await (await fetch(page,{credentials:'omit'})).text();
   const match=source.match(/"tallVideoArtwork":.{0,4000}?"motionDetailTall":.{0,3000}?"previewFrame":.{0,500}?"url":"([^"]+)"/);
   const url=match?.[1].replace('{w}','1200').replace('{h}','1600').replace('{f}','jpg');
   return {portrait:/^https:\/\/is[1-5]-ssl\.mzstatic\.com\/image\/thumb\/[a-zA-Z0-9._%/~+-]+$/.test(url)?url:null};
 }
 if(path==='lyrics')return {lyrics:await lyrics(data)};
 if(path==='releases')return releases(data,searchApple);
 if(path==='episodes')return episodes(data,searchApple);
 if(path==='artists')return appleArtists(data.term,searchApple,data.region);
 if(path==='catalog'){
   try{return await appleCatalog(data.term,searchApple,data.region)}
   catch(error){throw Error(error.message?.startsWith('use an apple')?error.message:'check your connection or try another search.')}
 }
 return accountRequest(path,data);
};
