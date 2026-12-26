import assert from 'node:assert/strict';
import {isCastSong,pictureCues} from '../public/cast.js';
import {clipStart} from '../public/player.js';
import {fetchCaption,timedLines} from '../public/captions.js';
import {songFont} from '../public/artwork.js';

const song={artist:'Jack Caunter',title:'Spongebob, Patrick, Squidward, Sandy (feat. roastfellow)',duration:169};
const apple={...song,preview:true,id:'apple-1595627559',appleId:1595627559,fullDuration:169,duration:30};
assert.ok(isCastSong(apple));
assert.ok(isCastSong({...song,title:'SpongeBob, Patrick'}));
assert.ok(isCastSong({...song,artist:'Jack Caunter / roastfellow'}));
assert.ok(!isCastSong({...song,artist:'another artist'}));
assert.ok(!isCastSong({...song,title:'another song'}));
assert.ok(!isCastSong({...song,episode:true}));
assert.equal(songFont(song),33);
assert.equal(songFont({...song,fixedFont:true,font:9}),9);
assert.equal(clipStart(song),15);
assert.equal(clipStart(apple),15);
assert.equal(clipStart({...apple,previewStart:6}),9);
assert.equal(clipStart({...apple,noteStart:0}),0);
assert.equal(clipStart({...apple,noteStart:8.5}),8.5);
assert.equal(clipStart({...song,selected:false,noteStart:0}),15);
assert.equal(clipStart(song,10),0);

const names=['gary','karen','krabs','larry','neptune','patrick','pearl','plankton','puff','sandy','spongebob','squidward'];
for(const name of names)assert.equal(pictureCues({text:name,time:4},7)[0].name,name);
assert.deepEqual(pictureCues({text:'Mr. Krabs, King Neptune!',time:4},8),[{name:'krabs',at:4},{name:'neptune',at:6}]);
assert.deepEqual(pictureCues({text:'sandyland, patrickson',time:4},7),[]);
assert.deepEqual(pictureCues({time:0,words:[{value:'Sponge',at:0},{value:'Bob',at:.4},{value:'Ms.',at:1.55},{value:'Puff!',at:1.9}]},3),
 [{name:'spongebob',at:0},{name:'puff',at:1.55}]);

// Artificial caption with non-musical timestamps to exercise the preview offset.
const caption=await fetchCaption({...apple,previewStart:5},async (path,q)=>{
 assert.equal(path,'lyrics');
 assert.equal(q.recording,23382845);
 return {lyrics:{id:23382845,timed:true,text:'[00:18]<00:18>gary <00:20.81>karen'}};
});
const [line]=timedLines(caption.lines,caption.offset,30);
assert.equal(pictureCues(line,21)[1].at,20.81-5);
console.log('character matching, preview alignment and start selection passed');
