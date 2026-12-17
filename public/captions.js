import {inspectPreview} from './preview.js';
import {lookup,songInfo} from './lookup.js';
import {lyrics} from './tracks.js';
import {recording,wordTimes,separateVocals,measuredLines} from './recordings.js';
import {matchPreview,transcribedLines,matchCut} from './alignment.js';

const cache=new Map();
export function timedLines(lines,offset,duration){
 if(!Number.isFinite(offset))return [];
 const shifted=lines.filter(line=>Number.isFinite(line.time)||Number.isFinite(line.fraction)).map(line=>{
   const cue={text:line.text,time:Math.round(((line.time??line.fraction*duration)-offset)*1000)/1000};
   if(Number.isFinite(line.end))cue.end=line.end-offset;
   if(line.words){
     cue.words=line.words.map(w=>({...w,at:w.at-offset,end:w.end==null?null:w.end-offset}));
     const audible=cue.words.filter(w=>w.at<duration&&(w.end==null||w.end>0));
     if(audible.length!==cue.words.length){
       const separator=cue.words.map(w=>w.value).join('')===line.text?'':' ';
       cue.words=audible;
       cue.text=audible.map(w=>w.value).join(separator);
     }
   }
   return cue;
 });
 const first=shifted.findLastIndex(l=>l.time<=0);
 const start=first>=0&&(shifted[first].time>=-6||shifted[first].end>0||shifted[first].words?.at(-1)?.end>0)?first:first+1;
 return shifted.slice(start).filter(line=>line.text&&line.time<duration&&(line.end==null||line.end>0));
}

