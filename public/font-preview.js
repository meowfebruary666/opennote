import {fontFamilies} from './artwork.js';
import {icon} from './icons.js';

export function fontPreview(select,text,automatic){
 const preview=document.createElement('div');
 preview.className='fontPreview';
 preview.innerHTML='<button type="button" aria-label="previous font">'+icon('down')+'</button><span></span><button type="button" aria-label="next font">'+icon('down')+'</button>';
 select.closest('label').after(preview);
 const sample=preview.querySelector('span');
 function update(){
   const font=select.value===''?automatic():Number(select.value);
   sample.style.fontFamily=fontFamilies[font]+',dm,sans-serif';
   sample.textContent=text().trim().toLowerCase()||'a song for you';
 }
 for(const [i,button] of [...preview.querySelectorAll('button')].entries()){
   button.onclick=()=>{
     const count=select.options.length;
     select.selectedIndex=(select.selectedIndex+(i?1:-1)+count)%count;
     select.dispatchEvent(new Event('change',{bubbles:true}));
   };
 }
 select.addEventListener('change',update);
 update();
 return update;
}
