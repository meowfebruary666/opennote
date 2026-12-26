import {icon} from './icons.js';
import {isCastSong} from './cast.js';

// Estimate a release only when the timing file omits it.
export function vocalEnd(line,next){
 if(!line)return;
 const release=line.end??line.words?.at(-1)?.end;
 if(Number.isFinite(release))return release;
 if(!line.text||!Number.isFinite(line.time))return;
 const count=Math.max(line.text.trim().split(/\s+/).length,
   (line.text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)||[]).length);
 const limit=line.time+Math.min(14,Math.max(4,1.5+count*.65));
 if(next-limit>1.2)return limit;
}

export function activeLine(lines,time,length){
 let index=-1;
 for(const line of lines){
   if((line.time??line.fraction*length)>time)break;
   index++;
 }
 const next=lines[index+1];
 const onset=next?(next.time??next.fraction*length):length;
 const end=vocalEnd(lines[index],onset);
 if(end!=null&&end<=time&&(!next||onset-end>1.2))return -1;
 return index;
}

export function lyricText(text,original,track){
 if(original||!text)return text;
 if(track.appleId!==1442846038&&track.id!=='apple-1442846038')return text;
 return text.replace(/\b(ass|shit|fuck|nigg[ae]r?s?)\b/gi,'•••');
}
export function originalLyrics(key){
 try{return localStorage.getItem('opennote-original:'+key)==='yes'}catch{return false}
}

export function clipStart(track,length=track.duration){
 // A saved choice, including an explicit zero, takes priority over the default.
 if((track.noteStart==null||track.selected===false)&&isCastSong(track)&&length>15){
   const offset=track.preview?track.previewStart:0;
   return offset>=0&&offset<=15?15-offset:15;
 }
 const start=Number(track.noteStart);
 return Number.isFinite(start)&&start>0&&start<length?start:0;
}
const clock=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');
export function setupPicker(audio,button,startAudio){
 const panel=document.createElement('div');
 panel.id='clipPicker';panel.hidden=true;
 panel.innerHTML='<label for="clipStart"><span>start at</span><output></output></label><input id="clipStart" type="range" min="0" step="0.1"><div><button class="listen">listen</button><button class="cancel">cancel</button><button class="confirm">save note</button></div>';
 button.parentElement.append(panel);
 const slider=panel.querySelector('input'),label=panel.querySelector('output');
 const listen=panel.querySelector('.listen'),confirm=panel.querySelector('.confirm');
 let track,commit,before,wasPlaying;
 function seek(){
   audio.currentTime=+slider.value;
   startAudio();
 }
 function update(){
   label.textContent=clock(+slider.value);
   slider.setAttribute('aria-valuetext',label.textContent);
 }
 function bounds(){
   const length=audio.readyState&&Number.isFinite(audio.duration)?audio.duration:track.duration;
   slider.max=Math.max(0,Math.floor((Math.min(length,track.duration)-.1)*10)/10);
   update();
 }
 function visible(show){
   panel.hidden=!show;
   panel.parentElement.classList.toggle('choosingStart',show);
 }
 function hide(){visible(false);track=commit=null}
 function open(song,save){
   track=song;commit=save;
   panel.querySelector('label span').textContent=song.preview&&isCastSong(song)?'preview start':'start at';
   before=audio.currentTime;wasPlaying=!audio.paused;
   visible(true);bounds();
   slider.value=clipStart(song)||Math.min(before,+slider.max);
   update();slider.focus({preventScroll:true});
 }
 slider.oninput=()=>{update();audio.currentTime=+slider.value};
 slider.onchange=seek;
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
