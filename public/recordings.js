import {crabLine} from './crabs.js';

// Confirmed starts in seconds on the LRCLIB recording. Check the actual Apple
// asset as well as the store id because Apple can replace a preview in place.
const previews={
 1770405721:[12787091,60,'10422698656032913338'],
 1763254026:[11837497,60,'8466669290829359663'],
 // Bloodhail's edit list also fits 301s. The vocals match the 45s cut.
 913726110:[450247,45,'5139944840910240395'],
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

export {wordTimes} from './word-cues.js';

// The call and response are sung at different times on this clip, but
// the provider prints them together. Split the backing part at its entrance.
export function separateVocals(lines,id){
 // The album and single use the same cut. Both sources time only the line.
 if(id===12787091||id===11837497){
   const line=lines.find(l=>Math.abs(l.time-79)<.25&&crabLine(l.text));
   const parts=line?.text.split(/\s+/);
   if(parts?.length===5&&!line.words){
     const times=[79.03,79.64,80.17,80.87,81.08,81.98];
     line.time=times[0];
     line.end=times.at(-1);
     line.words=parts.map((value,i)=>({value,at:times[i],end:times[i+1]}));
   }
 }
 // Vocal ranges measured on the verified Bloodhail preview. Keep
 // other editions and provider revisions on their own timestamps.
 if(id===450247&&[51.19,54.67,63.13,67.43].every((t,i)=>lines[i]?.time===t)){
   lines[0].time=51.4;
   lines[1].end=58.35;
   lines[2].time=64.3;
   lines[3].end=72.8;
 }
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
