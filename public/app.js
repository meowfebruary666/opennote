import {setupPlayback} from './playback.js';
import {editSong,upgradeSongs} from './song-editor.js';
import {bioVideo} from './bio-video.js';
import {musicSearch,artistRows} from './music-search.js';
import {openArtist} from './artist-page.js';
import {artistMatch,cachedPreview} from './apple.js';
import {mobileFriends,username} from './friends.js';
import {clipStart} from './player.js';
import {welcome,enter,firstVisit,genres,genreField,clearStyle,styleEditor,suggestions} from './taste.js';
import {badges,marks,badgeEditor} from './badges.js';
import {displayName,signupName,guestName} from './display.js';
import {face,savedPhoto,photoPicker} from './photo.js';
import {loadLettering,setFont,assignImage,thumbnail} from './artwork.js';
import {library,radiohead,albums} from './tracks.js';
import {icon} from './icons.js';
const $=q=>document.querySelector(q), all=q=>[...document.querySelectorAll(q)];
const dialog=$('dialog'),audio=$('audio'),player=$('#player'),legal=$('#legal');
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const duration=s=>Number.isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'–:––';
const standalone=!!window.opennoteMobile;
const guest=()=>({name:'guest',noteText:'',avatar:0,song:0,apple:null,display:'',email:'',sharing:false,updates:false});
let me=guest(),signed=false,locals=[],others=[],localNote=null,noticeTimer;
const note=()=>locals.find(s=>s.id===localNote)||me.apple;
const sameTrack=(a,b)=>!!a&&!!b&&(a.preview&&b.preview?a.appleId===b.appleId:a.id===b.id);
const localKey=()=>signed?'account:'+me.library:'guest';

all('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
function toast(msg){
 const el=$('#notice');el.textContent=msg;el.classList.add('visible');
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.classList.remove('visible'),3200);
}
async function request(path,data){
 if(standalone)return window.opennoteMobile(path,data);
 const res=await fetch('api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json','X-Opennote':'1'},body:JSON.stringify(data)}:{});
 const result=await res.json();
 if(!res.ok)throw Error(typeof result.detail==='string'?result.detail:'couldn’t save that. check your details.');
 return result;
}
async function loadLibrary(){
 const key=localKey();
 const saved=await library('get',key).catch(()=>[]);
 const photo=await savedPhoto(key);
 if(key!==localKey())return;
 if(photo&&!me.photo)me.photo=photo;
 loadLettering(key);
 if(await upgradeSongs(saved))await library('save',key,saved).catch(()=>{});
 if(key!==localKey())return;
 locals=saved;
 localNote=locals.find(s=>s.selected)?.id||null;
}
let artistPage=null;
function showPage(page,panel='menu'){
 if(!player.hidden)closePlayer();
 artistPage?.close();
 for(const button of all('[data-page]')){
  const on=button.dataset.page===page;
  if(on)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  $('#'+button.dataset.page).hidden=!on;
 }
 if(page!=='profile')$('#settings').replaceChildren();
 if(page==='home'){home();refreshNotes()}
 if(page==='profile'){profile(panel);refreshNotes()}
 if(page==='music'){filters?.mode(false);$('#query').value='';music()}
 window.scrollTo(0,0);
}
all('[data-page]').forEach(el=>el.onclick=()=>showPage(el.dataset.page));
function openFriends(){
 showPage('profile','friends');
 const friend=$('#friend');
 if(friend){friend.scrollIntoView({block:'center'});friend.focus({preventScroll:true})}
}
function renderSession(){
 $('#session').innerHTML=signed?'':'<button class="text">log in</button><button class="pill">sign up</button>';
 if(!signed){
   $('#session button').onclick=()=>auth(false);
   $('#session .pill').onclick=()=>auth(true);
 }
 if(signed){
   const add=document.createElement('button');
   add.className='addFriend';add.innerHTML=icon('plus')+'add friend';
   add.onclick=openFriends;
   $('#session').append(add);
 }
 $('#badge').hidden=!signed||!others.some(u=>u.status==='received');
}
let noteGeneration=0,refreshFailed=false;
async function refreshNotes(){
 if(!signed)return;
 const key=localKey(),generation=++noteGeneration;
 let list;
 try{list=await request('notes')}
 catch{
   if(signed&&key===localKey()&&generation===noteGeneration){
     if(!refreshFailed)toast('couldn’t refresh friends. check your connection.');
     refreshFailed=true;
   }
   return;
 }
 if(!signed||localKey()!==key||generation!==noteGeneration)return;
 refreshFailed=false;
 const next=list.map(friend=>{
   if(!standalone||friend.apple?.src)return friend;
   const song=previews.find(t=>t.appleId===friend.appleId);
   return {...friend,apple:song?{...song,noteStart:friend.noteStart}:null};
 });
 if(JSON.stringify(others)!==JSON.stringify(next)){
   others=next;renderNotes();renderFriends();
 }
}
setInterval(()=>{if(!document.hidden&&(!standalone||me.friendsName))refreshNotes()},12000);
window.addEventListener('focus',refreshNotes);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshNotes()});
const sharedSongs=new Map();
async function sharedSong(id,region){
 const country=/^[a-z]{2}$/.test(region)?region:'us';
 const key=country+':'+id;
 const cached=sharedSongs.get(key);
 if(cached&&cached.until>Date.now())return cached.result;
 const entry={until:Date.now()+3600000};
 entry.result=request('catalog',{term:'https://music.apple.com/'+country+'/song/'+id})
   .then(rows=>rows.find(t=>t.appleId===id)).catch(()=>null);
 if(sharedSongs.size>=100)sharedSongs.delete(sharedSongs.keys().next().value);
 sharedSongs.set(key,entry);
 const track=await entry.result;
 if(!track)entry.until=Date.now()+30000;
 return track;
}

