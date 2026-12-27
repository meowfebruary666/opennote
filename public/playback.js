import {fontPreview} from './font-preview.js';
import {crabBurst,crabCue} from './crabs.js';
import {castPhotos,isCastSong} from './cast.js';
import {activeLine,lyricText,originalLyrics,clipStart,setupPicker} from './player.js';
import {syncWords} from './sync.js';
import {observe} from './taste.js';
import {songInfo} from './lookup.js';
import {recognize,hasTranscript} from './listen.js';
import {audioCaption,alignPreview,fetchCaption,timedLines,lineAt,adjustTiming,importedCaption} from './captions.js';
import {preferredFont,setFont,showArt,matchFont,songFont,lettering,fontScenes,variation} from './artwork.js';
import {radiohead} from './tracks.js';

const $=q=>document.querySelector(q), all=q=>document.querySelectorAll(q);
const dialog=$('dialog'),audio=$('audio'),player=$('#player');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');

export function setupPlayback({
 request,choose,localKey,modal,toast,profile,queue,previews,onlineArt,
 artist=()=>null,addMusicActions,hosted=false
}){
  let current=null,returnFocus,stopScene,animFrame,lastLine;
  function clock(){
   const now=new Date();
   $('#dateline time').textContent=now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
   $('#dateline span').textContent=now.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).replace(',','').toLowerCase();
   $('time').textContent=$('#dateline time').textContent;
  }
  clock();setInterval(clock,10000);

  const norm=value=>(value||'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const albumName=value=>norm(value?.replace(/\s*[(\[].*$/,''));
  const frames=new Map();
  const editions=new WeakMap();
  function matchingEdition(t){
   return previews.find(a=>(a.albumId&&t.albumId===a.albumId)||(norm(t.artist)===norm(a.artist)&&
     (albumName(t.album)===a.album||(!t.album&&norm(t.title)===norm(a.title))||
     (a===radiohead&&/^exit music\b/i.test(t.title)))));
  }
  function playerArt(track){
   if(track.customArt)return track;
   const edition=matchingEdition(track)||((!track.file||track.lookupArt||onlineArt())&&editions.get(track));
   if(!edition)return track;
   const bundled=typeof edition.cover==='string'&&edition.cover.startsWith('covers/');
   const cover=bundled&&!track.file?edition.cover:track.cover||edition.cover;
   return {...track,cover,backupCover:cover===track.cover?edition.cover:track.cover,portrait:edition.portrait,
     layout:edition.layout,focus:track.manualFocus?track.focus:edition.focus||track.focus};
  }
  async function resolveArt(track){
   if(photos||track.customArt||track.portrait||matchingEdition(track)||editions.has(track))return;
   let match=track;
   if(track.file){
    if(!(track.lookupArt||onlineArt())||track.artist==='local music')return;
    const term=track.artist+' '+(track.album||track.title);
    const hits=await request('catalog',{term});
    match=hits.find(a=>norm(a.artist)===norm(track.artist)&&
     (track.album?albumName(track.album)===albumName(a.album):norm(track.title)===norm(a.title)));
   }
   if(!match?.albumId)return;
   if(!frames.has(match.albumId)){
    const pending=request('portrait',{albumId:match.albumId}).catch(e=>{frames.delete(match.albumId);throw e});
    frames.set(match.albumId,pending);
   }
   const {portrait}=await frames.get(match.albumId);
   editions.set(track,{cover:match.cover,portrait});
   if(current===track&&(!track.cover||(portrait&&player.clientHeight>player.clientWidth))){
    drawPlayer();deviceInfo(track);
   }
  }
  let photos;
  function drawPlayer(){
   stopScene?.();
   const track=current;
   if(!hosted&&isCastSong(track)){
     photos=castPhotos(player);
     stopScene=()=>{photos.close();photos=null};
     tick();
     return;
   }
   const auto=track.preview&&songFont(track)===undefined;
   stopScene=showArt($('#world'),playerArt(track),audio,reduced.matches,auto?palette=>{
     if(current===track)applyLettering(matchFont({...track,palette},true));
   }:null);
  }
  let mediaUrl;
  let showLyrics=true,displayLines=[],caption=null,lyricState='',playId=0;
  let listening;
  function stopListening(){
   listening?.abort();
   listening=null;
  }
  function displayCaption(){
   displayLines=caption?.fragments&&caption.offset==null?caption.fragments:
     caption?timedLines(caption.lines,caption.offset,current.duration):current.lines;
   lastLine=-2;textMode();tick();
  }
  function updateSheet(){
   if(dialog.open&&dialog.dataset.sheet==='lyrics')lyricSheet();
  }
  async function matchAudio(track,version){
   if(!caption||listening||caption.wordsChecked||(!track.preview&&caption.offset==null))return;
   const target=caption;
   target.checked=true;
   const controller=listening=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),60000);
   textMode();
   try{
     if(target.offset==null){
       const tokens=await recognize(track,controller.signal);
       if(current!==track||version!==playId||target!==caption||controller.signal.aborted)return;
       if(alignPreview(track,target,tokens))displayCaption();
     }
     if(target.offset!=null){
       await syncWords(track,target,request,controller.signal);
       target.wordsChecked=true;
     }
   }catch{
     // Manual timing remains available.
   }finally{
     clearTimeout(timeout);
     if(listening===controller){
       stopListening();
       if(current===track&&version===playId&&target===caption){
         displayCaption();
         if(dialog.open&&dialog.dataset.sheet==='lyrics'){
           if(caption.offset!=null||!caption.lines.length)updateSheet();
           else $('#syncHint').textContent=timingHint();
         }
       }
     }
   }
  }
  async function loadLyrics(track,version){
   lyricState='finding lyrics…';
   textMode();
   try{
    const result=await fetchCaption(track,request);
    if(current!==track||version!==playId)return;
    caption=result;
    lyricState=caption?'':'lyrics unavailable for this recording.';
   }catch{
    if(current!==track||version!==playId)return;
    lyricState='couldn’t load lyrics. try again.';
   }
   if(track.preview&&!caption)caption=audioCaption();
   if(caption){
     displayCaption();
     if(!audio.paused||hasTranscript(track))matchAudio(track,version);
   }
   updateSheet();
  }
  let ownsFullscreen=false;
  document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)ownsFullscreen=false});
  function fullscreen(){
   const root=document.documentElement;
   if(!document.fullscreenElement&&document.fullscreenEnabled&&navigator.userActivation?.isActive){
     root.requestFullscreen({navigationUI:'hide'}).then(()=>{ownsFullscreen=true}).catch(()=>{});
   }
  }
  function applyLettering(font){
   const box=$('#lyrics');
   box.dataset.auto=font;
   font=preferredFont(current)??font;
   box.dataset.font=font;
   box.dataset.scene=fontScenes[font];
   const {weight,spacing,words,leading}=variation(current);
   box.style.setProperty('--wordShift',words+'em');
   box.style.setProperty('--leadingShift',leading);
   box.style.setProperty('--weightShift',weight);
   box.style.setProperty('--trackingShift',spacing+'em');
  }
  function textMode(){
   const words=showLyrics && displayLines.length>0;
   const title=!displayLines.length;
   $('#lyrics').hidden=!(words||title);
   $('#lyrics').setAttribute('aria-label',title?'song title':'lyrics');
   $('#lettering').classList.toggle('titleOnly',title);
   $('#lettering').classList.toggle('clockOnly',!words&&!title);
   $('#dateline').hidden=words;
   player.classList.toggle('artMode',!words);
   const hint=$('#syncStatus');
   hint.hidden=!caption?!lyricState:caption.offset!=null&&caption.source!=='audio';
   hint.textContent=!caption?lyricState:listening?'matching lyrics…':
     caption?.source==='audio'&&caption.lines.length?'auto-transcribed':
     caption?.fragments&&caption.offset==null?'partial lyrics':
     audio.paused&&!audio.currentTime&&!caption?.checked?'play to match lyrics':
     caption?.source==='audio'?'no clear vocals':'tap to sync lyrics';
   $('#wordsButton').classList.toggle('unsynced',!!caption?.approximate);
   $('#wordsButton').setAttribute('aria-label',caption?.approximate?'match lyrics to this preview':'lyrics and timing');
  }
  function deviceInfo(track){
   if(!('mediaSession' in navigator))return;
   const {cover}=playerArt(track);
   const art=typeof cover==='string'?new URL(cover,document.baseURI).href:$('#world').src;
   try{
    navigator.mediaSession.metadata=new MediaMetadata({
     title:track.title,artist:track.artist,album:track.album||track.title,
     artwork:cover&&art?[{src:art}]:[]
    });
   }catch{}
  }
  const picker=setupPicker(audio,$('#use'),startAudio);
  let stopTracking;
  function play(track,autoplay=true){
   picker.hide();
   stopListening();
   const entering=player.hidden;
   if(entering){
     artist()?.suspend();
     returnFocus=document.activeElement;
     for(const el of all('header,main,footer'))el.inert=true;
   }
   if(dialog.open&&dialog.dataset.sheet==='lyrics')dialog.close();
   current=track;player.hidden=false;lastLine=-2;
   playId++;caption=importedCaption(track);
   displayLines=caption?timedLines(caption.lines,caption.offset,track.duration):track.lines;
   lyricState='';showLyrics=true;
   if(entering&&autoplay)fullscreen();
   if(mediaUrl)URL.revokeObjectURL(mediaUrl);
   mediaUrl=track.file?URL.createObjectURL(track.file):null;
   stopTracking?.();
   audio.src=mediaUrl||track.src;
   if(clipStart(track))audio.currentTime=clipStart(track);
   stopTracking=observe(audio,track,profile());
   clock();textMode();
   $('#track').textContent=track.title;$('#artist').textContent=track.artist+(track.preview?' · apple music preview':'');
   applyLettering(matchFont(track,!track.preview||!track.cover));
   $('#lyrics').style.setProperty('--speed',60/track.bpm+'s');
   $('#use').onclick=()=>picker.open(track,start=>choose(track,start));
   $('#close').focus({preventScroll:true});
   drawPlayer();deviceInfo(track);playback();
   if(autoplay)startAudio();
   resolveArt(track).catch(()=>{});
   if(!track.lines.length&&(track.preview||track.lookupLyrics))loadLyrics(track,playId);
   else if(track.file&&!track.lines.length&&photos){
     lyricState='find lyrics to sync pictures';
     textMode();
   }
  }
  function startAudio(){
   if(audio.ended&&photos)audio.currentTime=clipStart(current,audio.duration);
   audio.play().catch(e=>{if(e.name!=='AbortError')toast('can’t play this audio. try another song.')});
  }
  function closePlayer(){
   crabs?.clear();
   picker.hide();
   stopTracking?.();
   stopListening();
   if(ownsFullscreen&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});
   if(dialog.open&&dialog.dataset.sheet==='lyrics')dialog.close();
   if('mediaSession' in navigator)navigator.mediaSession.metadata=null;
   const url=new URL(location.href);
   if(url.hash==='#exit-music')url.hash='';
   if(previews.some(t=>(t.slug||t.id)===url.searchParams.get('preview')))url.searchParams.delete('preview');
   if(url.href!==location.href)history.replaceState(null,'',url);
   stopScene?.();stopScene=null;cancelAnimationFrame(animFrame);audio.pause();audio.removeAttribute('src');audio.load();
   if(mediaUrl)URL.revokeObjectURL(mediaUrl);
   mediaUrl=null;player.hidden=true;current=null;
   for(const el of all('header,main,footer'))el.inert=false;
   returnFocus?.focus({preventScroll:true});
   artist()?.restore();
  }
  const crabs=hosted?null:crabBurst(player);
  let cues=[],burst=null;
  function syncLyrics(t){
   if(!displayLines.length){
     if(reduced.matches)return;
     const phase=t*current.bpm*Math.PI/120;
     for(const [i,{word}] of cues.entries()){
       const wave=Math.sin(phase-i*.84);
       word.style.setProperty('--lift',wave.toFixed(3));
     }
     return;
   }
   for(const {word,at,until} of cues){
     const f=reduced.matches?Number(t>=at):Math.min(1,Math.max(0,(t-at)/(until-at)));
     const fill=Math.round(f*100);
     if(word._fill===fill)continue;
     word._fill=fill;
     word.style.setProperty('--lit',fill+'%');
     word.style.setProperty('--lift',Math.sin(f*Math.PI).toFixed(3));
   }
  }
  function timingHint(){
   if(!caption)return lyricState;
   if(caption.instrumental)return 'instrumental';
   if(caption.source==='audio'){
     if(listening)return 'listening for words in this preview…';
     if(caption.lines.length)return 'transcribed on this device. some words may be missing or incorrect.';
     return caption.checked?'couldn’t identify the words clearly. try finding lyrics again.':'play to transcribe this preview on your device.';
   }
   if(caption.offset==null){
     const state=listening?'checking this preview… ':audio.paused&&!audio.currentTime&&!caption?.checked?'play to check this preview. ':'no clear match. ';
     return state+'tap the line you hear.'+(caption.partial?' this song has no timestamps. tap each line as it starts.':'');
   }
   if(caption.estimated)return 'word timing estimated from the audio. tap the line you hear to adjust.';
   if(caption.partial)return 'only matched lines are timed. tap a line as it starts to add or correct it.';
   if(caption.approximate)return 'approximate timing · tap the line you hear to adjust.';
   return 'tap the line you hear to match the timing.';
  }
  function lyricSheet(){
   const track=current;
   if(!track)return;
   const rows=caption?.lines||track.lines;
   dialog.dataset.sheet='lyrics';
   modal('<h2>lyrics</h2><p id="syncHint"></p><div id="lyricActions"></div><div id="lyricRows"></div>');
   $('#syncHint').textContent=timingHint();
   if(caption?.offset!=null&&!caption.instrumental){
     const controls=document.createElement('div');
     controls.className='timing';
     const output=document.createElement('output');
     const baseline=caption.initial??caption.offset;
     function status(){
       const delta=Math.round((caption.offset-baseline)*100)/100;
       output.textContent=delta===0?(caption.initial==null?'matched':'original'):(delta>0?'+':'')+delta.toFixed(2)+'s';
       output.title='lyrics advance';
     }
     for(const [label,step] of [['earlier',.25],['later',-.25],['reset',null]]){
       const button=document.createElement('button');
       button.textContent=label;
       button.onclick=()=>{
         stopListening();
         if(!adjustTiming(track,caption,step)){toast('choose a line within this clip.');return}
         showLyrics=true;displayCaption();
         if(caption.offset==null){caption.wordsChecked=false;lyricSheet();return}
         status();
       };
       controls.append(button);
     }
     status();controls.append(output);$('#syncHint').after(controls);
   }

   const fontLabel=document.createElement('label');
   fontLabel.textContent='song font';
   const select=document.createElement('select');
   select.id='songFont';
   const automatic=Number($('#lyrics').dataset.auto);
   select.add(new Option('automatic · '+lettering[automatic],''));
   lettering.forEach((family,i)=>select.add(new Option(family,String(i))));
   select.value=String(preferredFont(track)??'');
   select.onchange=()=>{
     setFont(track,select.value===''?null:Number(select.value));
     applyLettering(Number($('#lyrics').dataset.auto));
   };
   fontLabel.append(select);
   $('#lyricActions').after(fontLabel);
   if(!hosted)fontPreview(select,()=>track.title,()=>Number($('#lyrics').dataset.auto));
   function action(label,fn){
    const button=document.createElement('button');button.textContent=label;
    button.onclick=fn;$('#lyricActions').append(button);
   }
   if(track.preview&&caption){
     action('replay clip',()=>{audio.currentTime=photos?clipStart(track):0;startAudio();dialog.close()});
     if(caption.offset==null&&!listening)action('match audio',()=>{matchAudio(track,playId);lyricSheet()});
   }
   if(rows.length){
     const key=localKey(),original=originalLyrics(key);
     action(original?'original lyrics · on':'original lyrics · off',()=>{
       try{localStorage.setItem('opennote-original:'+key,original?'no':'yes')}
       catch{toast('couldn’t save your preference.');return}
       lastLine=-2;tick();lyricSheet();
       $('#syncHint').textContent=original?'use the preview’s default lyrics.':'show the source text. words missing from the source or audio stay unchanged.';
     });
   }
   if(displayLines.length)action(showLyrics?'hide lyrics':'show lyrics',()=>{
    showLyrics=!showLyrics;textMode();tick();dialog.close();
   });
   if(!rows.length&&!caption?.instrumental&&!listening&&lyricState!=='finding lyrics…'){
    if(track.file)$('#syncHint').textContent=(lyricState?lyricState+' · ':'')+'search lrclib and genius by artist and title. your file stays here.';
    action('find lyrics',()=>{loadLyrics(track,playId);lyricSheet()});
   }
   function link(label,url){
     if(addMusicActions)return;
     const el=document.createElement('a');el.target='_blank';el.rel='noopener noreferrer';
     el.href=url;el.textContent=label;$('#lyricActions').append(el);
   }
   if(addMusicActions&&track.preview){
     addMusicActions(track,action);
   }else if(track.preview)link('apple music ↗',track.store);
   if(caption?.url)link(caption.source+' ↗',caption.url);
   if(!rows.length&&!caption?.instrumental&&!listening&&lyricState!=='finding lyrics…'){
     const {artist,title}=songInfo(track);
     link('search genius ↗','https://genius.com/search?q='+encodeURIComponent(artist+' '+title));
   }
   if(rows.length>8){
     const search=document.createElement('input');
     search.type='search';search.placeholder='find words in this song';
     search.setAttribute('aria-label',search.placeholder);
     search.oninput=()=>{
       for(const row of $('#lyricRows').children)row.hidden=!norm(row.textContent).includes(norm(search.value));
     };
     $('#lyricRows').before(search);
   }
   for(const [index,line] of rows.entries()){
    const entry=document.createElement('button');
    entry.textContent=lyricText(line.text,originalLyrics(localKey()),track);
    entry.onclick=()=>{
      if(caption){
        stopListening();
        lineAt(track,caption,index,audio.ended?0:audio.currentTime);
        showLyrics=true;displayCaption();
        if(caption.partial&&!audio.paused){
          entry.classList.add('matched');
          $('#syncHint').textContent=timingHint();
          return;
        }
      }
      else if(!track.preview){audio.currentTime=line.time??line.fraction*track.duration;showLyrics=true;textMode()}
      dialog.close();
    };

    $('#lyricRows').append(entry);
   }
  }
  $('#syncStatus').onclick=$('#wordsButton').onclick=lyricSheet;
  dialog.addEventListener('close',()=>delete dialog.dataset.sheet);
  function tick(){
   cancelAnimationFrame(animFrame);
   if(!current)return;
   const t=audio.currentTime,len=current.preview?current.duration:audio.duration||current.duration;
   const lines=displayLines;
   const n=activeLine(lines,t,len);
   photos?.show(lines,len,t);
   if(lastLine!==n){
     $("#lyrics").scrollTop=0;
     lastLine=n;
     const box=$('#lyrics h2');box.replaceChildren();
     const original=originalLyrics(localKey());
     const gap=n<0&&(caption?.instrumental||lines.length>0&&!caption?.fragments&&!caption?.partial&&caption?.source!=='audio');
     const phrase=lyricText(lines[n]?.text,original,current)||(gap?'instrumental':current.title);
     box.classList.toggle("longTitle",!lines.length&&phrase.length>38);
     box.classList.toggle('dense',phrase.length>44);
     burst=crabs&&crabCue(current,lines[n],lines[n+1]?.time);
     const stamps=lines[n]?.words;
     const words=stamps?stamps.map(w=>lyricText(w.value,original,current)):phrase.split(/\s+/);
     const until=lines[n]?.end??lines[n+1]?.time??len;
     cues=[];
     box.classList.toggle('still',!stamps);
     const space=words.join('')!==phrase;
     words.forEach((value,i)=>{
       const word=document.createElement('span');word.textContent=value;
       word.style.setProperty('--lag',Math.min(i*.04,.28)*60/current.bpm+'s');
       if(burst?.index===i)burst.word=word;
       const stamp=stamps?.[i];
       if(stamp)cues.push({word,at:stamp.at,until:Math.max(stamp.at+.01,stamp.end??until)});
       else if(!lines.length)cues.push({word});
       box.append(word);
       if(i+1<words.length&&space)box.append(' ');
     });
     const follow=$('#lyrics p');
     const next=n<0?null:(!lines[n].end||lines[n+1]?.time-lines[n].end<1)?lines[n+1]?.text:null;
     follow.textContent=next&&next!==phrase?lyricText(next,original,current):'';
     if(!reduced.matches && follow.textContent)follow.animate([{opacity:0,transform:'translateY(12px)'},{opacity:.66,transform:'none'}],{duration:600});
   }
   syncLyrics(t);
   crabs?.draw(showLyrics&&burst,t,reduced.matches);
   if(!audio.paused)animFrame=requestAnimationFrame(tick);
  }
  function playback(){
   $('#toggle span').hidden=!audio.paused;
   $('#toggle span').textContent=audio.ended?'tap to replay':audio.currentTime>0?'tap to resume':'tap to play';
   $('#toggle').setAttribute('aria-label',audio.paused?'play':'pause');tick();
  }
  audio.onpause=playback;
  audio.onplay=()=>{
   playback();
   if(current&&caption&&!caption.checked){matchAudio(current,playId);updateSheet()}
  };audio.onloadedmetadata=()=>{
   if(!current)return;
   const start=clipStart(current,audio.duration);
   if(start&&!audio.currentTime)audio.currentTime=start;
   tick();
  };
  audio.onseeking=audio.onseeked=audio.onratechange=audio.ontimeupdate=tick;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&current)tick()});
  function skip(n){
   if(!current){artist()?.move(n);return}
   const list=queue(current);
   if(list.length<2)return;
   play(list[(list.indexOf(current)+n+list.length)%list.length]);
  }
  let startPoint=null,swiped=false;
  const surface=$('#toggle');
  surface.onpointerdown=e=>{
   if(!e.isPrimary)return;
   swiped=false;startPoint=[e.clientX,e.clientY];
   surface.setPointerCapture(e.pointerId);
  };
  surface.onpointercancel=()=>{startPoint=null};
  surface.onpointerup=e=>{
   if(!startPoint||!e.isPrimary)return;
   const dx=e.clientX-startPoint[0],dy=e.clientY-startPoint[1];
   startPoint=null;
   if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.25){
     swiped=true;skip(dx<0?1:-1);
   }else if(dy>90&&dy>Math.abs(dx)*1.25){swiped=true;closePlayer()}
  };
  surface.onclick=e=>{
   if(swiped&&e.detail){swiped=false;return}
   if(audio.paused){fullscreen();startAudio()}else audio.pause();
  };
  audio.onended=()=>{if(current&&!current.preview)skip(1)};
  if('mediaSession' in navigator){
   for(const [name,handler] of Object.entries({
    play:()=>current?startAudio():artist()?.play(),pause:()=>current?audio.pause():artist()?.pause(),nexttrack:()=>skip(1),previoustrack:()=>skip(-1),
    seekto:event=>{if(Number.isFinite(event.seekTime))audio.currentTime=event.seekTime}
   })){
    try{navigator.mediaSession.setActionHandler(name,handler)}catch{}
   }
  }
  $('#close').onclick=closePlayer;
  document.addEventListener('keydown',e=>{
   if(player.hidden||dialog.open||e.target.closest('#clipPicker'))return;
   if(e.key==='Escape'){if(!hosted)e.preventDefault();closePlayer()}
   if(e.key==='ArrowRight')skip(1);
   if(e.key==='ArrowLeft')skip(-1);
   if(e.key==='m')audio.muted=!audio.muted;
   if(e.key==='r')audio.loop=!audio.loop;
   if(e.code==='Space'&&!e.target.matches('#wordsButton,#use')){e.preventDefault();$('#toggle').click()}
  });
  let resize;
  function redraw(){
   if(current){drawPlayer();deviceInfo(current)}
  }
  window.addEventListener('resize',()=>{
   clearTimeout(resize);
   resize=setTimeout(redraw,140);
  });
  reduced.addEventListener('change',redraw);

  function directPreview(){
   const slug=location.hash.slice(1)||new URLSearchParams(location.search).get('preview');
   const track=previews.find(t=>(t.slug||t.id)===slug);
   if(track)play(track,false);
  }
  window.addEventListener('hashchange',directPreview);
  return {play,closePlayer,directPreview};
}
