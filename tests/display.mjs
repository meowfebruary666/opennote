import assert from 'node:assert/strict';
import {framing,lettering,fontScenes,matchFont,variation} from '../public/artwork.js';
import {albums,radiohead} from '../public/tracks.js';

const focus=[.9,.05];
for(const [w,h] of [[320,568],[390,844],[844,390],[1024,768],[640,640]]){
 for(const ratio of [.5,1,1.8]){
  const art=framing(w,h,ratio,focus);
  if(Math.min(w/h/ratio,ratio*h/w)<.8){
   assert.ok(art.centered);
   assert.ok(art.width<=w && art.height<=h);
   assert.equal(art.width+2*art.left,w);
   assert.equal(art.height+2*art.top,h);
   assert.ok(Math.abs(art.width/art.height-ratio)<1e-6);
  }else{
   assert.ok(art.width>=w && art.height>=h);
  }
 }
 const square=framing(w,h,1,focus,'centered');
 assert.equal(square.width,Math.min(w,h));
 assert.equal(square.width,square.height);
 assert.equal(square.width+2*square.left,w);
 assert.equal(square.height+2*square.top,h);
}
const currents=framing(390,844,1,focus,'currents');
assert.ok(currents.height>=844 && currents.width===currents.height);
const catalog=[...albums,radiohead,{artist:'coldplay',title:'yellow'},{artist:'daft punk',title:'get lucky'}];
const selected=catalog.map(t=>matchFont(t,true));
assert.equal(new Set(selected).size,catalog.length);
assert.equal(fontScenes.length,lettering.length);
assert.equal(matchFont({...albums[1],fixedFont:true,font:0}),0);
const unknown=Array.from({length:lettering.length-catalog.length},(_,i)=>({artist:'same band',title:'track '+i,bpm:88,genre:'rock'}));
const other=unknown.map(t=>matchFont(t,true));
assert.equal(new Set([...selected,...other]).size,lettering.length);
unknown.forEach((t,i)=>assert.equal(matchFont({...t,title:t.title.toUpperCase()}),other[i]));
assert.notDeepEqual(variation(unknown[1]),variation(unknown[2]));
console.log('artwork and font tests passed');

const {safeFocus}=await import('../public/artwork.js');
function sample(blocks){
 const pixels=new Uint8ClampedArray(100*100*4);
 for(let y=5;y<95;y++)for(const [left,right] of blocks){
   for(let x=left;x<right;x++)pixels[4*(100*y+x)]=255;
 }
 return pixels;
}
assert.deepEqual(safeFocus(sample([[40,60]]),100,100,.46,true),[.5,.5]);
assert.ok(safeFocus(sample([[7,27]]),100,100,.46,true)[0]<.35);
assert.equal(safeFocus(sample([[7,27],[75,90]]),100,100,.46,true),null);
assert.equal(safeFocus(sample([[40,60]]),100,100,.46,false),null);
assert.equal(safeFocus(sample([]),100,100,.46,false),null);
const {genres,styleFor,observe,clearStyle}=await import('../public/taste.js');
assert.equal(genres('Rock, indie  rock, R&B, rock'),'rock, indie rock, r&b');
for(const invalid of [' ', '🎨','<tag>', 'a'.repeat(33)])assert.throws(()=>genres(invalid));
const profile={genres:'rock, indie rock',library:'one'};
const store=new Map();
globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
const audio=new EventTarget();
function tick(time){audio.currentTime=time;audio.dispatchEvent(new Event('timeupdate'))}
for(let n=0;n<4;n++){
 const stop=observe(audio,{genre:'Jazz'},profile);
 tick(22);
 if(!n)assert.equal(store.size,0);
 for(let t=22;t<=31;t+=.25)tick(t);
 stop();
}
assert.equal(styleFor(profile)[0],'jazz');
assert.equal(styleFor({...profile,library:'two'})[0],'rock');
clearStyle(profile);
assert.equal(styleFor(profile)[0],'rock');
console.log('automatic framing, genre ranking, listening and isolation passed');

const {activeLine,clipStart,lyricText}=await import('../public/player.js');
const lines=[{time:1,end:2},{time:2.3,end:3},{time:6,end:7}];
assert.equal(activeLine(lines,.8,10),-1);
assert.equal(activeLine(lines,2.1,10),0);
assert.equal(activeLine(lines,2.3,10),1);
assert.equal(activeLine(lines,4,10),-1);
assert.equal(activeLine(lines,7,10),-1);
assert.equal(clipStart({duration:30,noteStart:12.3}),12.3);
assert.equal(clipStart({duration:30,noteStart:32}),0);
assert.equal(lyricText('ass',true,albums[0]),'ass');
assert.equal(lyricText('ass',false,albums[0]),'•••');

const {highlight,needsSpotify}=await import('../public/player.js');
const demo={title:'stay here',spotifyId:'fixture',src:'preview',duration:30,fullDuration:180};
const transcript={timed:true,offset:70,lines:['intro','stay here','through the night','verse','stay here','through the night'].map((text,i)=>({text,time:[0,28,32,70,76.25,79][i]}))};
assert.deepEqual(highlight(demo,transcript),{position:6,preview:true,matched:true});
assert.equal(highlight({...demo,src:null},transcript).position,27.8);
assert.equal(highlight({...demo,title:'other'},transcript).position,6);
assert.equal(highlight(demo,{...transcript,offset:null}).position,0);
assert.equal(highlight(demo,{...transcript,offset:49}).matched,false);
assert.equal(needsSpotify({...demo,noteStart:6}),false);
assert.ok(needsSpotify({...demo,songStart:76}));