function noteStatus(){
 if(!signed||localNote)return 'saved on this device';
 if(!me.sharing)return 'private · only you';
 return others.some(friend=>friend.status==='friend'&&(!standalone||friend.live))?
   'shared with friends':'sharing on · add a friend';
}

function shareNote(){
 if(!signed){auth(true);return}
 if(standalone&&!me.friendsName){
   showPage('profile','friends');
   if(me.friendsEnabled){
     $('#enableFriends').click();
     $('#content input[type=checkbox]').checked=true;
   }
   else{
     $('#inviteFriend').click();
     $('#content input[type=checkbox]').checked=true;
   }
   return;
 }
 if(me.sharing){
   if(!others.some(friend=>friend.status==='friend'&&(!standalone||friend.live)))openFriends();
   else showPage('profile','privacy');
   return;
 }
 modal('<h2>share your note?</h2><p>accepted friends will see your current note and future changes. turn off “share my note” in privacy settings to stop sharing.</p><p class="error" role="alert"></p><button class="pill">share with friends</button>');
 const button=$('#content .pill');
 button.onclick=async()=>{
   button.disabled=true;
   try{
     await save({sharing:true});
     dialog.close();showPage('home');toast(noteStatus());
   }catch(error){
     if(button.isConnected){$('#content .error').textContent=error.message;button.disabled=false}
   }
 };
}

