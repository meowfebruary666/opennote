import {fontPreview} from './font-preview.js';
import {isCastSong} from './cast.js';
import {readTags,inspectCover,assignImage,matchFont,lettering,fontScenes} from './artwork.js';
import {lyrics} from './tracks.js';

const $=q=>document.querySelector(q);
const dialog=$('dialog');

export async function upgradeSongs(saved){
 let changed=false;
 for(const t of saved){
   if(!t.artVersion||(!t.lyricVersion&&!t.lines.length)){
     const tags=await readTags(t.file);
     if(tags.words&&!t.lines.length)t.lines=lyrics(tags.words,true);
     t.lyricVersion=1;
     if(!t.artVersion&&tags.cover)Object.assign(t,await inspectCover(tags.cover).catch(()=>({})));
     t.genre=tags.genre||'';t.artVersion=1;changed=true;
   }
   const font=matchFont(t,true);
   if(!t.fontVersion||font!==t.font){
     t.font=font;t.scene=fontScenes[font];t.fontVersion=1;changed=true;
   }
 }
 return changed;
}

export function editSong(existing,{modal,save,onlineArt,hosted=false}){
 const adding=!existing;
 modal(`<h2>${adding?'add music':'edit music'}</h2><p>audio files, images and lyrics stay on this device.</p>
 <form method="post">
 ${adding?'<label>audio file · up to 40 mb<input type="file" accept="audio/*" required id="file"></label>':''}
 <label>song title<input id="name" maxlength="60" required></label>
 <label>artist<input id="by" maxlength="50" placeholder="local music"></label>
 <label>album<input id="album" maxlength="100" placeholder="optional"></label>
 <label class="option" id="lookupOption"><span>find portrait art for this song<small>search apple music using the artist and album or song title. your file stays here.</small></span><input id="lookupArt" type="checkbox" class="switch"></label>
 <label>cover art <small>uses the embedded cover when available</small>
 <input id="artfile" type="file" accept="image/jpeg,image/webp,image/png"></label>
 <div id="framing" hidden>
 <button type="button" class="aim" aria-label="choose cover focal point. use arrow keys to adjust"><img alt="cover preview"><span></span></button>
 <small>tap a focal point to fill the screen around it.</small>
 </div>
 <label>song lettering<select id="typeface"><option value="">automatic</option>${lettering.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select></label>
 <label>tempo · bpm<input id="tempo" type="number" min="40" max="220" value="86" required></label>
 <label class="option"><span>find missing lyrics<small>search lrclib and genius when playing this import. only song details are sent.</small></span><input type="checkbox" class="switch" id="lookupLyrics"></label>
 <label>lyrics · optional<textarea id="words" maxlength="16000" placeholder="one line at a time, or paste timed lyrics like [00:04.25] your first line"></textarea></label><label>or import a timed lyric file<input type="file" accept=".lrc,.txt" id="lrc"></label>
 <p class="error" role="alert"></p><button class="pill">${adding?'add to music':'save changes'}</button>
 </form>`);
 const form=$('#content form'),btn=form.querySelector('.pill'),error=form.querySelector('.error');
 $('#lookupOption').hidden=onlineArt&&!existing?.lookupArt;
 const aim=$('.aim'),img=aim.querySelector('img'),dot=aim.querySelector('span');
 const audioFile=$('#file'),artfile=$('#artfile'),title=$('#name'),by=$('#by'),tempo=$('#tempo'),font=$('#typeface');
 let draft=existing?{...existing,fontVersion:0}:{},generation=0,artGeneration=0,waiting=0;
 const busy=delta=>{waiting+=delta;btn.disabled=waiting>0};
 function move(x,y){
  draft.focus=[x,y].map(n=>Math.max(0,Math.min(1,n)));
  dot.style.left=draft.focus[0]*100+'%';dot.style.top=draft.focus[1]*100+'%';
 }
 const recommended=()=>matchFont({...draft,artist:by.value,title:title.value,bpm:Number(tempo.value),fixedFont:false});
 const previewFont=!hosted&&fontPreview(font,()=>title.value,recommended);
 const lyricHint=$('#lookupLyrics').closest('label').querySelector('small');
 const defaultHint=lyricHint.textContent;
 function recommend(){
  font.options[0].textContent='automatic · '+lettering[recommended()];
  if(!hosted)lyricHint.textContent=(isCastSong({title:title.value,artist:by.value})?'enable this or add timed lyrics to switch character pictures. ':'')+defaultHint;
  if(previewFont)previewFont();
 }
 function display(){
  form.querySelector('#framing').hidden=!draft.cover;
  assignImage(img,draft.cover);
  move(...(draft.focus||[.5,.5]));recommend();
 }
 aim.onclick=e=>{
  const box=img.getBoundingClientRect();
  if(e.detail){draft.manualFocus=true;move((e.clientX-box.x)/box.width,(e.clientY-box.y)/box.height)}
 };
 aim.onkeydown=e=>{
  const step={ArrowLeft:[-.03,0],ArrowRight:[.03,0],ArrowUp:[0,-.03],ArrowDown:[0,.03]}[e.key];
  if(step){e.preventDefault();draft.manualFocus=true;move(draft.focus[0]+step[0],draft.focus[1]+step[1])}
 };
 dialog.addEventListener('close',()=>{generation++;artGeneration++;assignImage(img,null)},{once:true});
 title.oninput=by.oninput=tempo.oninput=recommend;
 if(existing){
  $('#lookupLyrics').checked=!!draft.lookupLyrics;
  $('#album').value=draft.album||'';$('#lookupArt').checked=!!draft.lookupArt;
  title.value=draft.title;by.value=draft.artist;tempo.value=draft.bpm;
  if(draft.fixedFont)font.value=draft.font;
  $('#words').value=draft.lines.map(line=>{
    if(line.time==null)return line.text;
    const min=String(Math.floor(line.time/60)).padStart(2,'0');
    const sec=(line.time%60).toFixed(3).padStart(6,'0');
    const text=line.words?line.words.map(w=>'<'+Math.floor(w.at/60)+':'+(w.at%60).toFixed(3)+'>'+w.value).join(' '):line.text;
    return '['+min+':'+sec+'] '+text;
  }).join('\n');
  display();
 }else audioFile.onchange=async()=>{
  const file=audioFile.files[0];if(!file)return;
  const count=++generation,ver=++artGeneration;
  draft={file};artfile.value='';error.textContent='';
  const filename=file.name.replace(/\.[^.]*$/,'').slice(0,60).toLowerCase();
  title.value=filename;by.value='';$('#album').value='';tempo.value=86;display();
  if(file.size>40*1024*1024){error.textContent='choose an audio file up to 40 mb.';return}
  busy(1);
  try{
   const tags=await readTags(file);
   if(count!==generation)return;
   if(tags.words&&!$('#words').value)$('#words').value=tags.words;
   if(tags.title&&title.value===filename)title.value=tags.title.toLowerCase();
   if(tags.artist&&!by.value)by.value=tags.artist.toLowerCase();
   if(tags.bpm>=40&&tags.bpm<=220)tempo.value=Math.round(tags.bpm);
   draft.genre=tags.genre||'';if(!$('#album').value)$('#album').value=tags.album?.toLowerCase()||'';
   if(tags.cover){
    const art=await inspectCover(tags.cover);
    if(ver===artGeneration)Object.assign(draft,art);
   }
   if(count===generation)display();
  }catch{if(ver===artGeneration)error.textContent='couldn’t read this cover. choose a jpeg, png or webp instead.'}
  finally{busy(-1)}
 };
 artfile.onchange=async()=>{
  const file=artfile.files[0];if(!file)return;
  const ver=++artGeneration;
  busy(1);error.textContent='';
  try{
    const art=await inspectCover(file);
    if(ver===artGeneration){Object.assign(draft,art,{customArt:true,manualFocus:false});display()}
  }catch(e){if(ver===artGeneration){artfile.value='';error.textContent=e.message}}
  finally{busy(-1)}
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  if(waiting)return;
  busy(1);error.textContent='';
  try{
   const track={...draft,lyricVersion:1,lookupLyrics:$('#lookupLyrics').checked,album:$('#album').value.trim().toLowerCase(),lookupArt:$('#lookupArt').checked,artVersion:1,title:title.value.trim().toLowerCase(),
     artist:by.value.trim().toLowerCase()||'local music',bpm:Number(tempo.value),fixedFont:font.value!==''};
   if(!track.title)throw Error('enter a song title.');
   if(adding)track.id=crypto.randomUUID();
   track.font=track.fixedFont?Number(font.value):matchFont(track,true);
   track.scene=fontScenes[track.font];track.fontVersion=1;
   const lrc=form.querySelector('#lrc').files[0];
   if(lrc?.size>64000)throw Error('choose a smaller lyric file.');
   track.lines=lyrics(lrc?await lrc.text():form.querySelector('#words').value);
   if(adding){
    const file=track.file;
    if(!file||file.size>40*1024*1024||!file.type.startsWith('audio/'))throw Error('choose an audio file up to 40 mb.');
    const src=URL.createObjectURL(file),preview=new Audio();
    try{
     track.duration=await new Promise((ok,no)=>{
      preview.onloadedmetadata=()=>ok(preview.duration);
      preview.onerror=()=>no(Error('your browser can’t play this file. try an mp3.'));
      preview.src=src;
     });
    }finally{URL.revokeObjectURL(src)}
    if(!Number.isFinite(track.duration))throw Error('unable to read the song length.');
   }
   await save(track,existing);
  }catch(e){error.textContent=e.message}
  finally{busy(-1)}
 };
}
