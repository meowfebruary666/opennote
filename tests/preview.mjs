import assert from 'node:assert/strict';
import {previewPosition} from '../public/preview.js';
import {fetchCaption,timedLines} from '../public/captions.js';
import {lyrics} from '../public/tracks.js';

function box(type,...fields){
 const bytes=fields.map(f=>{
   if(Buffer.isBuffer(f))return f;
   const n=Buffer.alloc(4);
   n.writeUInt32BE(f);
   return n;
 });
 const data=Buffer.concat([Buffer.alloc(4),Buffer.from(type),...bytes]);
 data.writeUInt32BE(data.length);
 return data;
}
function header(skip,rate=44100){
 const data=box('moov',box('mvhd',0,0,0,1000,30024),box('trak',
   box('edts',box('elst',0,1,Math.floor((1324032-skip)/44.1),skip,65536)),
   box('mdia',box('mdhd',0,0,0,rate,1324032))));
 return new Uint8Array(data).buffer;
}
// Sample trim counts from Apple preview headers, including the later chorus.
for(const [trim,duration,expected] of [[476,182,7],[1016,267,30],[164,362,153],[876,270,43],[596,178,69],[340,272,5]]){
 assert.equal(previewPosition(header(trim),duration),expected);
}
assert.equal(previewPosition(header(1016),345),null);
assert.equal(previewPosition(header(1016),45),null);
assert.equal(previewPosition(header(1016,48000),245),null);
assert.equal(previewPosition(header(1024),245),null);
assert.equal(previewPosition(header(0),245),null);
const sample=header(476);
for(let n=0;n<sample.byteLength;n++)assert.equal(previewPosition(sample.slice(0,n),182),null);
const track={preview:true,title:'sample',artist:'artist',fullDuration:182,duration:30,
 id:'apple-710',src:'https://audio-ssl.itunes.apple.com/itunes-assets/example.m4a'};
const original=globalThis.fetch;
globalThis.fetch=async (url,options)=>{
 assert.equal(options.headers.Range,'bytes=0-32767');
 assert.equal(url.href,track.src);
 return new Response(header(1016),{status:206});
};
const cap=await fetchCaption(track,async()=>({lyrics:{id:5,timed:true,
 text:'[00:02.00]intro\n[00:20.00]first part\n[00:26.00]\n[00:32.75]later part\n[00:36.00]♪\n[01:10.00]ending'}}));
assert.equal(cap.offset,30);
assert.deepEqual(timedLines(cap.lines,cap.offset,30),[{time:2.75,text:'later part',end:6}]);
globalThis.fetch=original;
const supplied=lyrics('[00:01.00]<00:01.00>hold <00:01.40>still<00:02.10>\n[00:09.00]next');
assert.equal(supplied[0].end,2.1);
assert.deepEqual(timedLines(supplied,3,30),[{text:'next',time:6}]);

// Synthetic text following the original provider's word counts, no copied lyrics.
const plain=[5,6,8,6,8,4,8].map((n,i)=>Array(n).fill('line'+i).join(' ')).join('\n');
for(const [id,asset] of [[1669073758,'11031544390201759487'],[1790783621,'17408886322216425588']]){
 const song={...track,title:'chewing glass',artist:'james and the cold gun',id:'apple-'+id,appleId:id,
  src:'https://audio-ssl.itunes.apple.com/itunes-assets/a/mzaf_'+asset+'.plus.aac.p.m4a'};
 const caption=await fetchCaption(song,async(path,q)=>{
   assert.equal(q.recording,27195181);
   return {lyrics:{id:27195181,text:plain,timed:false}};
 });
 const visible=timedLines(caption.lines,caption.offset,30);
 assert.deepEqual(visible.map(l=>l.time),[1.18,4.38,7.28,13.56,17.04,19.7,26.34]);
 assert.equal(visible.flatMap(l=>l.words).length,45);
 for(const line of visible){
   assert.ok(Math.abs(line.time-line.words[0].at)<.001);
   assert.equal(line.end,line.words.at(-1).end);
   assert.ok(line.words.every(w=>w.at<w.end));
 }
 for(const t of [0,11.5,24.5])assert.ok(!visible.some(l=>l.time<=t&&l.end>t));
}
console.log('preview positioning, invalid and ambiguous cuts, silence and both chewing glass clips passed');

import {recording} from '../public/recordings.js';
import {matchCut} from '../public/alignment.js';
const bloodhail={...track,title:'bloodhail',artist:'have a nice life',album:'deathconsciousness',
 appleId:913726110,id:'apple-913726110',fullDuration:338,
 src:'https://audio-ssl.itunes.apple.com/itunes-assets/a/mzaf_5139944840910240395.plus.aac.p.m4a'};
assert.equal(previewPosition(header(1012),338),null);
assert.equal(recording({...bloodhail,src:track.src}),null);
const blood=await fetchCaption(bloodhail,async(path,q)=>{
 assert.equal(q.recording,450247);
 return {lyrics:{id:450247,timed:true,text:'[00:51.19]first cue\n[00:54.67]next cue\n[05:05.00]later section'}};
});
assert.equal(blood.offset,45);
assert.deepEqual(timedLines(blood.lines,blood.offset,30).map(l=>l.time),[6.19,9.67]);
const lines=[{time:51,text:'quiet'},{time:55,text:'night falls'}];
const words=[[6,7,' quiet',.9],[10,11,' night',.9],[11.3,12,' falls',.9]];
assert.equal(matchCut(lines,[45,301],words).offset,45);
assert.equal(matchCut(lines,[45,301],words.slice(0,2)),null);
const reprise=lines.map(l=>({...l,time:l.time+256}));
assert.equal(matchCut([...lines,...reprise],[45,301],words),null);
assert.equal(matchCut(reprise,[45,301],words).offset,301);
console.log('bloodhail, alternate cuts and ambiguous chorus checks passed');

import {activeLine} from '../public/player.js';
import {separateVocals} from '../public/recordings.js';
const sections=timedLines(separateVocals([51.19,54.67,63.13,67.43].map(time=>({time,text:'sample'})),450247),45,30);
for(const [time,index] of [[0,-1],[6.5,0],[10,1],[14,-1],[19.4,2],[24,3],[28,-1],[15,-1],[8,0]]){
 assert.equal(activeLine(sections,time,30),index);
}