function renderNotes(){
 const people=[{...me,track:note()}];
 if(signed){
   for(const friend of others){
     if(friend.status==='friend')people.push({...friend,track:friend.apple});
   }
 }
 const area=$('.notes');area.replaceChildren();
 people.forEach(({name,display,track,noteText},i)=>{
  const person=display||(signed?name:'you');
  if(!i){
    const actions=document.createElement('div');
    actions.className='noteActions';
    if(!track){
      const add=document.createElement('button');
      add.id='addNote';
      add.innerHTML='<span>'+icon('plus')+'</span>add a song';
      add.onclick=()=>showPage('music');
      actions.append(add);
    }
    const text=document.createElement('button');
    text.className='text';
    text.id='homeText';
    text.textContent=noteText?'edit text':'add text';
    text.onclick=editText;
    actions.append(text);
    if((track||noteText)&&!localNote){
      const share=document.createElement('button');
      share.className='text';share.id='shareNote';
      share.textContent=!signed?'sign up to share':standalone&&!me.friendsEnabled?'share a copy':
        me.sharing?'manage sharing':'share note';
      share.onclick=shareNote;
      actions.append(share);
    }
    area.append(actions);
    if(!track&&!noteText)return;
  }
  const sharedId=i&&standalone&&!track&&people[i].appleId;
  const card=document.createElement('div');
  card.className='note';card.style.setProperty('--i',Math.min(i,6));
  const label=track||(sharedId&&people[i].label);
  const empty=!label&&!noteText&&!sharedId;
  card.innerHTML='<span class="dash" aria-hidden="true">—</span><span class="face" aria-hidden="true"></span><span class="copy"><strong>'+escapeHtml(person)+'</strong>'+(empty?'; <span class="artist">no note</span>':'')+'</span>';
  face(card.querySelector('.face'),person,i?null:me.photo);
  marks(card.querySelector('strong'),people[i].badges);
  const avatarButton=document.createElement('button');
  avatarButton.className='viewProfile';
  avatarButton.setAttribute('aria-label','view '+person+' profile');
  const picture=card.querySelector('.face');
  picture.replaceWith(avatarButton);avatarButton.append(picture);
  const nameButton=document.createElement('button');
  nameButton.className='viewName';
  const strong=card.querySelector('strong');
  strong.replaceWith(nameButton);nameButton.append(strong);
  avatarButton.onclick=nameButton.onclick=()=>i?friendProfile(people[i]):showPage('profile','profile');
  if(noteText){
    const line=document.createElement('span');
    line.className='noteLine';line.textContent=noteText;
    card.querySelector('.copy').append(line);
  }
  if(!i){
    card.id='featured';
    const visibility=document.createElement('small');
    visibility.className='noteVisibility';
    visibility.textContent=noteStatus();
    card.querySelector('.copy').append(visibility);
  }
  if(track||sharedId){
    const button=document.createElement('button');
    button.className='playNote';
    function title(song){
      button.innerHTML='<span class="title"></span> <span class="artist"></span>';
      button.querySelector('.title').textContent=song.title;
      button.querySelector('.artist').textContent='– '+song.artist;
    }
    nameButton.after('; ',button);
    if(label)title(label);
    else{
      button.textContent='play shared song';
      sharedSong(sharedId,people[i].country).then(found=>{
        if(found&&button.isConnected)title(found);
      });
    }
    button.onclick=async()=>{
      const song=track||await sharedSong(sharedId,people[i].country);
      if(!button.isConnected)return;
      if(!song)return toast('song unavailable. try again later.');
      const selected=track||{...song,noteStart:people[i].noteStart};
      if(selected.preview)previewQueue=[selected,...previews.filter(s=>!sameTrack(selected,s))];
      play(selected);
    };
  }
  if(i&&standalone&&!people[i].live){
    const hint=document.createElement('small');
    hint.className='noteVisibility';
    hint.textContent=track||sharedId||noteText?'saved invite · add by username for updates':'no note included · ask for a new invite';
    card.querySelector('.copy').append(hint);
  }
  if(i)area.append(card);else area.prepend(card);
 });
 $('#badge').hidden=!signed||!others.some(u=>u.status==='received');
}
function home(){
 $('#who').textContent=me.display||(signed?me.name:'');
 renderNotes();
}
const previews=[radiohead,...albums];
let searchVersion=0,previewQueue=previews;
function textPreview(){
 $('#writeText').textContent=me.noteText?'edit text':'add text';
 $('#textPreview').hidden=!me.noteText;
 $('#textPreview').textContent=me.noteText;
}
function editText(){
 modal(`<h2>${me.noteText?'edit text':'add text'}</h2><form>
 <textarea id="noteText" rows="3" maxlength="120" autocapitalize="off" placeholder="what’s on your mind?" aria-label="note text"></textarea>
 <div class="textMeta"><small>${signed?(me.sharing?'visible to accepted friends':'private · only you'):'saved on this device'}</small><small id="count"></small></div>
 <p class="error" role="alert"></p>
 <div class="actions"><button class="pill">save</button>
 ${me.noteText?'<button type="button" class="danger" id="removeText">remove text</button>':''}
 ${note()?'<button type="button" class="text" id="removeTrack">remove song</button>':''}</div></form>`);
 const box=$('#noteText'),form=$('#content form');
 box.value=me.noteText||'';
 box.oninput=()=>$('#count').textContent=box.value.length+' / 120';
 box.oninput();box.focus();
 async function commit(value,removeSong=false){
   const noteText=value.trim().toLowerCase();
   if(noteText.length>120){form.querySelector('.error').textContent='use up to 120 characters.';return}
   for(const button of form.querySelectorAll('button'))button.disabled=true;
   try{
     if(removeSong&&localNote){
       await library('save',localKey(),locals.map(t=>({...t,selected:false})));
       locals.forEach(t=>t.selected=false);localNote=null;
     }
     await save(removeSong?{noteText,apple:null}:{noteText});
     dialog.close();renderNotes();textPreview();
     if(!$('#music').hidden&&removeSong)music();
     toast(noteText||note()?noteStatus():'note removed');
   }catch(e){
     form.querySelector('.error').textContent=e.message;
     for(const button of form.querySelectorAll('button'))button.disabled=false;
   }
 }
 form.onsubmit=e=>{e.preventDefault();commit(box.value)};
 if($('#removeText'))$('#removeText').onclick=()=>commit('');
 if($('#removeTrack'))$('#removeTrack').onclick=()=>commit(box.value,true);
}
$('#writeText').onclick=$('#textPreview').onclick=editText;
const filters=standalone?musicSearch(()=>{
 music();
 if($('#query').value.trim())$('#catalog').click();
 else $('#query').focus();
}):null;
function visitArtist(artist,initial=[]){
 if(!player.hidden)closePlayer();
 artistPage?.close();
 artistPage=openArtist(artist,{
   request,initial,
   openPlayer(track,items,chooseStart,position){
     previewQueue=items;
     play(track);
     if(position)audio.currentTime=position;
     if(chooseStart)$('#use').click();
   },
   onClose(){artistPage=null}
 });
}
function music(found=null){
 textPreview();
 searchVersion++;
 $('#catalog').disabled=false;
 $('#catalog').hidden=!$('#query').value.trim();
 $('#catalog').textContent=/^(https:\/\/)?music\.apple\.com\//i.test($('#query').value.trim())?'open apple music link':filters?.artists?'search artists':'search apple music';
 $('#searchStatus').hidden=true;
 const value=$('#query').value.toLowerCase().trim(), area=$('#results');
 area.querySelectorAll("img").forEach(img=>assignImage(img,null));area.replaceChildren();
 if(!found&&filters?.artists){
   $('#genres')?.replaceChildren();
   area.textContent='enter an artist name to see their songs.';
   return;
 }
 const saved=me.apple&&!previews.some(t=>sameTrack(t,me.apple))?[me.apple]:[];
 const available=found||[...locals,...saved,...previews].filter(t=>
   value.split(/\s+/).every(word=>(t.title+' '+t.artist+' '+(t.album||'')).toLowerCase().includes(word)));
 const matches=suggestions(me,available,genre=>{
   $('#query').value=genre;music();$('#catalog').click();
 });
 if(standalone&&found){
   const artist=artistMatch(value,found,filters.select.value);
   if(artist)artistRows(area,[artist],a=>visitArtist(a,found.filter(t=>t.artistId===a.artistId)));
 }
 let shown=0;
 function appendPage(){
 const end=found?Math.min(shown+40,matches.length):matches.length;
 for(const t of matches.slice(shown,end)){
  const row=document.createElement('div');row.className='row';
  const selected=sameTrack(note(),t);
  row.innerHTML='<button class="songInfo"><span class="art">'+icon('play')+'</span><span><strong>'+escapeHtml(t.title)+'</strong><small>'+escapeHtml(t.artist)+'</small></span></button><span class="length">'+duration(Math.round(t.duration))+'</span><button class="icon use '+(selected?'active':'')+'" aria-label="'+(selected?'edit note start':'choose note start')+'">'+icon(selected?'check':'plus')+'</button>'+(t.file?'<button class="edit text" aria-label="edit cover and font">edit</button><button class="icon remove" aria-label="remove local song">'+icon('trash')+'</button>':'');
  row.firstChild.onclick=()=>{
    if(t.preview){
      const results=matches.filter(item=>item.preview);
      previewQueue=results.length>1?results:[t,...previews.filter(song=>!sameTrack(song,t))];
    }
    play(t);
  };
  if(t.preview){
    row.querySelector('small').textContent=t.artist+' · '+t.album+' · apple music preview';
  }
  row.querySelector('.use').onclick=()=>{
    play(selected?note():t);
    $('#use').click();
  };
  if(t.file)row.querySelector('.edit').onclick=()=>openEditor(t);
  if(t.file)row.querySelector('.remove').onclick=()=>removeSong(t);
  area.append(row);thumbnail(row.querySelector('.art'),t);
 }
 shown=end;
 if(shown<matches.length){
   const more=document.createElement('button');
   more.className='pill';more.textContent='show more songs';
   more.onclick=()=>{more.remove();appendPage()};
   area.append(more);
 }
 }
 appendPage();
 if(!area.children.length)area.textContent=found?'no previews found. try another song or artist.':'press search to find songs on apple music.';
}
$('#query').oninput=()=>music();
$('#query').onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing&&!$('#catalog').hidden)$('#catalog').click();
};
$('#catalog').onclick=()=>searchMusic($('#query').value.trim());
async function searchMusic(term){
 if(!term)return;
 const version=++searchVersion;
 $('#query').blur();
 $('#catalog').disabled=true;
 const status=$('#searchStatus');
 status.hidden=false;status.textContent='searching apple music…';
 try{
  const region=filters?.select.value;
  if(filters?.artists&&!/^(https?:\/\/|music\.apple\.com\/)/i.test(term)){
    const artists=await request('artists',{term,region});
    if(version!==searchVersion)return;
    $('#catalog').disabled=false;
    status.hidden=true;
    artistRows($('#results'),artists,artist=>visitArtist(artist));
    return;
  }
  const songs=await request('catalog',standalone?{term,region}:{term});
  if(version===searchVersion){
    filters?.mode(false);
    music(songs);
    if(standalone&&!songs.length&&!/^(https?:\/\/|music\.apple\.com\/)/i.test(term)){
      const pending=searchVersion;
      const artists=await request('artists',{term,region}).catch(()=>[]);
      if(searchVersion===pending&&artists.length)artistRows($('#results'),artists,artist=>visitArtist(artist));
    }
    if(songs.length){
      status.hidden=false;status.textContent=songs.length+(songs.length===1?' song':' songs')+' · tap to preview or + to set your note.';
    }
  }
 }catch(e){
  if(version!==searchVersion)return;
  status.textContent=e.message;$('#catalog').disabled=false;
 }
}
async function restoreGuestNote(){
 const profile=me;
 try{
   profile.noteText=localStorage.getItem('opennote-guest-text')||'';
   profile.display=localStorage.getItem('opennote-guest-display')||'';
   const avatar=localStorage.getItem('opennote-guest-avatar');
   if(/^[0-5]$/.test(avatar))profile.avatar=Number(avatar);
   const value=localStorage.getItem('opennote-guest-note');
   if(/^apple-[1-9][0-9]{0,11}$/.test(value)){
     const id=Number(value.slice(6));
     let song=previews.find(t=>t.appleId===id);
     if(!song){
       try{
         const cached=cachedPreview(JSON.parse(localStorage.getItem('opennote-guest-preview')));
         if(cached?.appleId===id)song=cached;
       }catch{localStorage.removeItem('opennote-guest-preview')}
     }
     if(!song)song=(await request('catalog',{term:'https://music.apple.com/us/song/'+id}))[0];
     if(me===profile&&song)profile.apple={...song,noteStart:Number(localStorage.getItem('opennote-guest-start'))||0};
   }else if(/^[0-5]$/.test(value))localStorage.removeItem('opennote-guest-note');
 }catch{toast('couldn’t load your saved guest note.')}
}
async function save(changes){
 const {avatar,song,apple,updates,sharing,email,display,photo}={...me,...changes};
 if(signed){
   me=await request('settings',{noteStart:apple?clipStart(apple):0,genres:changes.genres,bio:changes.bio,shareBio:changes.shareBio,...(standalone?{apple,photo}:{}),avatar,song,noteText:changes.noteText,appleId:apple?.appleId??null,updates,sharing,email,display});
   if(!standalone)me.photo=photo;
 }else{
   if('display' in changes)localStorage.setItem('opennote-guest-display',changes.display);
   if('noteText' in changes)localStorage.setItem('opennote-guest-text',changes.noteText);
   if('apple' in changes){
     localStorage.setItem('opennote-guest-start',String(apple?clipStart(apple):0));
     if(apple)localStorage.setItem('opennote-guest-note','apple-'+apple.appleId);
     else localStorage.removeItem('opennote-guest-note');
     try{
       const preview=cachedPreview(apple);
       if(preview)localStorage.setItem('opennote-guest-preview',JSON.stringify(preview));
       else localStorage.removeItem('opennote-guest-preview');
     }catch{localStorage.removeItem('opennote-guest-preview')}
   }
   me={...me,...changes};
 }
 renderSession();
}
let choosing=false;
async function choose(track,noteStart=0){
 if(choosing)return;
 choosing=true;
 try{
   if(track.preview)await save({apple:{...track,noteStart}});
   else if(me.sharing)await save({sharing:false});
   if(track.file || localNote!==null){
     const rows=locals.map(t=>({...t,selected:t===track,noteStart:t===track?noteStart:0}));
     await library('save',localKey(),rows);
   }
   localNote=track.file?track.id:null;
   locals.forEach(t=>{t.selected=t===track;t.noteStart=t.selected?noteStart:0});
   if(!player.hidden)closePlayer();
   showPage('home');toast(noteStatus());
 }catch(e){toast(e.message)}
 finally{choosing=false}
}
function onlineArt(){
 try{return localStorage.getItem('opennote-art-'+localKey())==='on'}catch{return false}
}
function addMusicActions(track,action){
 const browse=(label,kind,id)=>{
   dialog.close();showPage('music');
   filters.mode(false);
   $('#query').value=label;
   music();
   searchMusic(id?'https://music.apple.com/'+(track.country||'us')+'/'+kind+'/'+id:label);
 };
 action('more by artist',()=>{
   if(!track.artistId)return browse(track.artist,'artist');
   dialog.close();
   visitArtist({name:track.artist,artistId:track.artistId,country:track.country||'us'},[track]);
 });
 if(track.albumId)action('view album',()=>browse(track.album,'album',track.albumId));
}
const {play,closePlayer,directPreview}=setupPlayback({
 request,choose,localKey,modal,toast,previews,onlineArt,
 profile:()=>me,queue:track=>track.preview?previewQueue:locals,
 artist:()=>artistPage,addMusicActions:standalone?addMusicActions:null
});

