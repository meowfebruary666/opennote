export function verificationForm(profile,available,request,update){
 const form=document.createElement('form');
 form.className='verifyEmail';
 const status=document.createElement('small');
 status.setAttribute('role','status');
 if(profile.verifiedEmail){
   form.innerHTML='<strong>verified email</strong><small></small><button type="button" class="text">remove email</button>';
   form.querySelector('small').textContent=profile.verifiedEmail;
   form.querySelector('button').onclick=()=>submit('email-remove',{});
 }else{
   form.innerHTML='<label>verify email<input type="email" placeholder="email address" maxlength="254" autocomplete="email" required></label><div class="actions"><button class="pill">send code</button><button type="button" class="text">enter code</button></div>';
   const email=form.querySelector('input');
   email.value=profile.email||'';
   form.onsubmit=e=>{e.preventDefault();submit('email-send',{email:email.value.trim()})};
   form.querySelector('.text').onclick=()=>codeEntry(false);
   status.textContent=available?'a one-time code verifies this email. updates stay optional.':'email delivery is waiting for the server’s sender configuration.';
   if(!available)for(const el of form.elements)el.disabled=true;
 }
 form.append(status);
 function codeEntry(sent){
   form.innerHTML='<label>verification code<input inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" required maxlength="8" placeholder="8 digits"></label><div class="actions"><button class="pill">verify</button><button type="button" class="text">start over</button></div>';
   form.append(status);
   status.textContent=sent?'code sent. it expires in 10 minutes.':'enter the code from your latest email.';
   const input=form.querySelector('input');
   form.onsubmit=e=>{e.preventDefault();submit('email-confirm',{code:input.value})};
   form.querySelector('.text').onclick=()=>form.replaceWith(verificationForm(profile,available,request,update));
   input.focus();
 }
 async function submit(route,data){
   const controls=Array.from(form.elements);
   for(const el of controls)el.disabled=true;
   status.textContent='please wait…';
   try{
     const result=await request(route,data);
     if(!form.isConnected)return;
     if(result.sent)codeEntry(true);
     else update(result.verifiedEmail);
   }catch(error){status.textContent=error.message}
   finally{for(const el of controls)el.disabled=false}
 }
 return form;
}
