// Use timings only for the exact Spotify clip that was checked.
const spotifyClips={
 '4Na0siMtWOW9pJoWJ1Ponv':[34274747,84.7,'b0df587478b3aab22ebb6ed8c8178cfe0307e61c'],
 '6MXXY2eiWkpDCezVCc0cMH':[571255,130.3,'db99c81aacfb47b85a37bbc131556a53c2547a63'],
 '52ojopYMUzeNcudsoz7O9D':[303911,170.47,'5a899c2e48f474ac5cc4cd4472596f328331170a'],
 '5Qv2Nby1xTr9pQyjkrc94J':[33984,121.5,'6651c3f7d1f36876785355e7094b1f57212ce4fd'],
};
export function recording(track){
 const clip=spotifyClips[track.spotifyId];
 return clip&&track.src==='https://p.scdn.co/mp3-preview/'+clip[2]?clip:null;
}

export {wordTimes} from './word-cues.js';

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
