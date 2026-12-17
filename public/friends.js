export function mobileFriends(section,request,modal,refresh,toast,hasNote){
 const panel=document.createElement('section');
 panel.id='friends';
 panel.innerHTML='<h2>friends</h2><form class="invite"><input id="friend" placeholder="paste a friend invite" aria-label="friend invite" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="2400" required><button class="pill">add friend</button></form><button class="text" id="inviteFriend">create my invite</button><p class="hint">exchange invites to see each other here. send a new invite to update a shared note.</p><div id="connections"></div>';
 section.append(panel);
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
     const {name,update}=await request('friends',{action:'preview',invite});
     modal('<h2></h2><p>only accept invites from people you know. names are local to each device. your own note stays private.</p><div class="actions"><button class="pill">accept</button><button>cancel</button></div><p class="error"></p>');
     const box=document.querySelector('#content');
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
