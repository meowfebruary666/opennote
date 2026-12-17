import {vocalEnd} from './player.js';
import {decodeTrack} from './listen.js';
import {wordTimes,recording} from './recordings.js';
import {songInfo} from './lookup.js';

const alternate=new Map();
const recent=new Map();

function windows(track,caption){
 const rows=[];
 for(const [index,line] of caption.lines.entries()){
   if(!Number.isFinite(line.time))continue;
   const time=line.time-caption.offset;
   if(time>=track.duration)break;
   // Preserve the next line boundary even if that line already has words.
   const next=caption.lines[index+1]?.time;
   const anchors=line.anchors?.map(a=>({...a,at:a.at-caption.offset,end:a.end-caption.offset}));
   let end=(vocalEnd(line,next??caption.offset+track.duration)??next)-caption.offset;
   if(!Number.isFinite(end)){
     const last=anchors?.at(-1);
     const finalWord=last&&last.word===line.text.split(/\s+/).length-1;
     end=Math.min(track.duration,finalWord?last.end+.1:time+8);
   }
   if(end<=0||line.words)continue;
   rows.push({index,time,end,text:line.text,anchors});
 }
 return rows;
}

// The direct recording endpoint has no alternate editions. Search the same
// metadata only for public previews missing word cues. Never replace text.
async function supplement(track,caption,request,signal){
 if(!track.preview||!caption.timed||recording(track)?.[0]!==caption.id)return;
 const info=songInfo(track);
 const key=JSON.stringify(info);
 try{
   if(!alternate.has(key)){
     if(alternate.size>=32)alternate.delete(alternate.keys().next().value);
     alternate.set(key,request('lyrics',info).catch(()=>{alternate.delete(key);return null}));
   }
   const data=await alternate.get(key);
   if(signal.aborted||!data?.lyrics)return;
   for(const file of [data.lyrics.words,data.lyrics.alternate])wordTimes(caption.lines,file,true);
 }catch{} // The selected recording stays playable without alternate timing.
}

function apply(caption,changes){
 for(const {index,words} of changes){
   const line=caption.lines[index];
   if(!line||line.words||!words.length)continue;
   line.words=words.map(w=>({...w,at:w.at+caption.offset,end:w.end+caption.offset}));
   const release=line.words.at(-1).end;
   if(line.end==null&&Number.isFinite(release))line.end=release;
   line.estimated=true;
   caption.estimated=true;
 }
}

function analyze(worker,mid,side,lines,signal){
 return new Promise((resolve,reject)=>{
   function cancel(){reject(signal.reason)}
   signal.addEventListener('abort',cancel,{once:true});
   const finish=()=>signal.removeEventListener('abort',cancel);
   worker.onmessage=e=>{finish();resolve(e.data)};
   worker.onerror=()=>{finish();reject(Error('audio analysis unavailable'))};
   worker.postMessage({mid,side,lines},side?[mid.buffer,side.buffer]:[mid.buffer]);
 });
}

export async function syncWords(track,caption,request,signal){
 if(caption.offset==null||!caption.lines.length)return;
 const missing=windows(track,caption);
 if(!missing.length)return;
 const key=track.preview?JSON.stringify([track.src,caption.id,caption.offset,missing]):null;
 if(key&&recent.has(key)){
   const cached=recent.get(key);
   for(const {index,words,end,estimated} of cached){
     const line=caption.lines[index];
     if(line&&!line.words){
       Object.assign(line,{words,end,estimated});
       if(estimated)caption.estimated=true;
     }
   }
   return;
 }
 const extra=supplement(track,caption,request,signal);
 // Decode in parallel. The audio and analysis always stay on this device.
 const decoded=await decodeTrack(track,signal).catch(()=>null);
 await extra;
 if(signal.aborted)return;
 const pending=windows(track,caption);
 if(decoded&&pending.length&&globalThis.Worker){
   const worker=new Worker(new URL('./pulse-worker.js',import.meta.url),{type:'module'});
   try{
     const {mid,side}=decoded;
     // Keep the worker's working set bounded for full-length imports.
     for(let from=0;from<mid.length/16000;from+=45){
       signal.throwIfAborted();
       const rows=pending.filter(l=>(!from||l.time>=from)&&l.time<from+45)
         .map(l=>({...l,time:l.time-from,end:l.end-from,
           anchors:l.anchors?.map(a=>({...a,at:a.at-from,end:a.end-from}))}));
       if(!rows.length)continue;
       const start=from*16000,stop=(from+80)*16000;
       const result=await analyze(worker,mid.slice(start,stop),side?.slice(start,stop),rows,signal);
       signal.throwIfAborted();
       apply(caption,result.map(r=>({index:rows[r.index].index,
         words:r.words.map(w=>({...w,at:w.at+from,end:w.end+from}))})));
     }
   }finally{worker.terminate()}
 }
 if(key&&!signal.aborted){
   const filled=missing.flatMap(({index})=>{
     const {words,end,estimated}=caption.lines[index];
     return words?[{index,words,end,estimated}]:[];
   });
   if(filled.length){
     if(recent.size>=32)recent.delete(recent.keys().next().value);
     recent.set(key,filled);
   }
 }
}
