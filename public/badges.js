import {icon} from './icons.js';

export function badges(profile,track,imports){
 const row=document.createElement('div');
 row.className='badges';
 row.setAttribute('aria-label','profile badges');
 const items=[
   ['owner','crown',profile.role==='owner','account owner'],
   ['admin','star',profile.role==='admin','badge administrator'],
   ['member','profile',true,'signed in to opennote'],
   ['verified','check',!!profile.verifiedEmail,'email verified'],
   ['listener','sound',!!track,'picked a song for a note'],
   ['writer','music',!!profile.noteText,'added text to a note'],
   ['collector','plus',imports>0,'imported music on this device']
 ];
 for(const [name,symbol,earned,reason] of items){
   if(!earned)continue;
   const badge=document.createElement('span');
   badge.innerHTML=icon(symbol);
   badge.className='badge-'+name;
   badge.title=reason;
   badge.append(name);
   row.append(badge);
 }
 for(const {symbol,label} of profile.badges||[]){
   if(!symbols.includes(symbol))continue;
   const badge=document.createElement('span');
   badge.className='badge-custom';badge.innerHTML=icon(symbol);badge.append(label);
   row.append(badge);
 }
 return row;
}

export const symbols=['star','heart','bolt','moon','disc','wave','diamond','music'];
export function badgeLabel(value){
 const label=value.trim().toLowerCase();
 if(!/^[a-z0-9][a-z0-9 -]{0,23}$/.test(label)||/\b(owner|admin|verified|member|writer|listener|collector|staff|official)\b/.test(label)){
   throw Error('choose a custom name using up to 24 letters, numbers, spaces or hyphens.');
 }
 return label;
}
export function marks(target,badges=[]){
 for(const {symbol,label} of badges){
   if(!symbols.includes(symbol))continue;
   const mark=document.createElement('span');
   mark.className='badgeMark';mark.title=label;
   mark.setAttribute('role','img');mark.setAttribute('aria-label',label);
   mark.innerHTML=icon(symbol);target.append(mark);
 }
}
export function badgeEditor(section,p,modal,local,apply){
 if(!['owner','admin'].includes(p.role))return;
 const open=document.createElement('button');open.className='option taste';
 open.innerHTML='<span>manage badges<small>create and award a badge'+(local?' on this device':'')+'</small></span>'+icon('plus');
 section.append(open);
 open.onclick=()=>{
   modal('<h2>manage badges</h2><form><label>username<input name="recipient" autocapitalize="off" maxlength="21" required></label><label>badge name<input name="label" placeholder="early listener" required maxlength="24"></label><div class="symbols" role="group" aria-label="badge icon"></div><p>use the same name to change the icon or remove a badge. up to 8 per profile.</p><p class="error" role="alert"></p><div class="adminActions"><button class="pill" value="award">award badge</button><button class="danger" value="remove">remove</button></div></form>');
   const form=document.querySelector('#content form');
   form.elements.recipient.value='@'+p.name;
   let symbol=symbols[0];
   for(const name of symbols){
     const choice=document.createElement('button');
     choice.type='button';choice.innerHTML=icon(name);
     choice.setAttribute('aria-label',name);
     choice.setAttribute('aria-pressed',String(name===symbol));
     choice.onclick=()=>{
       form.querySelector('[aria-pressed=true]').setAttribute('aria-pressed','false');
       choice.setAttribute('aria-pressed','true');symbol=name;
     };
     form.querySelector('.symbols').append(choice);
   }
   form.onsubmit=async e=>{
     e.preventDefault();
     const buttons=form.querySelectorAll('.adminActions button');
     buttons.forEach(b=>b.disabled=true);
     try{
       const name=form.elements.recipient.value.trim().replace(/^@/,'').toLowerCase();
       if(!/^[a-z0-9_]{3,20}$/.test(name))throw Error('check the username.');
       await apply({name,label:badgeLabel(form.elements.label.value),symbol,action:e.submitter?.value||'award'});
     }catch(err){form.querySelector('.error').textContent=err.message}
     finally{buttons.forEach(b=>b.disabled=false)}
   };
 };
}
