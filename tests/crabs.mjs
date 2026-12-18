import assert from 'node:assert/strict';
import {crabCue} from '../public/crabs.js';
import {fetchCaption,timedLines,adjustTiming} from '../public/captions.js';

const text='remélem rákot kapnak a rákok';
for(const [appleId,asset,id,start] of [
 [1770405721,'10422698656032913338',12787091,'19.12'],
 [1763254026,'8466669290829359663',11837497,'18.96']
]){
 const track={appleId,id:'apple-'+appleId,preview:true,duration:30,fullDuration:252,
   artist:'lil kubik a creeper',title:'a férfi aki beleesett az árokba (feat. csöves tom & lil krekka)',
   src:'https://audio-ssl.itunes.apple.com/itunes-assets/mzaf_'+asset+'.plus.aac.p.m4a'};
 const caption=await fetchCaption(track,async (path,query)=>{
   assert.equal(query.recording,id);
   return {lyrics:{id,timed:true,text:'[01:'+start+']'+text+'\n[01:22.01]next'}};
 });
 const [line,next]=timedLines(caption.lines,caption.offset,30);
 const cue=crabCue(track,line,next.time);
 assert.equal(line.words[cue.index].value,'rákok');
 assert.equal(cue.at,line.words[4].at);
 assert.ok(Math.abs(cue.at-21.08)<.001);
 assert.ok(cue.at>line.words[1].end&&cue.until<=next.time);
 assert.equal(crabCue(track,next),null);
 adjustTiming(track,caption,.25);
 const shifted=timedLines(caption.lines,caption.offset,30)[0];
 assert.equal(crabCue(track,shifted).at,cue.at-.25);
}
const local={artist:'Lil Kubik A Creeper',title:'a ferfi aki beleesett az arokba'};
const line={text:'REMELEM RAKOT KAPNAK A RAKOK!',time:79,end:82};
assert.equal(crabCue(local,line).index,4);
assert.equal(crabCue({...local,artist:'someone else'},line),null);
assert.equal(crabCue({...local,title:'another song'},line),null);
assert.equal(crabCue(local,{...line,text:'rákot'}),null);
console.log('crab cue matches both previews, timing adjustments and unaccented imports');
