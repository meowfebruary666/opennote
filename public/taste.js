import {icon} from './icons.js';

export function genres(value){
 const names=[...new Set(value.toLowerCase().split(/[,;，]/).map(g=>g.trim().replace(/\s+/g,' ')).filter(Boolean))];
 if(!names.length||names.length>8||names.join(', ').length>120||
    names.some(g=>g.length>32||!/[\p{L}\p{N}]/u.test(g)||!/^[\p{L}\p{M}\p{N} &+.'’()/-]+$/u.test(g))){
   throw Error('enter 1–8 genres, separated by commas. use up to 32 characters each.');
 }
 return names.join(', ');
}
export function genreField(form,value=''){
 const label=document.createElement('label');
 label.innerHTML='what genres are you into?<input name="genres" placeholder="indie rock, r&b, dream pop" required maxlength="120" autocapitalize="off"><small>separate genres with commas</small>';
 label.querySelector('input').value=value;
 form.insertBefore(label,form.querySelector('.consent')||form.firstChild);
}

const key=p=>'opennote-taste:'+p.library;
function historyFor(p){
 try{
   const values=JSON.parse(localStorage.getItem(key(p)));
   if(Array.isArray(values))return values.filter(v=>typeof v==='string'&&v.length<=32).slice(0,40);
 }catch{}
 return [];
}
export function observe(audio,track,profile){
 if(!profile.library||!track.genre)return;
 let genre;
 try{genre=genres(track.genre).split(', ')[0]}catch{return}
 // Count a play once, after eight seconds of playback. Seeking doesn't count.
 let played=0,last=0;
 function progress(){
   const now=audio.currentTime,delta=now-last;
   last=now;
   if(delta>0&&delta<1.5&&!audio.seeking)played+=delta;
   if(played<8)return;
   cleanup();
   try{localStorage.setItem(key(profile),JSON.stringify([genre,...historyFor(profile)].slice(0,40)))}catch{}
 }
 function cleanup(){audio.removeEventListener('timeupdate',progress)}
 audio.addEventListener('timeupdate',progress);
 return cleanup;
}
export function clearStyle(p){
 try{localStorage.removeItem(key(p))}catch{}
}
export function styleFor(p,history=historyFor(p)){
 const scores=new Map();
 if(p.genres)p.genres.split(', ').forEach((name,i)=>scores.set(name,3-i*.2));
 history.forEach((g,i)=>scores.set(g,(scores.get(g)||0)+.94**i));
 return [...scores].sort((a,b)=>b[1]-a[1]).map(([g])=>g);
}
export function suggestions(p,tracks,search){
 let group=document.querySelector('#genres');
 if(!group){
   group=document.createElement('div');group.id='genres';
   document.querySelector('#results').before(group);
 }
 group.replaceChildren();
 if(!p.library||document.querySelector('#query').value.trim())return tracks;
 const style=styleFor(p);
 if(!style.length)return tracks;
 const label=document.createElement('small');label.textContent='for you';group.append(label);
 for(const genre of style.slice(0,3)){
   const button=document.createElement('button');button.textContent=genre;
   button.onclick=()=>search(genre);group.append(button);
 }
 const score=t=>style.reduce((sum,g,i)=>{
   const tag=typeof t.genre==='string'?t.genre.toLowerCase():'';
   if(!tag)return sum;
   return sum+(tag===g?2:tag.includes(g)||g.includes(tag)?1:0)/(i+1);
 },0);
 return [...tracks].sort((a,b)=>score(b)-score(a));
}
export function styleEditor(section,p,modal,save){
 const row=document.createElement('button');
 row.className='option taste';
 row.innerHTML='<span>your music style<small></small></span><span class="text">edit</span>';
 row.querySelector('small').textContent=styleFor(p).slice(0,3).join(' · ')||'add your genres';
 row.onclick=()=>{
   modal('<h2>your music style</h2><form><p>your genres and recent plays shape the order of songs and genre shortcuts in note. only the last 40 genre tags stay on this device.</p><label class="consent"><input type="checkbox" name="reset">forget recent plays</label><p class="error" role="alert"></p><button class="pill">save genres</button></form>');
   const form=document.querySelector('#content form');
   genreField(form,p.genres);
   form.onsubmit=async e=>{
     e.preventDefault();
     try{await save(genres(form.elements.genres.value),form.elements.namedItem("reset").checked)}
     catch(err){form.querySelector('.error').textContent=err.message}
   };
 };
 section.append(row);
}

export function welcome(signup,login,online){
 if(document.querySelector('#welcome'))return;
 const view=document.createElement('section');
 view.id='welcome';
 view.innerHTML='<div class="intro"><div class="vinyl" aria-hidden="true"><span>'+icon('music')+'</span></div><h1>opennote</h1><p>share a song with friends.</p><button class="pill">sign up</button><button class="pill secondary">log in</button><button class="guest">continue as guest</button></div>';
 view.querySelector('.pill').onclick=signup;
 view.querySelector('.secondary').onclick=login;
 view.querySelector('.guest').onclick=enter;
 if(online){
   const link=online();link.className='cloudLink';
   view.querySelector('.secondary').after(link);
 }
 document.body.prepend(view);
 view.tabIndex=-1;view.focus({preventScroll:true});
}
export function enter(){
 document.querySelector('#welcome')?.remove();
 try{localStorage.setItem('opennote-welcomed','1')}catch{}
}
export function firstVisit(){
 try{return !localStorage.getItem('opennote-welcomed')}catch{return true}
}
