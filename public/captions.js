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
 const shifted=lines.map(line=>{
   const cue={text:line.text,time:(line.time??line.fraction*duration)-offset};
   if(line.words)cue.words=line.words.map(w=>({...w,at:w.at-offset,end:w.end==null?null:w.end-offset}));
   return cue;
 });
 const first=shifted.findLastIndex(l=>l.time<=0);
 const start=first>=0&&(shifted[first].time>=-6||shifted[first].words?.at(-1)?.end>0)?first:first+1;
 return shifted.slice(start).filter(line=>line.time<duration);
}

function timingKey(track,caption){
 return 'opennote-time-'+track.id+'-'+caption.id;
}
function restoreTiming(track,caption){
 caption.initial=caption.offset;
 caption.originalApproximate=caption.approximate;
 try{
   const saved=localStorage.getItem(timingKey(track,caption));
   if(saved!==null&&Number.isFinite(Number(saved))&&Math.abs(Number(saved))<86400){
     caption.offset=Number(saved);
     caption.approximate=!caption.timed;
   }
 }catch{}
 return caption;
}
export function importedCaption(track){
 if(!track.file||!track.lines?.length)return null;
 const timed=track.lines.every(line=>Number.isFinite(line.time));
 return restoreTiming(track,{id:'embedded',timed,approximate:!timed,offset:0,
   lines:track.lines.map(line=>({...line,time:line.time??line.fraction*track.duration}))});
}
export function adjustTiming(track,caption,seconds){
 const reset=seconds===null;
 const next=reset?caption.initial:Math.round((caption.offset+seconds)*1000)/1000;
 if(!timedLines(caption.lines,next,track.duration).length)return false;
 caption.offset=next;
 if(reset)caption.approximate=caption.originalApproximate;
 try{
   if(reset)localStorage.removeItem(timingKey(track,caption));
   else localStorage.setItem(timingKey(track,caption),String(next));
 }catch{}
 return true;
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
 const marker=track.preview&&timed?(track.previewStart??clip?.[1]):0;
 const offset=marker??lines[0].time;
 const caption=restoreTiming(track,{lines,offset,id:result.id,timed,approximate:!timed||marker==null,source:result.source,url:result.url});
 if(!timedLines(lines,caption.offset,track.duration).length){
   caption.offset=caption.initial=lines[0].time;
   caption.approximate=caption.originalApproximate=true;
 }
 return caption;
}
export function lineAt(track,caption,index,t){
 const position=caption.lines[index]?.time;
 if(!Number.isFinite(position)||!Number.isFinite(t))return;
 caption.offset=position-t;
 caption.approximate=!caption.timed;
 try{localStorage.setItem(timingKey(track,caption),String(caption.offset))}catch{}
}
