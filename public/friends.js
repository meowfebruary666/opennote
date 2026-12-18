export function username(value){
 const name=value.trim().toLowerCase().replace(/^@/,'');
 if(!/^[a-z0-9_]{3,20}$/.test(name))throw Error('enter a valid username');
 return name;
}

export function mobileFriends(section,request,modal,refresh,toast,hasNote,me,connected,localOnly){
 const panel=document.createElement('section');
 panel.id='friends';
 panel.innerHTML='<h2>friends</h2><form class="invite"><input id="friend" placeholder="@username or invite" aria-label="friend username or invite" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="2400" required><button class="pill">add friend</button></form><button class="text" id="inviteFriend">create my invite</button><p class="hint">add each other by username for live updates. turn on “share my note” to post. invite codes only share a copy.</p><div id="connections"></div>';
 section.append(panel);
 const form=panel.querySelector('form');
 async function send(name){
   if(name===me.friendsName)throw Error('you can’t add yourself.');
   await request('connection',{name,action:'invite'});
   form.reset();
   await refresh();
   toast('request sent');
 }
 function register(target){
   if(!me.friendsEnabled){
     toast('username requests need a connected friends server. invites still work.');
     return;
   }
   modal('<h2>enable username requests</h2><p>choose a username friends can add. anyone who knows it can send a request. this device holds the key, so clearing app data can lock you out. sharing is optional.</p><form><label>your username<input required maxlength="20" autocapitalize="off" autocomplete="off"></label><label class="consent"><input type="checkbox">share my song and text with accepted friends</label><p class="error" role="alert"></p><button class="pill">enable</button></form>');
   const box=document.querySelector('#content form');
   box.querySelector('input').value=me.name;
   box.querySelector('[type=checkbox]').parentElement.hidden=localOnly;
   box.onsubmit=async e=>{
     e.preventDefault();
     const button=box.querySelector('button');
     button.disabled=true;
     try{
       const account=await request('register',{name:username(box.querySelector('input').value)});
       const share=box.querySelector('[type=checkbox]').checked;
       box.closest('dialog').close();
       await connected(account,share);
       if(target)await send(target);
     }catch(err){
       if(box.closest('dialog')?.open)box.querySelector('.error').textContent=err.message;
       else toast(err.message);
     }finally{button.disabled=false}
   };
 }
 const info=document.createElement(me.friendsName?'p':'button');
 info.className=me.friendsName?'hint':'text';
 info.textContent=me.friendsName?'your username · @'+me.friendsName:'enable username requests';
 if(!me.friendsName){
   info.id='enableFriends';
   info.onclick=()=>register();
 }
 if(me.friendsEnabled||me.friendsName)form.before(info);
 else{
   const input=form.querySelector('input');
   input.placeholder='paste a friend invite';
   input.setAttribute('aria-label','friend invite');
   panel.querySelector('.hint').textContent='invite notes are saved copies. this build has no friends server for live updates.';
 }
 panel.querySelector('#inviteFriend').onclick=()=>{
   modal('<h2>invite a friend</h2><p>anyone with this invite can see your username and anything you include. it expires in 7 days.</p><label class="consent"><input type="checkbox">include my current note</label><button class="pill">create invite</button><p class="error"></p>');
   const box=document.querySelector('#content'),include=box.querySelector('input');
   include.parentElement.hidden=!hasNote;
   const button=box.querySelector('.pill');
   button.onclick=async()=>{
     button.disabled=true;
     try{
       const {invite}=await request('friends',{action:'create',include:include.checked});
       include.disabled=true;
       const field=document.createElement('textarea');
       field.readOnly=true;field.value=invite;field.rows=3;field.setAttribute('aria-label','your invite');
       button.before(field);
       button.textContent='copy invite';
       button.onclick=async()=>{
         field.focus();field.select();field.setSelectionRange(0,invite.length);
         try{await navigator.clipboard.writeText(invite);button.textContent='copied'}
         catch{button.textContent=document.execCommand('copy')?'copied':'select and copy above'}
       };
     }catch(err){box.querySelector('.error').textContent=err.message}
     finally{button.disabled=false}
   };
 };
 panel.querySelector('form').onsubmit=async e=>{
   e.preventDefault();
   const input=panel.querySelector('#friend'),invite=input.value.trim();
   try{
     if(!invite.startsWith('on1.')){
       const target=username(invite);
       if(!me.friendsName)return register(target);
       return await send(target);
     }
     const {name,update,hasNote}=await request('friends',{action:'preview',invite});
     modal('<h2></h2><p>only accept invites from people you know. names are local to each device. your own note stays private.</p><div class="actions"><button class="pill">accept</button><button>cancel</button></div><p class="error"></p>');
     const box=document.querySelector('#content');
     if(!hasNote)box.querySelector('p').textContent='no note included. ask for a new invite with “include my current note” checked, or add by username for updates.';
     box.querySelector('h2').textContent=(update?'update ':'add ')+'@'+name+'?';
     box.querySelector('.actions button:last-child').onclick=()=>box.closest('dialog').close();
     box.querySelector('.pill').onclick=async()=>{
       try{
         await request('friends',{action:'accept',invite});
         input.value='';box.closest('dialog').close();refresh();toast(update?'note updated':'friend added');
       }catch(err){box.querySelector('.error').textContent=err.message}
     };
   }catch(err){toast(err.message)}
 };
}
