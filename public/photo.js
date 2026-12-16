import {library} from './tracks.js';

export function face(el,name,photo){
 el.replaceChildren();
 if(typeof photo==='string'&&photo.startsWith('data:image/jpeg;base64,')){
   const img=new Image();
   img.alt='';
   img.src=photo;
   el.append(img);
 }else el.textContent=Array.from(name||'?')[0].toLowerCase();
}

export async function savedPhoto(key){
 const value=await library('get','photo:'+key).catch(()=>null);
 return typeof value==='string'?value:null;
}

export function photoPicker(section,user,modal,save){
 const initials=user.display||user.name;
 const trigger=section.querySelector('#photoButton');
 const edit=section.querySelector('#editPhoto');
 const clear=section.querySelector('#clearPhoto');
 const file=section.querySelector('#photoFile');
 function update(){
   face(trigger,initials,user.photo);
   edit.textContent=user.photo?'change photo':'add photo';
   clear.hidden=!user.photo;
 }
 update();
 async function store(photo){
   try{
     if(!trigger.isConnected)return;
     await save(photo);
     user.photo=photo;
     update();
     section.querySelector('#photoStatus').textContent=photo?'photo saved on this device.':'photo removed.';
   }catch{
     section.querySelector('#photoStatus').textContent='couldn’t save your photo. check device storage.';
   }
 }
 edit.onclick=trigger.onclick=()=>file.click();
 clear.onclick=()=>store(null);
 file.onchange=async()=>{
   const picture=file.files[0];
   file.value='';
   if(!picture)return;
   const status=section.querySelector('#photoStatus');
   if(picture.size>16*1024*1024||!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(picture.type)){
     status.textContent='choose a photo up to 16 mb.';
     return;
   }
   const img=new Image();
   const url=URL.createObjectURL(picture);
   try{
     img.src=url;
     await img.decode();
     if(!trigger.isConnected)return;
     const w=img.naturalWidth,h=img.naturalHeight;
     if(!w||!h||w*h>50000000)throw Error();
     modal('<h2>profile photo</h2><canvas id="cropPhoto" width="256" height="256" aria-label="profile photo preview"></canvas><label>zoom<input id="photoZoom" type="range" min="1" max="3" step=".05" value="1"></label><p class="hint">drag to reposition</p><button class="pill" id="savePhoto">save photo</button>');
     const canvas=document.querySelector('#cropPhoto');
     const context=canvas.getContext('2d',{alpha:false});
     const zoom=document.querySelector('#photoZoom');
     let x=w/2,y=h/2,last;
     const size=()=>Math.min(w,h)/Number(zoom.value);
     function draw(){
       const d=size();
       x=Math.max(d/2,Math.min(w-d/2,x));
       y=Math.max(d/2,Math.min(h-d/2,y));
       context.fillStyle='#242426';
       context.fillRect(0,0,256,256);
       context.drawImage(img,x-d/2,y-d/2,d,d,0,0,256,256);
     }
     draw();
     zoom.oninput=draw;
     canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);last=e};
     canvas.onpointermove=e=>{
       if(!last||!canvas.hasPointerCapture(e.pointerId))return;
       const ratio=size()/canvas.clientWidth;
       x-=(e.clientX-last.clientX)*ratio;
       y-=(e.clientY-last.clientY)*ratio;
       last=e;draw();
     };
     canvas.onlostpointercapture=()=>{last=null};
     document.querySelector('#savePhoto').onclick=async e=>{
       e.currentTarget.disabled=true;
       try{
         const photo=canvas.toDataURL('image/jpeg',.84);
         if(!photo.startsWith('data:image/jpeg;'))throw Error();
         await store(photo);
       }catch{status.textContent='couldn’t crop this photo. try a jpeg.'}
       canvas.closest('dialog')?.close();
     };
   }catch{status.textContent='couldn’t open this photo. try a jpeg or png.'}
   finally{URL.revokeObjectURL(url)}
 };
}
