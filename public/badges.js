import {icon} from './icons.js';

export function badges(profile,track,imports){
 const row=document.createElement('div');
 row.className='badges';
 row.setAttribute('aria-label','profile badges');
 const items=[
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
 return row;
}
