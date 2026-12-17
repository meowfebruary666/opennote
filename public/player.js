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
 if(track.appleId!==1442846038&&track.id!=='apple-1442846038')return text;
 return text.replace(/\b(ass|shit|fuck|nigg[ae]r?s?)\b/gi,'•••');
}
export function originalLyrics(key){
 try{return localStorage.getItem('opennote-original:'+key)==='yes'}catch{return false}
}

export function clipStart(track,length=track.duration){
 const start=Number(track.noteStart);
 return Number.isFinite(start)&&start>0&&start<length?start:0;
}
const clock=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');
export function setupPicker(audio,button,startAudio){
 const panel=document.createElement('div');
 panel.id='clipPicker';panel.hidden=true;
 panel.innerHTML='<label for="clipStart">start at <output></output></label><input id="clipStart" type="range" min="0" step="0.1"><div><button class="listen">listen</button><button class="cancel">cancel</button><button class="confirm">save note</button></div>';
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
