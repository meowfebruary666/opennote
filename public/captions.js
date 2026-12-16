import {lookup,songInfo} from './lookup.js';
import {lyrics} from './tracks.js';

// Preview start times are positions in the corresponding full recording.
// A different edit of the same song can start at a different verse.
const clips={
 'exit-music':[34274747,30.2],
 'apple-1097861833':[34274747,30.2],
 'apple-1109715293':[33984,30.2],
 'apple-1442846038':[571255,45.35],
 'apple-1440838708':[303911,77.35],
 'apple-617154366':[3735335,48.25],
 'apple-1122782283':[7754279,52.4]
};
const cache=new Map();
export function timedLines(lines,offset,duration){
 const shifted=lines.map(line=>({text:line.text,time:(line.time??line.fraction*duration)-offset}));
 const first=shifted.findLastIndex(l=>l.time<=0);
 const start=first>=0&&shifted[first].time>=-4?first:first+1;
 return shifted.slice(start).filter(line=>line.time<duration);
}

export async function fetchCaption(track,request){
 const clip=clips[track.id];
 const info=songInfo(track);
 const key=JSON.stringify([clip?.[0],info]);
 if(!cache.has(key)){
   if(cache.size>=40)cache.delete(cache.keys().next().value);
   cache.set(key,lookup(track,clip,request).then(value=>{
     if(!value)cache.delete(key);
     return value;
   },e=>{cache.delete(key);throw e}));
 }
 const result=await cache.get(key);
 if(!result)return null;
 let text=result.text.replace(/^\[\d+:\d+(?:\.\d+)?\][ \t]*♪[ \t]*$/gm,'');
 // The store preview uses the clean version of this recording.
 if(track.id==='apple-1442846038')text=text.replace(/\b(ass|shit|fuck|nigg[ae]r?s?)\b/gi,'•••');
 const lines=lyrics(text,true);
 if(!lines.length)return null;
 const timed=lines.every(l=>Number.isFinite(l.time));
 if(!timed){
   const length=info.duration||Math.max(track.duration||30,lines.length*3.5);
   for(const line of lines)line.time=line.fraction*length;
 }
 let offset=track.preview&&timed?clip?.[1]:0;
 let approximate=!timed||offset==null;
 if(track.preview){
   try{
    const saved=localStorage.getItem('opennote-time-'+track.id+'-'+result.id);
    if(saved!==null&&Number.isFinite(Number(saved))){offset=Number(saved);approximate=!timed}
   }catch{}
   if(offset==null||!timedLines(lines,offset,track.duration).length){
     offset=lines[0].time;
     approximate=true;
   }
 }
 return {lines,offset,id:result.id,timed,approximate,source:result.source,url:result.url};
}
export function lineAt(track,caption,index,t){
 const position=caption.lines[index].time;
 if(position===undefined)return;
 caption.offset=position-t;
 caption.approximate=!caption.timed;
 if(track.preview){
  try{localStorage.setItem('opennote-time-'+track.id+'-'+caption.id,String(caption.offset))}catch{}
 }
}
