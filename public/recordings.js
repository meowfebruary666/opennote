// Confirmed starts in seconds on the LRCLIB recording. Check the actual Apple
// asset as well as the store id because Apple can replace a preview in place.
const previews={
 1097861836:[7077341,30.18,'5277404092043261430'],
 1109715309:[7756481,30.1,'1179366535087719219'],
 1781270323:[29699337,69.55,'8283505998481315852'],
 1097861833:[34274747,30.05,'563254257801619937'],
 1109715293:[33984,29.8,'7126755987197906481'],
 1442846038:[571255,44.7,'16441568084654417704'],
 1440838708:[303911,77.35,'16483469776306833254'],
 617154366:[3735335,48.1,'6906185026678279401'],
 1122782283:[7754279,42.6,'10593596652344378873']
};
export function recording(track){
 const id=track.appleId??(track.id==='exit-music'?1097861833:track.id.replace(/^apple-/,''));
 const clip=previews[id];
 return track.preview&&clip&&track.src?.endsWith('/mzaf_'+clip[2]+'.plus.aac.p.m4a')?clip:null;
}

// Read only the provider's plain word/start fields. Ignore other YAML
// constructs, and keep the original LRC whenever the two texts disagree.
export function wordTimes(lines,file){
 if(typeof file!=='string'||file.length>250000)return;
 let cue=null,words=[];
 const finish=()=>{
   if(!cue||!words.length||cue.words)return;
   if(words.map(w=>w.value).join(' ')!==cue.text)return;
   if(words.some((w,i)=>w.at<cue.time-.15||(i&&w.at<words[i-1].at)||w.at>cue.time+45))return;
   cue.words=words.map((w,i)=>({...w,end:words[i+1]?.at??null}));
 };
 const byTime=new Map(lines.map(l=>[Math.round(l.time*100),l]));
 const data=file.split(/\r?\n/);
 for(let i=0;i<data.length;i++){
   const line=data[i];
   if(line.startsWith('- text:')){
     finish();words=[];
     const stamp=Number(data[i+1]?.match(/^  start_ms: (\d+)$/)?.[1]);
     const tick=Math.round(stamp/10);
     cue=byTime.get(tick);
     for(let delta=1;delta<=14&&!cue;delta++)cue=byTime.get(tick+delta)??byTime.get(tick-delta);
   }else if(cue&&line.startsWith('  - text: ')){
     let value=line.slice(10).trim();
     if(value.startsWith("'")&&value.endsWith("'"))value=value.slice(1,-1).replaceAll("''","'");
     else if(value.startsWith('"')&&value.endsWith('"'))value=value.slice(1,-1);
     const at=Number(data[i+1]?.match(/^    start_ms: (\d+)$/)?.[1])/1000;
     if(Number.isFinite(at))words.push({value:value.trim().toLowerCase(),at});
   }
 }
 finish();
}

// The call and response are sung at different times on this clip, but
// the provider prints them together. Split the backing part at its entrance.
export function separateVocals(lines,id){
 if(id!==303911)return lines;
 const entrances=new Map([[8255,85.22],[8715,91.46],[9507,97.58],[9962,102.4]]);
 return lines.flatMap(line=>{
   const at=entrances.get(Math.round(line.time*100));
   const parts=line.text.match(/^(.+?)\s+(\(.+\))$/);
   if(!at||!parts||line.words)return [line];
   return [{text:parts[1],time:line.time},{text:parts[2],time:at}];
 });
}
