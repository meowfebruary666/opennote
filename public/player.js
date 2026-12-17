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
const clock=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');
export function setupPicker(audio,button,startAudio,listenSpotify){
 const panel=document.createElement('div');
 panel.id='clipPicker';panel.hidden=true;
 panel.innerHTML='<label for="clipStart"><span>start at</span> <output></output></label><input id="clipStart" type="range" min="0" step="0.1" required><div><button class="listen">listen</button><button class="cancel">cancel</button><button class="confirm">save note</button></div>';
 button.parentElement.append(panel);
 const slider=panel.querySelector('input'),label=panel.querySelector('output');
 const listen=panel.querySelector('.listen'),confirm=panel.querySelector('.confirm');
 let track,commit,before,wasPlaying,full,total;
 function seek(){
   const position=full?previewPosition(track,+slider.value):+slider.value;
   if(position==null){
     audio.pause();
     return listenSpotify(track,+slider.value);
   }
   audio.currentTime=position;
   startAudio();
 }
 function update(){
   const valid=slider.validity.valid;
   confirm.disabled=listen.disabled=!valid;
   label.textContent=valid?clock(+slider.value)+(total?' / '+clock(total):''):'enter seconds';
   listen.textContent=full&&previewPosition(track,+slider.value)==null?'spotify ↗':'listen';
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
 function open(song,save){
   track=song;commit=save;
   before=audio.currentTime;wasPlaying=!audio.paused;
   full=!!song.spotifyId;
   const manual=full&&!song.fullDuration;
   slider.type=manual?'number':'range';
   panel.querySelector('label span').textContent=manual?'start in seconds':'start at';
   if(full)audio.pause();
   visible(true);bounds();
   slider.value=full?(song.songStart??(recording(song)?recording(song)[1]+(clipStart(song)||before):0)):clipStart(song)||Math.min(before,+slider.max);
   slider.value=(+slider.value).toFixed(1);
   update();slider.focus({preventScroll:true});
 }
 slider.oninput=()=>{update();if(full)audio.pause();else audio.currentTime=+slider.value};
 slider.onchange=()=>{if(!full)seek()};
 listen.onclick=seek;
 panel.querySelector('.cancel').onclick=()=>{
   hide();audio.currentTime=before;
   if(wasPlaying)startAudio();else audio.pause();
   button.focus();
 };
 confirm.onclick=async()=>{
   confirm.disabled=true;
   try{await commit(+slider.value)}finally{confirm.disabled=false}
 };
 audio.addEventListener('loadedmetadata',()=>{if(track)bounds()});
 button.innerHTML=icon('wave');
 button.title='choose note start';
 button.setAttribute('aria-label',button.title);
 return {open,hide};
}
