import {icon} from './icons.js';

function matchesBio(text){
 return text?.trim().toLowerCase().replace(/[’‘]/g,"'")==="there's nothing";
}

class BioVideo extends HTMLElement{
 async connectedCallback(){
   this.innerHTML='<video loop muted autoplay playsinline preload="auto" aria-label="profile video"></video>'+
     '<button type="button" class="clipPlay"></button><button type="button" class="clipSound"></button>';
   const video=this.querySelector('video'),play=this.querySelector('.clipPlay'),sound=this.querySelector('.clipSound');
   video.muted=true;
   function controls(){
     play.setAttribute('aria-label',video.paused?'play video':'pause video');
     play.innerHTML=icon(video.paused?'play':'pause');
     sound.setAttribute('aria-label',video.muted?'unmute video':'mute video');
     sound.innerHTML=icon(video.muted?'mute':'sound');
   }
   function start(){video.play().catch(controls)}
   video.onplay=video.onpause=video.onvolumechange=controls;
   play.onclick=()=>video.paused?start():video.pause();
   sound.onclick=()=>{video.muted=!video.muted;if(!video.muted)start()};
   controls();
   // Android's bundled asset stream doesn't support byte range requests.
   // A blob gives the player a seekable copy for looping.
   if(location.hostname==='appassets.androidplatform.net'){
     try{
       const res=await fetch('nothing.mp4');
       if(!res.ok)throw Error();
       const blob=await res.blob();
       if(!this.isConnected||video.parentNode!==this)return;
       this.mediaURL=URL.createObjectURL(blob);
     }catch{/* Fall back to the asset URL. */}
   }
   if(!this.isConnected||video.parentNode!==this)return;
   video.src=this.mediaURL||'nothing.mp4';
   start();
 }
 disconnectedCallback(){
   const video=this.querySelector('video');
   video.pause();
   video.removeAttribute('src');
   video.load();
   if(this.mediaURL)URL.revokeObjectURL(this.mediaURL);
   this.mediaURL=null;
 }
}
customElements.define('bio-video',BioVideo);

export function bioVideo(after,bio){
 const clip=after.nextElementSibling;
 if(matchesBio(bio)){
   if(clip?.localName!=='bio-video')after.after(document.createElement('bio-video'));
 }else if(clip?.localName==='bio-video')clip.remove();
}
