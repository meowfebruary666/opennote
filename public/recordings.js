// Confirmed starts in seconds on the LRCLIB recording. Check the actual Apple
// asset as well as the store id because Apple can replace a preview in place.
const previews={
 1669073758:[27195181,7,'11031544390201759487'],
 1790783621:[27195181,7,'17408886322216425588'],
 1097861836:[7077341,30.18,'5277404092043261430'],
 1109715309:[7756481,30.1,'1179366535087719219'],
 1781270323:[29699337,69.55,'8283505998481315852'],
 1097861833:[34274747,30.05,'563254257801619937'],
 1109715293:[33984,29.8,'7126755987197906481'],
 1442846038:[571255,44.7,'16441568084654417704'],
 1440838708:[303911,153,'16483469776306833254'],
 617154366:[3735335,48.1,'6906185026678279401'],
 1122782283:[7754279,42.6,'10593596652344378873']
};
export function recording(track){
 const id=track.appleId??(track.id==='exit-music'?1097861833:track.id.replace(/^apple-/,''));
 const clip=previews[id];
 return track.preview&&clip&&track.src?.split('?')[0].endsWith('/mzaf_'+clip[2]+'.plus.aac.p.m4a')?clip:null;
}

// Read only the provider's plain word/start fields. Ignore other YAML
// constructs, and keep the original LRC whenever the two texts disagree.
export function wordTimes(lines,file){
 if(typeof file!=='string'||file.length>250000)return;
 let cue=null,words=[],end,label;
 const finish=()=>{
   if(!cue)return;
   if(words.length?words.map(w=>w.value).join(' ')!==cue.text:label!==cue.text)return;
   if(end>cue.time&&end<=cue.time+45)cue.end=end;
   if(!words.length||cue.words)return;
   if(words.some((w,i)=>w.at<cue.time-.15||(i&&w.at<words[i-1].at)||w.at>cue.time+45))return;
   cue.words=words.map((w,i)=>({...w,end:words[i+1]?.at??cue.end??null}));
 };
 const byTime=new Map(lines.map(l=>[Math.round(l.time*100),l]));
 const data=file.split(/\r?\n/);
 for(let i=0;i<data.length;i++){
   const line=data[i];
   if(line.startsWith('- text:')){
     finish();words=[];
     label=line.slice(7).trim().toLowerCase().replace(/^'(.*)'$/,'$1').replaceAll("''","'");
     const stamp=Number(data[i+1]?.match(/^  start_ms: (\d+)$/)?.[1]);
     end=Number(data[i+2]?.match(/^  end_ms: (\d+)$/)?.[1])/1000;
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
 const entrances=new Map([[15835,160.87],[16309,167.11],[17084,173.23],[17529,178.05]]);
 return lines.flatMap(line=>{
   const at=entrances.get(Math.round(line.time*100));
   const parts=line.text.match(/^(.+?)\s+(\(.+\))$/);
   if(!at||!parts||line.words)return [line];
   return [{text:parts[1],time:line.time,end:at},{text:parts[2],time:at,end:line.end}];
 });
}

// Word onsets and the final vocal release of each line, in seconds from
// the beginning of both 30-second Chewing Glass previews. Keep the provider's
// text and decline the mapping if a revision changes its line structure.
const chewingGlass=[
 [1.18,1.77,2.18,2.43,2.60,3.94],
 [4.38,4.96,5.36,5.65,5.77,6.35,6.94],
 [7.28,7.77,7.98,8.07,8.99,9.37,9.54,9.64,10.82],
 [13.56,14.31,14.74,14.94,15.10,15.65,16.45],
 [17.04,17.33,17.50,17.97,18.16,18.26,18.61,18.81,19.65],
 [19.70,20.31,21.50,21.88,23.66],
 [26.34,26.99,27.25,27.63,27.99,28.59,28.76,28.93,30]
];
export function measuredLines(clip,id,lines){
 if(clip?.[0]!==27195181||![23835206,27195181].includes(id))return null;
 const result=[];
 for(const [i,times] of chewingGlass.entries()){
   const parts=lines[i]?.text.split(/\s+/);
   if(parts?.length!==times.length-1)return null;
   const words=parts.map((value,j)=>({value,at:clip[1]+times[j],end:clip[1]+times[j+1]}));
   result.push({text:lines[i].text,time:words[0].at,end:words.at(-1).end,words});
 }
 return result;
}