function modal(html){
 $('#content').innerHTML=html;
 if(!dialog.open)dialog.showModal();
}
$('#dismiss').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{if(!dialog.open)$('#content').replaceChildren()});
$('#legal button').onclick=()=>legal.close();
for(const el of [dialog,legal])el.addEventListener('click',e=>{
 if(e.target===el){const box=el.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)el.close()}
});
const policies={
 terms:'<h2>terms of service</h2><p>effective december 14, 2026</p><h3>using opennote</h3><p>opennote is a music player for personal use. you can listen as a guest or create a profile. keep your login private and choose a username that does not impersonate someone else.</p><h3>music and notes</h3><p>guests see their own note on this device. signed-in listeners see their own note and one row per accepted friend. apple music notes use available previews. open the apple music link in the lyrics menu to hear the full song if available. only use audio and lyrics you have permission to use. you keep your rights to your own files.</p><h3>sharing</h3><p>if you turn sharing on, accepted friends can see your selected song and note text. when you request or accept a friendship, both of you see each other’s username, chosen display name and avatar. use a nickname, not contact details. don’t harass others or disrupt the service. turn sharing off at any time in profile.</p><h3>availability</h3><p>this is a preview. service and stored data may change or become unavailable. keep copies of your own music. you can stop using opennote or delete your account in profile.</p>',
 privacy:'<h2>privacy policy</h2><p>effective december 14, 2026</p><h3>your account</h3><p>custom photos and font choices stay on this device.</p><p>opennote stores your username, optional display name, friend requests, friendships, salted password hash, selected avatar, catalog song, note text and preferences on this server. an essential session cookie expires after seven days. login attempts are counted by username and network address in three-minute windows. old counters are cleared on the next login attempt.</p><h3>email</h3><p>updates are off by default. an email address is stored only if you opt in. turning updates off and saving removes it. this preview has no outgoing mail service.</p><h3>music on your device</h3><p>imported songs, cover images and lyrics stay in this browser’s local storage and are never uploaded by opennote. they may be accessible to others with access to your device. guest imports, note text, avatar and selected guest song id are shared by guests on this browser. signed-in apple music notes store the selected song’s public metadata and preview link with your account. remove them in the note tab or clear site data.</p><h3>visibility and retention</h3><p>account notes are private unless you enable sharing. friend requests share your username, display name and avatar with the other person. sharing your note makes its text and song visible to accepted friends only. removing a friend ends that access. opennote uses no advertising or analytics trackers. album art and previews load from apple, which receives your network address. submitted searches and song or album ids go through opennote to apple. opennote temporarily caches public song information to verify selections. optional portrait lookup for imports sends the artist and album or title. no files are sent. opennote requests lyrics from lrclib for previews using recording ids or song details. if that fails, genius receives the artist and title. for imports, online searches run when you enable them or tap find lyrics. timing adjustments for previews are saved in this browser. hosting infrastructure may process connection data. deleting an account removes its profile and sessions on this server and its imports on this browser. clear site data on any other device separately.</p>'
};
if(standalone){
 policies.privacy='<h2>privacy policy</h2><p>notes, profile photos, lyric timing and imported files are stored on this device. other people using the same app on this device can see them. remove them in note or clear app data. apple receives your network address, catalog searches, and requests for artwork and previews. lrclib receives song details for lyrics. if no lyrics are found, genius receives the artist and title. both services receive your network address. opening the episodes tab searches apple podcasts for the artist. playing an episode connects to its audio host. optional lookups send song details, never your files or note text. your device password stays on this device. you can disable stay signed in under sign in options. a password protects the profile, photo and note when signed out. imported audio is stored separately without password encryption. there is no cloud backup or password recovery for device accounts. username requests are optional. the friends server stores your chosen username, connections and a hash of your device key. if you turn on sharing, your display name, note text and catalog song are sent to the server for accepted friends. turning sharing off clears the shared note. deleting your account also removes the linked username. deleting an account removes its profile and local library. guest data is separate.</p>';
 policies.privacy+='<h3>friends</h3><p>invites contain your username, a public verification key and any note you opt to include. invites are signed, not encrypted. send them privately. removing a friend deletes their saved snapshot here. it cannot recall copies already shared.</p>';
 policies.terms='<h2>terms of service</h2><p>opennote is a personal music player. use files you have permission to use. songs from apple play as short previews. availability can change. keep your own backup of music and notes.</p>';
}
policies.privacy+='<h3>bio</h3><p>your bio is private by default. enabling bio sharing sends your bio and display name to the service for accepted friends. turning it off hides your bio from friends. photos stay on this device.</p><h3>music style and badges</h3><p>your genres are saved with your profile. recent genre tags stay on this device until you reset them or delete your profile here. tapping a genre searches apple music. custom badges appear on your profile and next to notes for accepted friends.</p>';
const policyLinks='<div class="links"><button data-policy="terms">terms of service</button><button data-policy="privacy">privacy policy</button></div>';
document.addEventListener('click',e=>{
 const page=e.target.closest('[data-policy]')?.dataset.policy;
 if(page){$('article').innerHTML=policies[page];legal.showModal();legal.scrollTop=0}
});
function auth(signup){
 const label=signup?'sign up':'log in';
 modal('<h2>'+label+'</h2><form method="post"><label>username<input name="name" autocapitalize="off" autocorrect="off" autocomplete="username" required autofocus maxlength="20" minlength="3" pattern="[a-zA-Z0-9_]{3,20}" placeholder="your username"></label><label>password<input name="password" type="password" required autocomplete="'+(signup?'new':'current')+'-password" minlength="10" maxlength="128" placeholder="at least 10 characters"></label>'+(signup?'<label class="consent"><input type="checkbox" required name="terms"><span>i agree to the <button type="button" data-policy="terms">terms of service</button> and have read the <button type="button" data-policy="privacy">privacy policy</button>.</span></label>':'')+'<p class="error" role="alert"></p><button class="pill">'+label+'</button></form><button class="alt">'+(signup?'already joined? log in':'new here? sign up')+'</button>');
 if(signup){signupName($('#content form'),me.display);genreField($('#content form'))}
 if(standalone){
   const hint=document.createElement('p');
   hint.className='hint';
   hint.textContent=signup?'your login stays on this device. use a unique password. after signup, enable username requests to share notes with friends.':'log in to an account created on this device.';
   $('#content h2').after(hint);
 }
 $('.alt').onclick=()=>auth(!signup);
 $('#content form').onsubmit=async e=>{
  e.preventDefault();const form=e.currentTarget,fields=new FormData(form);const submit=form.querySelector('.pill');
  submit.disabled=true;
  try{
   me=await request('auth',{genres:signup?genres(fields.get('genres')):undefined,noteStart:me.apple?clipStart(me.apple):0,display:displayName(fields.get('display')||''),...(standalone?{apple:signup?me.apple:null,photo:signup?me.photo:null}:{}),name:fields.get('name'),password:fields.get('password'),accepted:fields.has('terms'),signup,song:me.song,noteText:signup?me.noteText:'',appleId:signup?me.apple?.appleId??null:null,avatar:me.avatar});
   signed=true;enter();await loadLibrary();renderSession();dialog.close();showPage('home');toast(me.temporary?'signed in for now. free up storage to stay signed in.':'hello '+(me.display||me.name));
  }catch(error){form.querySelector('.error').textContent=error.message}
  finally{submit.disabled=false}
 };
}
async function friendAction(name,action,live=false){
 const key=localKey();
 const list=await request(live?'connection':'friends',{name,action});
 if(!signed||key!==localKey())return;
 ++noteGeneration;
 if(standalone){await refreshNotes();return}
 others=list;renderFriends();renderNotes();
}
function friendProfile(user){
 if(user.status!=='friend')return;
 if(!$('.personView'))modal('<div class="personView"><span class="face"></span><h2></h2><small></small><p class="about"></p></div>');
 const box=$('.personView');
 box.querySelector('.personNote')?.remove();
 const name=user.display||user.name;
 face(box.querySelector('.face'),name);
 box.querySelector('h2').textContent=name;
 marks(box.querySelector('h2'),user.badges);
 box.querySelector('small').textContent='@'+user.name;
 box.querySelector('.about').textContent=user.bio||(standalone&&!user.live?'saved invite · add by username for a live profile':'no bio yet');
 bioVideo(box.querySelector('.about'),user.bio);
 if(user.noteText||user.apple||user.appleId){
   const note=document.createElement('div');
   note.className='personNote';
   note.innerHTML='<small>note</small>';
   if(user.noteText){
     const text=document.createElement('p');
     text.textContent=user.noteText;
     note.append(text);
   }
   if(user.apple||user.appleId){
     const button=document.createElement('button');
     button.innerHTML=icon('play');
     const label=document.createElement('span');
     const title=user.apple||user.label;
     label.textContent=title?title.title+' · '+title.artist:'play shared song';
     button.append(label);
     button.onclick=async()=>{
       const song=user.apple||await sharedSong(user.appleId,user.country);
       if(!box.isConnected)return;
       if(!song)return toast('song unavailable. try again later.');
       dialog.close();
       previewQueue=[song];
       play({...song,noteStart:user.noteStart??song.noteStart});
     };
     note.append(button);
   }
   box.append(note);
 }
 box.dataset.friend=user.name;
 box.dataset.live=String(!!user.live);
}

