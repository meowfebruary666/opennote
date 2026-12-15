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
