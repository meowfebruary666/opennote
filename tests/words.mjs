import assert from 'node:assert/strict';
import {activity,estimate,parts} from '../public/pulse.js';
import {wordTimes} from '../public/word-cues.js';
import {syncWords} from '../public/sync.js';
import {timedLines} from '../public/captions.js';

// Same lyrics, different performance. A text-only animation cannot pass both.
function performance(times){
 const audio=new Float32Array(40000);
 for(const [j,t] of times.entries()){
   for(let i=0;i<4700;i++){
     audio[Math.round(16000*t)+i]=.3*Math.sin(i/4700*Math.PI)*(Math.sin(i*.077)+Math.sin(i*(.32+j*.02)));
   }
 }
 return audio;
}
const line={text:'turn the blue sky',time:.25,end:2.4};
for(const times of [[.25,.84,1.3,1.87],[.25,.65,1.55,2],[.25,.77,1.14,1.75]]){
 const frames=activity(performance(times));
 const [aligned]=estimate([line],frames,2.5);
 assert.equal(aligned.words.length,4);
 aligned.words.forEach(({at,end},i)=>{
   assert.ok(Math.abs(at-times[i])<=.04);
   assert.ok(end>at&&end<=line.end);
 });
 assert.deepEqual(estimate([{...line,words:aligned.words}],frames,2.5),[]);
 assert.deepEqual(estimate([{...line,time:-1}],frames,2.5),[]);
}
assert.deepEqual(estimate([line],activity(new Float32Array(40000)),2.5),[]);
assert.equal(parts('明日は晴れる').join(''),'明日は晴れる');

const file=`lines:
- text: 'COLOUR me'
  start_ms: 7500
  end_ms: 8400
  words:
  - text: 'COLOUR '
    start_ms: 7500
  - text: me
    start_ms: 8050
- text: blue
  start_ms: 8400
  end_ms: 9600
  words:
  - text: blue
    start_ms: 8400
- text: color me blue
  start_ms: 24000
  end_ms: 26900
  words:
  - text: 'color '
    start_ms: 24000
  - text: me
    start_ms: 25000
  - text: blue
    start_ms: 26000`;
const lines=[{time:8,text:'color me blue!'},{time:15,text:'color me blue!'},{time:24,text:'color me blue!'}];
wordTimes(lines,file);
assert.deepEqual(lines[0].words.map(w=>w.at),[8,8.55,8.9]);
assert.equal(lines[0].words.at(-1).value,'blue!');
assert.equal(lines[1].words,undefined);
assert.deepEqual(lines[2].words.map(w=>w.at),[24,25,26]);
assert.equal(lines[2].end,26.9);
const trusted=structuredClone(lines[0]);
wordTimes(lines,file.replace('8050','8300'),true);
assert.deepEqual(lines[0],trusted);

// Simulate the worker and decoder to exercise cancellation, using only
// in-memory audio. An imported file must never trigger a metadata lookup.
const original=globalThis.fetch;
globalThis.fetch=()=>assert.fail('audio left the device');
const pcm=performance([.25,.65,1.55,2]);
globalThis.OfflineAudioContext=class{
 async decodeAudioData(){
   return {getChannelData:()=>pcm,numberOfChannels:1,length:pcm.length,duration:2.5};
 }
};
let stopped=0;
globalThis.Worker=class{
 postMessage({mid,side,lines}){
   queueMicrotask(()=>this.onmessage({data:estimate(lines,activity(mid,side),mid.length/16000)}));
 }
 terminate(){stopped++}
};
const track={id:'import',file:new Blob([pcm]),duration:2.5};
const target={lines:[{...line,time:45.25,end:47.4}],offset:45,timed:true};
const ctrl=new AbortController();
await syncWords(track,target,()=>assert.fail(),ctrl.signal);
assert.ok(target.estimated);
assert.equal(stopped,1);
const [clip]=timedLines(target.lines,45,2.5);
assert.ok(Math.abs(clip.words[2].at-1.55)<.04);
assert.equal(target.lines[0].time,45.25);
const canceled={lines:[line],offset:0};
ctrl.abort();
await syncWords(track,canceled,()=>assert.fail(),ctrl.signal);
assert.equal(line.words,undefined);
globalThis.fetch=original;
console.log('audio-dependent word timing, silence, alternate editions, imports and cancellation passed');
