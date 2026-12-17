import {recording} from './recordings.js';
import {icon} from './icons.js';

export function activeLine(lines,time,length){
 let index=-1;
 for(const line of lines){
   if((line.time??line.fraction*length)>time)break;
   index++;
 }
 const end=lines[index]?.end;
 if(end!=null&&end<=time){
   const next=lines[index+1];
   if(!next||(next.time??next.fraction*length)-end>1.2)return -1;
 }
 return index;
}

// Only the displayed text changes. Keep the provider's timestamps intact.
export function lyricText(text,original,track){
 if(original||!text)return text;
 if(track.spotifyId!=='6MXXY2eiWkpDCezVCc0cMH')return text;
 return text.replace(/\b(ass|shit|fuck|nigg[ae]r?s?)\b/gi,'•••');
}
export function originalLyrics(key){
 try{return localStorage.getItem('opennote-original:'+key)==='yes'}catch{return false}
}

// Older notes use seconds within the preview. New notes use the recording clock.
export function previewPosition(track,start){
 const offset=recording(track)?.[1];
 if(offset==null||start<offset||start-offset>=track.duration)return null;
 return start-offset;
}
export function needsSpotify(track){
 return track?.spotifyId&&(track.songStart!=null?previewPosition(track,track.songStart)==null:!track.src);
}
export function clipStart(track,length=track.duration){
 const start=track.songStart!=null?previewPosition(track,track.songStart):Number(track.noteStart);
 return Number.isFinite(start)&&start>0&&start<length?start:0;
}
// Score recurring phrases in the full transcript, then choose a cue
// within the playable audio. A repeated pair is stronger than one word.
export function highlight(track,caption){
 const preview=!!(track.spotifyId&&track.src);
 const length=preview?track.duration:track.fullDuration||track.duration;
 const offset=preview?caption?.offset:0;
 const fallback={position:0,preview,matched:false};
 if(offset==null||!caption?.lines?.length||(!caption.timed&&!caption.partial))return fallback;
 const clean=text=>text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const title=clean(track.title.split(/[([]/)[0]);
 const phrases=caption.lines.map(line=>clean(line.text));
 const counts=new Map();
 const pairs=new Set(),repeated=new Set();
 const pair=i=>phrases[i]+'|'+phrases[i+1];
 for(const [i,text] of phrases.entries()){
   counts.set(text,(counts.get(text)||0)+1);
   if(!text||!phrases[i+1]||text===phrases[i+1])continue;
   if(pairs.has(pair(i)))repeated.add(pair(i));
   pairs.add(pair(i));
 }
 let best=fallback,highest=0;
 for(const [i,line] of caption.lines.entries()){
   const t=line.time-offset,text=phrases[i];
   if(!text||!Number.isFinite(t)||t<0||t>length-Math.min(12,length/2))continue;
   const named=title.length>=3&&(' '+text+' ').includes(' '+title+' ');
   const repeats=counts.get(text)-1;
   const chorus=repeated.has(pair(i));
   if(!named&&!chorus&&(!repeats||text.length<6))continue;
   const score=Number(named)*5+Number(chorus)*6+Math.min(repeats,3)*2+
     Number(chorus&&!repeated.has(pair(i-1)))*3;
   if(score>highest){
     highest=score;
     best={position:Math.max(0,Math.round((t-.25)*10)/10),preview,matched:true};
   }
 }
 return best;
}
const clock=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');
export function setupPicker(audio,button,startAudio,listenSpotify){
 const panel=document.createElement('div');
 panel.id='clipPicker';panel.hidden=true;
 panel.innerHTML='<div class="startLabel"><button type="button" class="highlight">highlight</button> <output></output></div><input aria-label="start time" id="clipStart" type="range" min="0" step="0.1" required><div><button class="listen">listen</button><button class="cancel">cancel</button><button class="confirm">save note</button></div>';
 button.parentElement.append(panel);
 const slider=panel.querySelector('input'),label=panel.querySelector('output');
 const listen=panel.querySelector('.listen'),confirm=panel.querySelector('.confirm');
 const reset=panel.querySelector('.highlight');
 let track,commit,before,wasPlaying,full,total,suggestion,automatic,locked;
 const inPreview=()=>automatic&&suggestion.preview;
 function suggest(song,caption){
   if(track!==song||locked)return;
   suggestion=highlight(song,caption);
   if(automatic)applyHighlight();
 }
 function applyHighlight(){
   automatic=true;
   const offset=recording(track)?.[1];
   // A preview with no verified offset has its own clock.
   slider.value=(inPreview()?(offset==null?0:offset+suggestion.position):suggestion.position).toFixed(1);
   update();
 }
 reset.onclick=()=>{audio.pause();locked=true;applyHighlight()};
 function seek(){
   locked=true;
   const position=inPreview()?suggestion.position:full?previewPosition(track,+slider.value):+slider.value;
   if(position==null){
     audio.pause();
     return listenSpotify(track,+slider.value);
   }
   audio.currentTime=position;
   startAudio();
 }
 function update(){
   const valid=slider.validity.valid;
   reset.setAttribute('aria-pressed',String(automatic));
   reset.textContent=automatic?(suggestion.matched?'highlight':inPreview()?'preview':'start'):'use highlight';
   slider.placeholder='seconds';
   confirm.disabled=listen.disabled=!valid;
   label.textContent=valid?clock(+slider.value)+(total?' / '+clock(total):''):'enter seconds';
   if(inPreview()&&!recording(track))label.textContent='clip '+clock(suggestion.position);
   if(!total&&!inPreview()&&valid)label.textContent+=' · seconds';
   listen.textContent=!inPreview()&&full&&previewPosition(track,+slider.value)==null?'spotify ↗':'listen';
   slider.setAttribute('aria-valuetext',label.textContent);
 }
 function bounds(){
   const length=audio.readyState&&Number.isFinite(audio.duration)?audio.duration:track.duration;
   total=full?track.fullDuration||0:Math.min(length,track.duration);
   slider.max=Math.max(0,(Math.ceil((total||86400)*10)-1)/10);
   update();
 }
 function visible(show){
   panel.hidden=!show;
   panel.parentElement.classList.toggle('choosingStart',show);
 }
 function hide(){visible(false);track=commit=null}
 function open(song,save,caption){
   track=song;commit=save;
   before=audio.currentTime;wasPlaying=!audio.paused;
   full=!!song.spotifyId;
   const manual=full&&!song.fullDuration;
   slider.type=manual?'number':'range';
   locked=false;
   automatic=false;
   suggestion=highlight(song,caption);
   if(full)audio.pause();
   visible(true);bounds();
   slider.value=full?(song.songStart??(recording(song)?recording(song)[1]+(clipStart(song)||before):0)):clipStart(song)||Math.min(before,+slider.max);
   slider.value=(+slider.value).toFixed(1);
   if(song.songStart==null&&!song.selected&&(song.noteStart==null||!full)&&(!song.file||suggestion.matched))applyHighlight();
   else if(full&&song.songStart==null&&song.src){
     suggestion={preview:true,position:clipStart(song),matched:false};
     locked=true;applyHighlight();
   }else update();
   slider.focus({preventScroll:true});
 }
 slider.oninput=()=>{automatic=false;locked=true;update();if(full)audio.pause();else audio.currentTime=+slider.value};
 slider.onchange=()=>{if(!full)seek()};
 listen.onclick=seek;
 panel.querySelector('.cancel').onclick=()=>{
   hide();audio.currentTime=before;
   if(wasPlaying)startAudio();else audio.pause();
   button.focus();
 };
 confirm.onclick=async()=>{
   confirm.disabled=true;
   locked=true;
   try{await commit(inPreview()?suggestion.position:+slider.value,inPreview())}finally{confirm.disabled=false}
 };
 audio.addEventListener('loadedmetadata',()=>{if(track)bounds()});
 button.innerHTML=icon('wave');
 button.title='choose note start';
 button.setAttribute('aria-label',button.title);
 return {open,hide,suggest};
}