function renderFriends(){
 const viewing=$('.personView');
 if(viewing){
   const friend=others.find(u=>u.status==='friend'&&u.name===viewing.dataset.friend&&String(!!u.live)===viewing.dataset.live);
   if(friend)friendProfile(friend);
   else dialog.close();
 }
 const count=$('#friendCount');
 if(count){
   const requests=others.filter(u=>u.status==='received').length;
   const friends=others.filter(u=>u.status==='friend').length;
   count.textContent=!signed?'sign in to connect':requests?requests+(requests===1?' request':' requests'):
     friends?friends+(friends===1?' friend':' friends'):'add by username';
 }
 const list=$('#connections');
 if(!list||!signed)return;
 list.replaceChildren();
 for(const user of others){
  const row=document.createElement('div');
  row.className='connection';
  const incoming=user.status==='received';
  const cancel=user.status==='sent'?'cancel':incoming?'decline':'remove';
  const identity=document.createElement(user.status==='friend'?'button':'div');
  identity.className='friendIdentity';
  identity.innerHTML='<span class="face" aria-hidden="true"></span><span><strong></strong><small></small></span>';
  identity.querySelector('strong').textContent='@'+user.name;
  identity.querySelector('small').textContent=({friend:standalone&&!user.live?'saved invite':user.display||'view profile',received:'friend request',sent:'request sent'})[user.status];
  face(identity.querySelector('.face'),user.display||user.name);
  if(user.status==='friend'){
    identity.setAttribute('aria-label','view @'+user.name+' profile');
    identity.onclick=()=>friendProfile(user);
  }
  row.append(identity);
  for(const label of incoming?['accept',cancel]:[cancel]){
    const button=document.createElement('button');button.type='button';button.className='text';button.textContent=label;
    button.onclick=async()=>{
      try{await friendAction(user.name,label==='accept'?'accept':'remove',user.live)}
      catch(e){toast(e.message)}
    };
    row.append(button);
  }
  list.append(row);
 }
}
function profile(page='menu'){
 const section=$('#settings'),heading=$('#profile h1');
 section.replaceChildren();
 section.dataset.panel=page;
 const titles={menu:'menu',profile:'profile',friends:'friends',settings:'settings',privacy:'privacy settings',signin:'sign in options'};
 heading.textContent=titles[page];
 if(page!=='menu'){
   const back=document.createElement('button');
   back.className='icon panelBack';
   back.setAttribute('aria-label','back');
   back.innerHTML=icon('down');
   back.onclick=()=>profile(['privacy','signin'].includes(page)?'settings':'menu');
   heading.prepend(back);
 }
 window.scrollTo(0,0);
 function item(key,label,symbol,hint,action){
   const button=document.createElement('button');
   button.className='menuItem';
   button.dataset.panelLink=key;
   button.innerHTML='<span class="face"></span><span><strong></strong><small></small></span>';
   if(symbol)button.firstChild.innerHTML=icon(symbol);
   else face(button.firstChild,me.display||me.name||'you',me.photo);
   button.querySelector('strong').textContent=label;
   const detail=button.querySelector('small');
   detail.textContent=hint;
   if(!hint)detail.hidden=true;
   button.onclick=action||(()=>profile(key));
   section.append(button);
   return button;
 }
 if(page==='menu'){
   item('profile','profile',null,signed?'@'+(me.friendsName||me.name):'guest profile');
   item('friends','friends','friends','add by username').querySelector('small').id='friendCount';
   item('settings','settings','settings','privacy and sign in');
   renderFriends();
 }else if(page==='settings'){
   item('privacy','privacy settings','lock','sharing and permissions');
   item('signin','sign in options','key',signed?'@'+me.name:'log in or sign up');
   if(signed)item('delete','delete account','trash','',deleteAccount).id='delete';
   section.insertAdjacentHTML('beforeend',policyLinks);
 }else if(page==='profile')editProfile(section);
 else if(page==='privacy')privacySettings(section);
 else if(page==='friends'&&signed)friendsPanel(section);
 else signInOptions(section);
}
function signInOptions(section){
 if(!signed){
   section.innerHTML='<p class="hint">sign in to add friends and share your profile.</p><div class="actions"><button class="pill">sign up</button><button class="text">log in</button></div>';
   section.querySelector('.pill').onclick=()=>auth(true);
   section.querySelector('.text').onclick=()=>auth(false);
   return;
 }
 section.innerHTML='<p class="hint">signed in as @'+escapeHtml(me.name)+'</p><button class="pill" id="logout">log out</button>';
 if(standalone){
   $('#logout').insertAdjacentHTML('beforebegin','<label class="option"><span>stay signed in<small>if off, you’ll need your password when you reopen the app. this account is stored on this device.</small></span><input type="checkbox" class="switch" id="remember"></label>');
   const remember=$('#remember');
   remember.checked=me.staySignedIn;
   remember.onchange=async()=>{
     remember.disabled=true;
     try{me=await request('session',{remember:remember.checked});toast('changes saved')}
     catch{remember.checked=!remember.checked;toast('couldn’t change sign in options.')}
     finally{remember.disabled=false}
   };
 }
 $('#logout').onclick=()=>leave('logout');
}
function deleteAccount(){
 modal('<h2>delete account?</h2><p>this permanently removes your account, linked username, friendships, bio, note and local music on this device.</p><div class="actions"><button class="pill">cancel</button><button class="danger">delete account</button></div>');
 $('#content .pill').onclick=()=>dialog.close();
 $('#content .danger').onclick=()=>leave('delete');
}
function friendsPanel(section){
 if(standalone){
   mobileFriends(section,request,modal,refreshNotes,toast,!localNote&&!!(me.noteText||me.apple),me,async (account,share)=>{
     if(account.library!==me.library)throw Error('profile changed.');
     me=account;
     try{if(share&&!localNote)await save({sharing:true})}
     finally{profile('friends');refreshNotes()}
   },!!localNote);
   $('#friends h2').remove();
 }else{
   section.innerHTML='<section id="friends"><form class="invite"><input id="friend" placeholder="friend’s username" aria-label="friend’s username" autocapitalize="off" autocomplete="off" required maxlength="21"><button class="pill">add friend</button></form><div id="connections"></div></section>';
   $('.invite').onsubmit=async e=>{
     e.preventDefault();
     try{await friendAction(username($('#friend').value),'invite');$('#friend').value='';toast('request sent')}
     catch(err){toast(err.message)}
   };
 }
 renderFriends();
}
const bioSwitch='<label class="option"><span>share my bio<small>show my bio and display name to accepted friends.</small></span><input class="switch" type="checkbox" id="shareBio"></label>';
function settingsForm(section,page,fields,changes){
 const form=document.createElement('form');
 form.innerHTML=fields+'<p class="error" role="alert"></p><div class="actions"><button class="pill">save changes</button></div>';
 section.append(form);
 const toggle=form.querySelector('#shareBio');
 if(toggle)toggle.checked=!!me.shareBio;
 form.onsubmit=async e=>{
   e.preventDefault();
   const button=form.querySelector('button');
   button.disabled=true;
   try{
     await save({...changes(),...(toggle?{shareBio:toggle.checked}:{})});
     if(form.isConnected){profile(page);toast('changes saved')}
   }catch(error){form.querySelector('.error').textContent=error.message}
   finally{button.disabled=false}
 };
 return form;
}
function privacySettings(section){
 if(signed&&(!standalone||me.friendsName)){
   const sharing='<label class="option"><span>share my note<small>'+(localNote?'choose a catalog song to share a note.':'show my song and text to accepted friends.')+'</small></span><input class="switch" type="checkbox" id="sharing"></label>';
   const email=standalone?'':'<label class="option"><span>email updates<small>no emails are sent in this preview.</small></span><input type="checkbox" class="switch" id="updates"></label><input id="email" placeholder="email address" aria-label="email address" type="email" maxlength="254">';
   settingsForm(section,'privacy',sharing+bioSwitch+email,()=>({
     sharing:$('#sharing').checked,...(standalone?{}:{email:$('#email').value,updates:$('#updates').checked})
   }));
   $('#sharing').disabled=!!localNote;
   $('#sharing').checked=me.sharing;
   if(!standalone){
     $('#updates').checked=me.updates;$('#email').value=me.email;
     $('#updates').onchange=()=>{
       $('#email').hidden=$('#email').disabled=!$('#updates').checked;
       $('#email').required=$('#updates').checked;
     };
     $('#updates').onchange();
   }
 }else{
   section.innerHTML='<p class="hint">your note and bio stay on this device.</p><button class="text"></button>';
   const button=section.querySelector('button');
   button.textContent=signed?'manage friends':'sign in options';
   button.onclick=()=>profile(signed?'friends':'signin');
 }
 const artwork=document.createElement('label');
 artwork.className='option';
 artwork.innerHTML='<span>find portrait art for all imports<small>search apple music by artist and album or song title when you play an imported track. files stay on this device.</small></span><input type="checkbox" class="switch" id="onlineArt">';
 section.append(artwork);
 const toggle=$('#onlineArt');
 toggle.checked=onlineArt();
 toggle.onchange=()=>{
   try{localStorage.setItem('opennote-art-'+localKey(),toggle.checked?'on':'off')}
   catch{toggle.checked=false;toast('couldn’t save this setting.')}
 };
}
function editProfile(section){
 section.innerHTML='<div class="account"><button type="button" class="face" id="photoButton" aria-label="choose profile photo"></button><div><strong>'+escapeHtml(me.display||me.name)+'</strong><small>'+(signed?'@'+escapeHtml(me.name):'guest profile')+'</small></div><button class="text" id="change">change song</button></div><div class="photoTools"><input id="photoFile" type="file" accept="image/*" hidden><button class="text" id="editPhoto">add photo</button><button class="text" id="clearPhoto" hidden>remove</button></div><small id="photoStatus" role="status"></small>';
 if(signed){
   $('#photoStatus').after(badges(me,note(),locals.length));
   const canShare=!standalone||!!me.friendsName;
   const fields='<label class="display">display name<input id="display" maxlength="24" autocomplete="nickname" autocapitalize="off" placeholder="'+escapeHtml(me.name)+'"></label>'+
     '<label class="bioLabel">bio<textarea id="bio" maxlength="160" rows="3" placeholder="a little about you" autocapitalize="off"></textarea></label><div class="textMeta"><small id="bioHint"></small><small id="bioCount"></small></div>';
   settingsForm(section,'profile',fields+(canShare?bioSwitch:''),()=>({
     display:displayName($('#display').value),bio:$('#bio').value.trim().toLowerCase()
   }));
   $('#display').value=me.display||'';
   const bio=$('#bio');
   bio.value=me.bio||'';
   bio.oninput=()=>{
     $('#bioCount').textContent=bio.value.length+'/160';
     bioVideo($('#bioCount').parentElement,bio.value);
   };
   bio.oninput();
   if(canShare){
     const toggle=$('#shareBio');
     toggle.onchange=()=>$('#bioHint').textContent=toggle.checked?'visible to friends':'private · only you';
     toggle.onchange();
   }else $('#bioHint').textContent='private · enable username requests in friends to share';

   styleEditor(section,me,modal,async (choices,reset)=>{
     await save({genres:choices});
     if(reset)clearStyle(me);
     dialog.close();profile('profile');toast('music style updated');
   });
   badgeEditor(section,me,modal,standalone,async change=>{
     await request('badges',change);
     if(change.name===me.name){
       const updated=await request('me');
       if(updated.me?.library===me.library)me={...updated.me,photo:me.photo};
     }
     dialog.close();profile('profile');refreshNotes();
     toast(change.action==='award'?'badge awarded':'badge removed');
   });
 }
 const owner=localKey();
 photoPicker(section,me,modal,async photo=>{
   if(owner!==localKey())return;
   if(signed&&standalone){await save({photo});return}
   await library(photo?'save':'delete','photo:'+owner,photo);
   if(owner===localKey())me.photo=photo;
 });
 $('#change').onclick=()=>showPage('music');
 if(!signed)guestName(section,me.display,async display=>{
   await save({display});
   profile('profile');toast('changes saved');
 });
}
async function leave(action){
 try{
   const key=localKey();
   await request(action,{});
   if(action==='delete')clearStyle(me);
   if(action==='delete')try{localStorage.removeItem('opennote-original:'+key);localStorage.removeItem('opennote-art-'+key);localStorage.removeItem('opennote-fonts-'+key)}catch{}
   if(action==='delete')await Promise.all([library('delete',key),library('delete','photo:'+key)]).catch(()=>toast('clear site data to remove local files.'));
   signed=false;me=guest();others=[];await restoreGuestNote();await loadLibrary();dialog.close();renderSession();showPage('home');
 }catch(e){dialog.close();toast(e.message)}
}
function openEditor(song){
 editSong(song,{modal,onlineArt:onlineArt(),save:saveSong});
}
async function saveSong(track,existing){
 const rows=existing?locals.map(t=>t===existing?track:t):[...locals,track];
 await library('save',localKey(),rows);
 if(track.fixedFont||existing?.fixedFont)setFont(track,null);
 locals=rows;dialog.close();showPage('music');
 toast(existing?'changes saved':'added to this browser');
}
$('#import').onclick=()=>openEditor(null);
function removeSong(track){
 modal('<h2>remove song?</h2><p>remove this song and its lyrics from this browser?</p><div class="actions"><button class="pill">cancel</button><button class="danger">remove</button></div>');
 $('#content .pill').onclick=()=>dialog.close();
 $('#content .danger').onclick=async()=>{
  try{
    const rows=locals.filter(t=>t!==track);await library('save',localKey(),rows);
    if(track.id===localNote)localNote=null;
    locals=rows;dialog.close();music();
  }catch(e){dialog.close();toast(e.message)}
 };
}
async function init(){
 try{
  const result=await request('me');
  if(result.me){signed=true;me=result.me}
 }catch{toast('accounts unavailable. listening as a guest.')}
 if(!signed)await restoreGuestNote();
 await loadLibrary();renderSession();home();refreshNotes();
}
init().then(()=>{
 directPreview();
 if(signed||!player.hidden)enter();
 else if(!standalone&&firstVisit())welcome(()=>auth(true),()=>auth(false));
});
