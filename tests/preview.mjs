import assert from 'node:assert/strict';
import {fetchCaption,timedLines} from '../public/captions.js';
import {lyrics} from '../public/tracks.js';
import {recording} from '../public/recordings.js';
import {radiohead,albums} from '../public/tracks.js';
for(const song of [radiohead,...albums]){
 assert.ok(recording(song));
 assert.equal(recording({...song,src:song.src+'x'}),null);
 assert.equal(recording({...song,spotifyId:'different'}),null);
}
const track={preview:true,title:'sample',artist:'artist',fullDuration:182,duration:30,
 id:'spotify-test',src:'https://p.scdn.co/mp3-preview/sample'};
const cap=await fetchCaption({...track,previewStart:30},async()=>({lyrics:{id:5,timed:true,
 text:'[00:02.00]intro\n[00:20.00]first part\n[00:26.00]\n[00:32.75]later part\n[00:36.00]♪\n[01:10.00]ending'}}));
assert.equal(cap.offset,30);
assert.deepEqual(timedLines(cap.lines,cap.offset,30),[{time:2.75,text:'later part',end:6}]);
const supplied=lyrics('[00:01.00]<00:01.00>hold <00:01.40>still<00:02.10>\n[00:09.00]next');
assert.equal(supplied[0].end,2.1);
assert.deepEqual(timedLines(supplied,3,30),[{text:'next',time:6}]);

console.log('spotify preview positioning and silence passed');
