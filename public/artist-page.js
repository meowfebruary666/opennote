import {icon} from './icons.js';
import {showArt,thumbnail,matchFont,variation} from './artwork.js';

const fonts=['dmserifdisplay','cormorant','fraunces','barlowcondensed','manrope','caveat','fred',
 'playfair-display','space-grotesk','outfit','dancing-script','syne','literata','exo-2','rubik','lora',
 'bitter','figtree','sora','crimson-pro','yanone-kaffeesatz','urbanist','teko','vollkorn','josefin-sans',
 'unbounded','plus-jakarta-sans','libre-franklin','archivo-narrow','raleway'];
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const albumLink=(country,type,id)=>'https://music.apple.com/'+country+'/'+type+'/'+id;

export function artistFont(artist,track,palette={}){
 if(artist.artistId===1466296494)return 'unbounded';
 const genre=(track.genre||'').toLowerCase();
 if(/hip.hop|rap|metal|punk/.test(genre))return palette.sat>.28?'unbounded':'barlowcondensed';
 if(/rock|alternative/.test(genre))return palette.light>.55?'space-grotesk':'archivo-narrow';
 if(/jazz|classical|soul|r&b/.test(genre))return 'playfair-display';
 if(/country|folk|singer/.test(genre))return 'fraunces';
 if(/electronic|dance/.test(genre))return 'syne';
 return fonts[matchFont({...track,artist:artist.name,palette})]||'dm';
}