function timingKey(track,caption){
 const key='opennote-time-'+track.id+'-'+caption.id;
 return track.preview?key+'-v2-'+(track.src?.split('/').at(-1)||'preview')+'-'+caption.timed:key;
}
function save(track,caption){
 try{
   const key=timingKey(track,caption);
   if(caption.offset==null)localStorage.removeItem(key);
   else localStorage.setItem(key,caption.partial?JSON.stringify(caption.lines.flatMap((line,i)=>
     Number.isFinite(line.time)?[[i,line.time-caption.offset]]:[])):String(caption.offset));
 }catch{}
}
function applyCues(caption,cues){
 if(!Array.isArray(cues)||!cues.length||!cues.every(([i,t],k)=>
   Number.isInteger(i)&&caption.lines[i]&&Number.isFinite(t)&&Math.abs(t)<120&&
   (!k||(i>cues[k-1][0]&&t>cues[k-1][1]))))return false;
 for(const line of caption.lines)delete line.time;
 for(const [i,t] of cues)caption.lines[i].time=t;
 caption.offset=0;
 return true;
}
function restoreTiming(track,caption){
 caption.initial=caption.offset;
 caption.originalApproximate=caption.approximate;
 try{
   const saved=localStorage.getItem(timingKey(track,caption));
   if(saved!==null){
     if(caption.partial)applyCues(caption,JSON.parse(saved));
     else if(Number.isFinite(Number(saved))&&Math.abs(Number(saved))<86400&&
          timedLines(caption.lines,Number(saved),track.duration).length){
       caption.offset=Number(saved);
       caption.approximate=!caption.timed;
     }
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
 if(!reset&&caption.offset==null)return false;
 const next=reset?caption.initial:Math.round((caption.offset+seconds)*1000)/1000;
 if(!reset&&!timedLines(caption.lines,next,track.duration).length)return false;
 caption.offset=next;
 if(reset){
   caption.approximate=caption.originalApproximate;
   if(caption.partial)for(const line of caption.lines){
     delete line.time;delete line.anchors;delete line.words;delete line.estimated;
   }
   try{localStorage.removeItem(timingKey(track,caption))}catch{}
 }else if(caption.source!=='audio')save(track,caption);
 return true;
}
export async function fetchCaption(track,request){
 const clip=recording(track);
 const info=songInfo(track);
 const key=JSON.stringify([clip?.[0],info]);
 if(!cache.has(key)){
   if(cache.size>=40)cache.delete(cache.keys().next().value);
   cache.set(key,lookup(track,clip,request).then(value=>{
     if(!value)cache.delete(key);
     return value;
   },e=>{cache.delete(key);throw e}));
 }
 // Read the small MP4 header in parallel with the lyrics. This avoids
 // waiting for an entire transcription on ordinary timed previews.
 const detected=track.preview&&!clip&&track.previewStart==null?
   inspectPreview(track,AbortSignal.timeout(4500)).catch(()=>null):null;
 const result=await cache.get(key);
 if(!result)return null;
 if(result.instrumental)return {instrumental:true,id:result.id,lines:[],offset:0,checked:true,wordsChecked:true};
 const {text,words}=result;
 let lines=lyrics(text,true);
 if(!lines.length)return null;
 const measured=measuredLines(clip,result.id,lines);
 if(measured)lines=measured;
 const timed=lines.every(l=>Number.isFinite(l.time));
 const partial=!!track.preview&&!timed;
 if(timed){
   if(!measured)wordTimes(lines,words);
   if(clip?.[0]===result.id)lines=separateVocals(lines,result.id);
   if(!measured&&result.alternate)wordTimes(lines,result.alternate,true);
 }else if(partial){
   // A plain transcript has no timeline. Only show lines we have heard.
   lines=lines.map(({text})=>({text}));
 }else{
   for(const line of lines)line.time=line.fraction*track.duration;
 }
 const known=clip&&(clip[0]===result.id||measured)?clip[1]:null;
 const starts=timed?await detected:null;
 const marker=track.preview?(timed?track.previewStart??known??(starts?.length===1?starts[0]:null):null):0;
 const offset=Number.isFinite(marker)&&marker>=0&&timedLines(lines,marker,track.duration).length?marker:null;
 return restoreTiming(track,{lines,offset,starts,id:result.id,timed,partial,approximate:!timed||offset==null,source:result.source,url:result.url});
}
export function audioCaption(){
 return {source:'audio',id:'audio',lines:[],timed:true,offset:null,initial:0,approximate:true,originalApproximate:true};
}
export function alignPreview(track,caption,tokens){
 if(!track.preview||caption.offset!=null)return false;
 const match=matchPreview(caption.lines,caption.timed,tokens)||
   matchCut(caption.lines,caption.starts,tokens);
 if(!match){
   const fragments=transcribedLines(tokens,caption.lines);
   if(!fragments.length)return false;
   if(caption.source==='audio'){
     caption.lines=fragments;
     caption.offset=0;
   }else caption.fragments=fragments;
   return true;
 }
 if(caption.partial){
   if(!applyCues(caption,match.cues))return false;
 }else{
   if(track.fullDuration&&match.offset+track.duration>track.fullDuration+2)return false;
   if(!timedLines(caption.lines,match.offset,track.duration).length)return false;
   caption.offset=match.offset;
   caption.approximate=false;
 }
 for(const {index,word,at,end} of match.anchors){
   const line=caption.lines[index];
   if(!line||line.words||!Number.isFinite(line.time))continue;
   (line.anchors??=[]).push({word,at:at+caption.offset,end:end+caption.offset});
 }
 save(track,caption);
 return true;
}
export function lineAt(track,caption,index,t){
 const line=caption.lines[index];
 if(!line||!Number.isFinite(t)||t<0||t>=track.duration)return;
 if(caption.partial){
   // Keep only anchors that still occur in playback order after a correction.
   for(const [i,row] of caption.lines.entries()){
     if((i<index&&row.time>=t+caption.offset)||(i>index&&row.time<=t+caption.offset))delete row.time;
   }
   caption.offset??=0;
   const delta=t+caption.offset-line.time;
   if(Number.isFinite(delta)){
     for(const w of line.words||[]){w.at+=delta;w.end+=delta}
     for(const a of line.anchors||[]){a.at+=delta;a.end+=delta}
   }
   line.time=t+caption.offset;
 }else{
   caption.offset=line.time-t;
   caption.approximate=caption.source==='audio';
 }
 if(caption.source!=='audio')save(track,caption);
}
