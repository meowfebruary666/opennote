import {setupPlayback} from './playback.js';
import {editSong,upgradeSongs} from './song-editor.js';
import {username} from './friends.js';
import {clipStart} from './player.js';
import {verificationForm} from './verification.js';
import {welcome,enter,firstVisit,genres,genreField,clearStyle,styleEditor,suggestions} from './taste.js';
import {badges,marks,badgeEditor} from './badges.js';
import {displayName,signupName,guestName} from './display.js';
import {face,savedPhoto,photoPicker} from './photo.js';
import {catalog,resolveNote} from './catalog.js?v=3';
import {loadLettering,setFont,assignImage,thumbnail} from './artwork.js';
import {library,radiohead,albums} from './tracks.js';
import {icon} from './icons.js';
const $=q=>document.querySelector(q), all=q=>[...document.querySelectorAll(q)];
const dialog=$('dialog'),player=$('#player'),legal=$('#legal');
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const duration=s=>Number.isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'–:––';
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
 if(path==='catalog')return catalog(data.term);
 const headers={'X-Opennote':'1'};
 if(signed&&(path.startsWith('email-')||['settings','friends','notes','delete','badges'].includes(path)))headers['X-Opennote-Profile']=me.library;
 if(data)headers['Content-Type']='application/json';
 const res=await fetch('api/'+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined,
   credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin'});
 const result=await res.json();
 if(signed&&(res.status===401||(path==='notes'&&res.status===409))){
   // The hosted sign-in session changed or expired in another tab.
   location.reload();
   throw Error('sign in again.');
 }
 if(!res.ok)throw Error(typeof result.detail==='string'?result.detail:'couldn’t save that. check your details.');
 if(path==='me')await resolveNote(result.me,previews);
 if(path==='auth'||path==='settings')await resolveNote(result,previews);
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
function showPage(page){
 if(!player.hidden)closePlayer();
 for(const button of all('[data-page]')){
  const on=button.dataset.page===page;
  if(on)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  $('#'+button.dataset.page).hidden=!on;
 }
 if(page!=='profile')$('#settings').replaceChildren();
 if(page==='home'){home();refreshNotes()}
 if(page==='profile'){profile();refreshNotes()}
 if(page==='music'){$('#query').value='';music()}
 window.scrollTo(0,0);
}
all('[data-page]').forEach(el=>el.onclick=()=>showPage(el.dataset.page));
let authenticated=false,mailReady=false,ownerInvite=false;
function friendLink(){
 if(!signed||!new URLSearchParams(location.search).has('friends'))return;
 history.replaceState(null,'',location.pathname);
 openFriends();
}
function openFriends(){
 showPage('profile');
 const friend=$('#friend');
 if(friend){friend.scrollIntoView({block:'center'});friend.focus({preventScroll:true})}
}
function renderSession(){
 const session=$('#session');
 session.replaceChildren();
 if(!signed){
   if(authenticated){
     const join=document.createElement('button');join.className='pill';join.textContent='sign up';
     join.onclick=auth;session.append(join);
   }else{
     const link=document.createElement('a');link.className='pill';link.style.textDecoration='none';link.textContent='sign in with chatgpt';
     link.href='/signin-with-chatgpt?return_to=/music/';link.target='_top';session.append(link);
   }
 }
 if(signed){
   const add=document.createElement('button');
   add.className='addFriend';add.innerHTML=icon('plus')+'add friend';
   add.onclick=openFriends;
   $('#session').append(add);
 }
 $('#badge').hidden=!signed||!others.some(u=>u.status==='received');
}
let noteGeneration=0,refreshFailed=false,lastFeed;
function showConnections(list){
 const signature=JSON.stringify([localKey(),list]);
 if(signature===lastFeed&&others.length===list.length&&!others.some(friend=>friend.unavailableId))return;
 lastFeed=signature;
 others=list;
 renderNotes();renderFriends();
 for(const friend of list){
   if(!friend.apple?.appleId)continue;
   resolveNote(friend,previews).then(()=>{
     if(signed&&others===list)renderNotes();
   });
 }
}
async function refreshNotes(){
 if(!signed)return;
 const key=localKey();
 const generation=++noteGeneration;
 const notes=request('notes').catch(()=>null);
 const accountRequest=request('me').catch(()=>null);
 const list=await notes;
 if(!signed||localKey()!==key||generation!==noteGeneration)return;
 if(list){
   refreshFailed=false;
   showConnections(list);
 }else if(!refreshFailed){
   toast('couldn’t refresh friends. check your connection.');
   refreshFailed=true;
 }
 const account=await accountRequest;
 if(!signed||localKey()!==key||generation!==noteGeneration)return;
 if(account&&account.me?.library!==me.library){location.reload();return}
 if(account?.me&&!dialog.open&&$('#profile').hidden&&
    (account.me.revision>me.revision||account.me.verifiedEmail!==me.verifiedEmail)){
   me={...account.me,photo:me.photo};
   home();textPreview();
 }
}
setInterval(()=>{if(!document.hidden)refreshNotes()},12000);
window.addEventListener('focus',refreshNotes);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshNotes()});
function renderNotes(){
 const people=[{...me,track:note()}];
 if(signed){
   for(const friend of others){
     if(friend.status==='friend')people.push({...friend,track:friend.apple?.src?friend.apple:null});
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
    area.append(actions);
    if(!track&&!noteText)return;
  }
  const sharedId=i&&!track&&(people[i].unavailableId||people[i].apple?.appleId);
  const card=document.createElement(track||sharedId?'button':'div');
  card.className='note';card.style.setProperty('--i',Math.min(i,6));
  const song=track?'<span class="title">'+escapeHtml(track.title)+'</span> <span class="artist">– '+escapeHtml(track.artist)+'</span>':noteText||sharedId?'':'<span class="artist">no note</span>';
  card.innerHTML='<span class="dash" aria-hidden="true">—</span><span class="face" aria-hidden="true"></span><span class="copy"><strong>'+escapeHtml(person)+'</strong>'+(song?'<span class="delimiter">; </span>'+song:'')+'</span>';
  face(card.querySelector('.face'),person,i?null:me.photo);
  marks(card.querySelector('strong'),people[i].badges);
  if(i?people[i].verified:me.verifiedEmail){
    const mark=document.createElement('span');
    mark.className='verifiedMark';mark.title='verified email';mark.setAttribute('aria-label','verified email');
    mark.innerHTML=icon('check');card.querySelector('strong').append(mark);
  }
  if(noteText){
    const line=document.createElement('span');
    line.className='noteLine';line.textContent=noteText;
    card.querySelector('.copy').append(line);
  }
  if(!i)card.id='featured';
  if(sharedId){
    card.querySelector('.copy').append(' · shared song ↗');
    card.onclick=()=>window.open('https://music.apple.com/us/song/'+sharedId,'_blank','noopener,noreferrer');
  }
  if(track)card.onclick=()=>{
    if(track.preview)previewQueue=[track,...previews.filter(song=>!sameTrack(track,song))];
    play(track);
  };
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
     toast('note updated');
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
function music(found=null){
 textPreview();
 searchVersion++;
 $('#catalog').disabled=false;
 $('#catalog').hidden=!$('#query').value.trim();
 $('#catalog').textContent=/^(https:\/\/)?music\.apple\.com\//i.test($('#query').value.trim())?'open apple music link':'search apple music';
 $('#searchStatus').hidden=true;
 const value=$('#query').value.toLowerCase().trim(), area=$('#results');
 area.querySelectorAll("img").forEach(img=>assignImage(img,null));area.replaceChildren();
 const saved=me.apple&&!previews.some(t=>sameTrack(t,me.apple))?[me.apple]:[];
 const available=found||[...locals,...saved,...previews].filter(t=>
   value.split(/\s+/).every(word=>(t.title+' '+t.artist+' '+(t.album||'')).toLowerCase().includes(word)));
 const matches=suggestions(me,available,genre=>{
   $('#query').value=genre;music();$('#catalog').click();
 });
 for(const t of matches){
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
 if(!area.children.length)area.textContent=found?'no previews found. try another song or artist.':'press search to find songs on apple music.';
}
$('#query').oninput=()=>music();
$('#query').onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing&&!$('#catalog').hidden)$('#catalog').click();
};
$('#catalog').onclick=async()=>{
 const term=$('#query').value.trim();
 if(!term)return;
 const version=++searchVersion;
 $('#query').blur();
 $('#catalog').disabled=true;
 const status=$('#searchStatus');
 status.hidden=false;status.textContent='searching apple music…';
 try{
  const songs=await request('catalog',{term});
  if(version===searchVersion){
    music(songs);
    if(songs.length){
      status.hidden=false;status.textContent='tap a song to preview or + to set your note.';
    }
  }
 }catch(e){
  if(version!==searchVersion)return;
  status.textContent=e.message;$('#catalog').disabled=false;
 }
};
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
     const song=previews.find(t=>t.appleId===id)||
       (await request('catalog',{term:'https://music.apple.com/us/song/'+id}))[0];
     if(me===profile&&song)profile.apple={...song,noteStart:Number(localStorage.getItem('opennote-guest-start'))||0};
   }else if(/^[0-5]$/.test(value))localStorage.removeItem('opennote-guest-note');
 }catch{toast('couldn’t load your saved guest note.')}
}
async function save(changes){
 const {apple}={...me,...changes};
 if(signed){
   const patch={...changes,revision:me.revision};
   if('apple' in patch){
     patch.appleId=patch.apple?.appleId??null;
     patch.noteStart=patch.apple?clipStart(patch.apple):0;
     delete patch.apple;
   }
   me={...await request('settings',patch),photo:me.photo};
 }else{
   if('display' in changes)localStorage.setItem('opennote-guest-display',changes.display);
   if('noteText' in changes)localStorage.setItem('opennote-guest-text',changes.noteText);
   if('apple' in changes){
     localStorage.setItem('opennote-guest-start',String(apple?clipStart(apple):0));
     if(apple)localStorage.setItem('opennote-guest-note','apple-'+apple.appleId);
     else localStorage.removeItem('opennote-guest-note');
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
   showPage('home');toast(track.file?'note saved on this device':'your note is updated');
 }catch(e){toast(e.message)}
 finally{choosing=false}
}
function onlineArt(){
 try{return localStorage.getItem('opennote-art-'+localKey())==='on'}catch{return false}
}
const {play,closePlayer,directPreview}=setupPlayback({
 request,choose,localKey,modal,toast,previews,onlineArt,
 profile:()=>me,queue:track=>track.preview?previewQueue:locals,
 hosted:true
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
 privacy:'<h2>privacy policy</h2><p>effective december 14, 2026</p><h3>your account</h3><p>custom photos and font choices stay on this device.</p><p>opennote stores your username, optional display name, friend requests, friendships, site-specific sign-in identifier, selected avatar, catalog song, note text and preferences on this server. chatgpt manages sign-in. opennote counts recent friend requests to limit spam. opennote does not ask for your chatgpt password.</p><h3>email</h3><p>updates are off by default. updates and verification are separate. requesting a code sends your address to resend for delivery. the code expires after ten minutes. accepted friends see a verification badge, never your address. unverified addresses are cleared after expiry on the next send request. turn off updates and remove the verification email separately to erase both addresses.</p><h3>music on your device</h3><p>imported songs, cover images and lyrics stay in this browser’s local storage and are never uploaded by opennote. they may be accessible to others with access to your device. guest imports, note text, avatar and selected guest song id are shared by guests on this browser. apple music previews load from apple when available. remove them in the note tab or clear site data.</p><h3>visibility and retention</h3><p>account notes are private unless you enable sharing. friend requests share your username, display name and avatar with the other person. sharing your note makes its text and song visible to accepted friends only. removing a friend ends that access. opennote uses no advertising or analytics trackers. album art and previews load from apple, which receives your network address. your browser sends searches and song or album ids directly to apple. the server stores the id of a selected apple music song. optional portrait lookup for imports sends the artist and album or title. no files are sent. opennote requests lyrics from lrclib for previews using recording ids or song details. if that fails, genius receives the artist and title. for imports, online searches run when you enable them or tap find lyrics. timing adjustments for previews are saved in this browser. hosting infrastructure may process connection data. deleting an account removes its profile and friendships on this server and its imports on this browser. clear site data on any other device separately.</p>'
};
policies.privacy+='<h3>music style and badges</h3><p>your genres are saved with your profile. recent genre tags stay on this device until you reset them or delete your profile here. tapping a genre searches apple music. custom badges appear on your profile and next to notes for accepted friends.</p>';
const policyLinks='<div class="links"><button data-policy="terms">terms of service</button><button data-policy="privacy">privacy policy</button></div>';
document.addEventListener('click',e=>{
 const page=e.target.closest('[data-policy]')?.dataset.policy;
 if(page){$('article').innerHTML=policies[page];legal.showModal();legal.scrollTop=0}
});
function auth(){
 if(!authenticated){location.assign('/signin-with-chatgpt?return_to=/music/');return}
 modal(`<h2>sign up</h2><form><label>username<input name="name" required minlength="3" maxlength="20" pattern="[a-zA-Z0-9_]{3,20}" autocapitalize="off" placeholder="your username"></label><label class="consent"><input type="checkbox" required name="terms"><span>i agree to the <button type="button" data-policy="terms">terms of service</button> and have read the <button type="button" data-policy="privacy">privacy policy</button>.</span></label><p class="error" role="alert"></p><button class="pill">create profile</button></form>`);
 signupName($('#content form'),me.display);
 genreField($('#content form'));
 if(ownerInvite){
   const name=$('#content form').elements.name;
   name.value='siberia';
   const hint=document.createElement('small');hint.textContent='@siberia is reserved for you. use it to activate owner tools.';
   name.after(hint);
 }
 $('#content form').onsubmit=async e=>{
   e.preventDefault();const form=e.currentTarget,fields=new FormData(form);const submit=form.querySelector('.pill');
   submit.disabled=true;
   try{
     me=await request('auth',{genres:genres(fields.get('genres')),noteStart:me.apple?clipStart(me.apple):0,display:displayName(fields.get('display')||''),name:fields.get('name').toLowerCase(),accepted:fields.has('terms'),noteText:me.noteText,appleId:me.apple?.appleId??null,avatar:me.avatar});
     signed=true;enter();await loadLibrary();renderSession();dialog.close();showPage('home');friendLink();toast('hello '+(me.display||me.name));
   }catch(error){form.querySelector('.error').textContent=error.message}
   finally{submit.disabled=false}
 };
}
async function friendAction(name,action){
 const key=localKey();
 const list=await request('friends',{name,action});
 if(signed&&key===localKey()){++noteGeneration;showConnections(list)}
}
function renderFriends(){
 const list=$('#connections');
 if(!list||!signed)return;
 list.replaceChildren();
 for(const user of others){
  const row=document.createElement('div');
  row.className='connection';
  const incoming=user.status==='received';
  const cancel=user.status==='sent'?'cancel':incoming?'decline':'remove';
  row.innerHTML='<span class="face" aria-hidden="true"></span><span><strong>@'+escapeHtml(user.name)+'</strong><small>'+({friend:escapeHtml(user.display||'friends'),received:'friend request',sent:'request sent'}[user.status])+'</small></span>';
  face(row.querySelector('.face'),user.display||user.name);
  for(const label of incoming?['accept',cancel]:[cancel]){
    const button=document.createElement('button');button.type='button';button.className='text';button.textContent=label;
    button.onclick=async()=>{
      try{await friendAction(user.name,label==='accept'?'accept':'remove')}
      catch(e){toast(e.message)}
    };
    row.append(button);
  }
  list.append(row);
 }
}
function profile(){
 const section=$('#settings');
 section.innerHTML='<div class="account"><button type="button" class="face" id="photoButton" aria-label="choose profile photo"></button><div><strong>'+escapeHtml(me.display||me.name)+'</strong><small>'+(signed?'@'+escapeHtml(me.name):'guest profile')+'</small></div><button class="text" id="change">change song</button></div><div class="photoTools"><input id="photoFile" type="file" accept="image/*" hidden><button class="text" id="editPhoto">add photo</button><button class="text" id="clearPhoto" hidden>remove</button></div><small id="photoStatus" role="status"></small>';
 if(signed){
   $('#photoStatus').after(badges(me,note(),locals.length));
   styleEditor(section,me,modal,async (choices,reset)=>{
     await save({genres:choices});
     if(reset)clearStyle(me);
     dialog.close();profile();toast('music style updated');
   });
   badgeEditor(section,me,modal,false,async change=>{
     await request('badges',change);
     if(change.name===me.name){
       const updated=await request('me');
       if(updated.me?.library===me.library)me={...updated.me,photo:me.photo};
     }
     dialog.close();profile();refreshNotes();
     toast(change.action==='award'?'badge awarded':'badge removed');
   });
 }
 const owner=localKey();
 photoPicker(section,me,modal,async photo=>{
   if(owner!==localKey())return;
   await library(photo?'save':'delete','photo:'+owner,photo);
   if(owner===localKey())me.photo=photo;
 });
 $('#change').onclick=()=>showPage('music');
 if(!signed)guestName(section,me.display,async display=>{
   await save({display});
   profile();toast('changes saved');
 });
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
 const form=document.createElement('form');
 section.append(form);
 if(!signed){
   form.innerHTML='<div class="option"><span>save your profile<small>sign up to keep your note across devices.</small></span><button type="button" class="pill">sign up</button></div>'+policyLinks;
   form.querySelector('.pill').onclick=()=>auth(true);return;
 }
 form.innerHTML='<label class="display">display name<input id="display" autocomplete="nickname" autocapitalize="off" type="text" maxlength="24" placeholder="'+escapeHtml(me.name)+'"><small>leave blank to show your username instead.</small></label><label class="option"><span>share my note<small>'+(localNote?'choose a catalog song to share a note.':'show my song and text to accepted friends.')+'</small></span><input class="switch" type="checkbox" id="sharing"></label><label class="option"><span>email updates<small>optional news about new music. verification is separate.</small></span><input type="checkbox" class="switch" id="updates"></label><input id="email" placeholder="email address" aria-label="email address" type="email" maxlength="254"><p class="error" role="alert"></p><div class="actions"><button class="pill">save changes</button><button type="button" id="logout">log out</button><button class="danger" type="button" id="delete">delete account</button></div>'+policyLinks;
 $('#display').value=me.display;
 const online=document.createElement('small');
 online.textContent='online account · sign in with the same chatgpt account on any device to see your notes.';
 $('#photoStatus').after(online);
 const verification=verificationForm(me,mailReady,request,email=>{
   me.verifiedEmail=email;profile();toast(email?'email verified':'email removed');
 });
 section.append(verification);
 const friends=document.createElement('section');
 friends.id='friends';
 friends.innerHTML='<h2>friends</h2><p class="hint">turn on “share my note” above to show your updates to accepted friends.</p><form class="invite"><input id="friend" placeholder="friend’s username" aria-label="friend’s username" autocapitalize="off" autocomplete="off" required maxlength="21"><button class="pill">add friend</button></form><div id="connections"></div>';
 section.append(friends);
 renderFriends();
 $('.invite').onsubmit=async e=>{
   e.preventDefault();
   try{await friendAction(username($('#friend').value),'invite');$('#friend').value='';toast('request sent')}
   catch(err){toast(err.message)}
 };
 const original={display:me.display,updates:me.updates,email:me.email,sharing:me.sharing};
 $('#sharing').disabled=!!localNote;$('#sharing').checked=me.sharing;
 $('#updates').checked=me.updates;$('#email').value=me.email;
 $('#updates').onchange=()=>{
   $('#email').hidden=$('#email').disabled=!$('#updates').checked;
   $('#email').required=$('#updates').checked;
 };
 $('#updates').onchange();
 form.onsubmit=async e=>{
  e.preventDefault();
  const changes={},display=$('#display').value.trim().toLowerCase();
  if(display!==original.display)changes.display=display;
  if($('#sharing').checked!==original.sharing)changes.sharing=$('#sharing').checked;
  if($('#updates').checked!==original.updates||$('#email').value!==original.email){
    changes.updates=$('#updates').checked;
    if(changes.updates)changes.email=$('#email').value;
  }
  try{if(Object.keys(changes).length)await save(changes);profile();toast('changes saved')}
  catch(error){form.querySelector('.error').textContent=error.message}
 };
 $('#logout').onclick=()=>location.assign('/signout-with-chatgpt?return_to=/music/');
 $('#delete').onclick=()=>{
  modal('<h2>delete account?</h2><p>this permanently removes your account, note and local music on this browser.</p><div class="actions"><button class="pill">cancel</button><button class="danger">delete account</button></div>');
  $('#content .pill').onclick=()=>dialog.close();$('#content .danger').onclick=()=>leave('delete');
 };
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
 editSong(song,{modal,onlineArt:onlineArt(),save:saveSong,hosted:true});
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
  ownerInvite=!!result.ownerInvite;mailReady=!!result.mailReady;authenticated=!!result.authenticated; if(result.me){signed=true;me=result.me}
 }catch{toast('accounts unavailable. listening as a guest.')}
 if(!signed)await restoreGuestNote();
 await loadLibrary();renderSession();home();refreshNotes();
}
window.addEventListener('pageshow',e=>{if(e.persisted&&signed)location.reload()});
init().then(()=>{
 directPreview();
 if(signed||!player.hidden){enter();friendLink()}
 else if(firstVisit())welcome(auth,()=>{
     if(!authenticated){location.assign('/signin-with-chatgpt?return_to=/music/');return}
     auth();
     $('#content h2').textContent='finish signing up';
     $('#content .error').textContent='you’re signed in with chatgpt. create your first opennote profile here.';
   });
});