export function openArtist(artist,{request,openPlayer,onClose,initial=[]}){
 const page=document.createElement('section');
 page.id='artistPage';
 page.setAttribute('role','dialog');
 page.setAttribute('aria-modal','true');
 page.setAttribute('aria-label',artist.name);
 page.innerHTML=`
 <div class="artistScene" aria-hidden="true"><div class="artistSleeve"><canvas hidden></canvas><img alt=""></div></div>
 <div class="artistFade"></div>
 <div class="artistBar">
   <div class="miniPlayer">
     <button class="playingInfo" aria-label="open current song"><img alt=""><span><strong></strong><small>loading songs…</small></span></button>
     <button class="icon artistToggle" aria-label="play" disabled>${icon('play')}</button>
     <button class="icon artistSkip" aria-label="next track" disabled>${icon('next')}</button>
     <input class="artistSeek" type="range" min="0" max="1" step=".1" value="0" aria-label="playback position" disabled>
   </div>
   <button class="icon artistClose" aria-label="back to search">${icon('down')}</button>
 </div>
 <div class="artistScroll">
   <div class="artistHeading"><small></small><h1></h1></div>
   <div class="artistTabs" role="group" aria-label="browse artist">
     <button data-section="songs">songs</button><button data-section="albums">albums</button>
     <button data-section="singles">singles &amp; eps</button><button data-section="episodes">episodes</button>
   </div>
   <div class="artistList"></div>
 </div>`;
 const el=sel=>page.querySelector(sel);
 const list=el('.artistList'),scroll=el('.artistScroll'),info=el('.playingInfo');
 const toggle=el('.artistToggle'),skip=el('.artistSkip'),seek=el('.artistSeek');
 const title=el('.artistHeading h1'),subtitle=el('.artistHeading small');
 const audio=new Audio();
 const previous=document.activeElement;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const tabs=[...page.querySelectorAll('[data-section]')];
 let alive=true,stopArt,art,tracks=initial,records=[],queue=[],current=null,tab='songs',revision=0;
 let waiting=true,discographyPending=true,episodeRequest,resize;
 const background=[...document.querySelectorAll('body>header,body>main,body>footer')];
 function lock(active){
   for(const node of background)node.inert=active;
   document.body.classList.toggle('viewingArtist',active);
 }
 lock(true);
 document.body.append(page);
 title.textContent=artist.name;
 title.style.setProperty('--name-size',artist.name.length>26?'9vw':artist.name.length>13?'12vw':'15vw');
 info.querySelector('strong').textContent=artist.name;
 el('.artistClose').onclick=close;
 el('.artistClose').focus({preventScroll:true});
 function paint(){
   if(!art||!alive||page.hidden)return;
   stopArt?.();
   const base={...art,artist:artist.name,bpm:tracks[0]?.bpm||86,layout:'photo',focus:[.5,.51]};
   title.style.fontFamily=artistFont(artist,base)+',dm,sans-serif';
   stopArt=showArt(el('.artistSleeve img'),base,audio,reduced.matches,palette=>{
     title.style.fontFamily=artistFont(artist,base,palette)+',dm,sans-serif';
   });
 }
 function hero(){
   const pick=records.find(r=>!r.short)||records[0]||tracks[0];
   if(!pick)return;
   subtitle.textContent=(pick.genre||tracks[0]?.genre||'').toLowerCase();
   if(art?.cover===pick.cover)return;
   art=pick;paint();
 }
 function resized(){clearTimeout(resize);resize=setTimeout(paint,140)}
 window.addEventListener('resize',resized);
 function controls(){
   toggle.innerHTML=icon(audio.paused?'play':'pause');
   toggle.setAttribute('aria-label',audio.paused?'play':'pause');
   page.classList.toggle('running',!audio.paused);
   for(const row of list.querySelectorAll('[data-track]')){
     row.classList.toggle('isPlaying',row.dataset.track===current?.id);
   }
 }
 function updateTime(){
   if(!current)return;
   const length=Number.isFinite(audio.duration)?audio.duration:current.duration;
   seek.disabled=!length;
   seek.max=length||1;
   seek.value=audio.currentTime;
   seek.style.setProperty('--progress',100*audio.currentTime/(length||1)+'%');
   seek.setAttribute('aria-valuetext',clock(audio.currentTime)+' of '+clock(length||0));
 }
 function resume(){
   const item=current;
   if(!item||!alive||page.hidden)return;
   info.querySelector('small').textContent=item.episode?item.artist:item.album;
   audio.play().catch(err=>{
     if(!alive||item!==current||err.name==='AbortError')return;
     info.querySelector('small').textContent=err.name==='NotAllowedError'?'tap play to listen':'audio unavailable · try next';
     controls();
   });
 }
 function select(track,items){
   if(!alive||page.hidden||!track)return;
   queue=items;current=track;
   const label=info.querySelector('strong');
   label.textContent=track.title;
   label.style.fontFamily=track.episode?'dm':(fonts[matchFont(track)]||'dm')+',dm,sans-serif';
   label.style.letterSpacing=variation(track).spacing+'em';
   info.querySelector('small').textContent=track.episode?track.artist:track.album;
   const image=info.querySelector('img');
   image.hidden=!track.thumb;
   if(track.thumb)image.src=track.thumb;
   info.setAttribute('aria-label',track.episode?'pause or play episode':'open '+track.title);
   toggle.disabled=false;skip.disabled=items.length<2;
   audio.src=track.src;
   updateTime();controls();resume();
 }
 function move(step=1){
   if(queue.length>1)select(queue[(queue.indexOf(current)+step+queue.length)%queue.length],queue);
 }
 function pausePlay(){if(current)audio.paused?resume():audio.pause()}
 toggle.onclick=pausePlay;
 skip.onclick=()=>move();
 audio.onended=()=>move();
 audio.onerror=()=>{
   if(!alive||!current)return;
   info.querySelector('small').textContent=queue.length>1?'audio unavailable · try next':'audio unavailable';
   controls();
 };
 audio.onpause=audio.onplay=controls;
 audio.ontimeupdate=audio.onloadedmetadata=updateTime;
 seek.oninput=()=>{audio.currentTime=+seek.value};
 info.onclick=()=>{
   if(!current)return;
   if(current.episode){pausePlay();return}
   openPlayer(current,queue,false,audio.currentTime);
 };
 function empty(message){
   const text=document.createElement('p');text.setAttribute('role','status');
   text.textContent=message;list.append(text);
 }
 function entry(item,detail,click){
   const row=document.createElement('div');
   row.className='artistRow';
   row.innerHTML='<button class="artistItem"><span class="artistCover"></span><span class="artistCopy"><strong></strong><small></small></span></button>';
   const button=row.firstChild;
   button.querySelector('strong').textContent=item.title;
   button.querySelector('small').textContent=detail;
   const cover=button.querySelector('.artistCover');
   if(item.thumb)thumbnail(cover,item);
   cover.insertAdjacentHTML('beforeend',icon('wave'));
   button.onclick=click;
   list.append(row);
   return row;
 }
 function songs(items){
   if(!items.length){empty('no playable previews in this region.');return}
   let start=0;
   function more(){
     for(const track of items.slice(start,start+40)){
       const row=entry(track,track.episode?track.artist:track.album,()=>{
         if(current===track){queue=items;skip.disabled=items.length<2;pausePlay()}
         else select(track,items);
       });
       row.dataset.track=track.id;
       if(!track.episode){
         const add=document.createElement('button');
         add.className='icon';add.setAttribute('aria-label','set '+track.title+' as note');
         add.innerHTML=icon('plus');add.onclick=()=>openPlayer(track,items,true);row.append(add);
       }
     }
     start+=40;
     if(start<items.length){
       const button=document.createElement('button');button.className='moreMusic';
       button.textContent='more songs';button.onclick=()=>{button.remove();more()};list.append(button);
     }
     controls();
   }
   more();
 }
 scroll.onscroll=()=>page.style.setProperty('--shade',Math.min(.62,scroll.scrollTop/400));
 function resetScroll(){scroll.scrollTop=0}
 async function album(record){
   const version=++revision,back=tab;
   tab='release';resetScroll();
   list.replaceChildren();
   const heading=document.createElement('button');
   heading.className='albumBack';heading.textContent='‹ '+record.title;
   heading.onclick=()=>browse(back);
   list.append(heading);empty('loading songs…');
   let items;
   try{items=await request('catalog',{term:albumLink(record.country,'album',record.albumId)})}catch{}
   if(!alive||version!==revision)return;
   list.replaceChildren(heading);
   songs(items?.length?items:tracks.filter(t=>t.albumId===record.albumId));
 }
 async function browse(section){
   const version=++revision;
   tab=section;list.replaceChildren();
   for(const t of tabs)t.setAttribute('aria-pressed',String(t.dataset.section===section));
   if(section==='songs'){
     if(!tracks.length&&waiting)empty('loading songs…');
     else songs(tracks);
   }else if(section==='episodes'){
     empty('finding episodes…');
     episodeRequest??=request('episodes',artist);
     try{
       const items=await episodeRequest;
       if(!alive||version!==revision)return;
       list.replaceChildren();
       if(items.length)songs(items);else empty('no playable episodes found for this artist.');
     }catch{
       episodeRequest=null;
       if(alive&&version===revision){list.replaceChildren();empty('couldn’t load episodes. tap episodes to retry.')}
     }
   }else{
     const group=records.filter(r=>r.short===(section==='singles'));
     for(const record of group){
       entry(record,[record.year,record.count?record.count+(record.count===1?' track':' tracks'):''].filter(Boolean).join(' · '),()=>album(record));
     }
     if(!group.length)empty(discographyPending?'loading releases…':'no releases found here.');
   }
 }
 for(const button of tabs)button.onclick=()=>{resetScroll();browse(button.dataset.section)};
 function keyboard(e){
   if(page.hidden||e.defaultPrevented)return;
   if(e.key==='Escape')return close();
   if(e.target===seek)return;
   if(e.key==='ArrowRight')move();
   if(e.key==='ArrowLeft')move(-1);
   if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();pausePlay()}
 }
 document.addEventListener('keydown',keyboard);
 function close(){
   if(!alive)return;
   alive=false;revision++;
   stopArt?.();clearTimeout(resize);
   window.removeEventListener('resize',resized);
   document.removeEventListener('keydown',keyboard);
   audio.pause();audio.removeAttribute('src');audio.load();
   page.remove();lock(false);
   previous?.focus({preventScroll:true});onClose();
 }
 browse('songs');
 if(initial.length){hero();select(initial[0],initial)}
 const albumRequest=request('releases',artist).catch(()=>[]);
 const songRequest=request('catalog',{term:albumLink(artist.country,'artist',artist.artistId)}).catch(()=>[]);
 songRequest.then(items=>{
   if(!alive)return;
   waiting=false;
   if(items.length)tracks=items;
   if(!current&&tracks.length)select(tracks[0],tracks);
   else if(current&&!current.episode&&queue===initial){
     const match=tracks.find(t=>t.appleId===current.appleId);
     if(match){current=match;queue=tracks;skip.disabled=tracks.length<2}
   }
   if(!tracks.length)info.querySelector('small').textContent='no playable songs';
   if(tab==='songs')browse(tab);
   hero();
 });
 Promise.all([albumRequest,songRequest]).then(([albums])=>{
   if(!alive)return;
   discographyPending=false;
   records=albums.length?albums:[...new Map(tracks.map(track=>[track.albumId,{...track,title:track.album,short:/ - (single|ep)$/.test(track.album)}])).values()];
   hero();
   if(tab==='albums'||tab==='singles')browse(tab);
 });
 return {close,move,play:resume,pause:()=>audio.pause(),
   suspend(){audio.pause();page.hidden=true;stopArt?.()},
   restore(){if(page.hidden){page.hidden=false;lock(true);paint();info.focus({preventScroll:true})}}};
}
