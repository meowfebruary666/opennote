export function displayName(value){
 const name=value.trim().toLowerCase();
 if(name.length>24||!/^[\p{L}\p{N} .’'_-]*$/u.test(name)){
   throw Error('use up to 24 letters, numbers, spaces or simple punctuation.');
 }
 return name;
}

export function signupName(form,initial){
 const label=document.createElement('label');
 label.textContent='display name (optional)';
 const input=document.createElement('input');
 input.name='display';
 input.maxLength=24;
 input.autocomplete='nickname';
 input.autocapitalize='off';
 input.placeholder='defaults to your username';
 input.value=initial;
 label.append(input);
 form.elements.name.closest('label').after(label);
}

export function guestName(section,initial,save){
 const form=document.createElement('form');
 form.innerHTML='<label class="display">display name<input id="display" maxlength="24" autocomplete="nickname" autocapitalize="off" placeholder="your name"><small>saved on this device</small></label><p class="error" role="alert"></p><button class="pill">save name</button>';
 const input=form.querySelector('input');
 input.value=initial;
 form.onsubmit=async e=>{
   e.preventDefault();
   try{await save(displayName(input.value))}
   catch(error){form.querySelector('.error').textContent=error.message}
 };
 section.append(form);
}
