import {isCastSong} from './cast.js';
import {crop} from './vendor/crop.js';

export const lettering=['dm serif display','cormorant garamond','fraunces','barlow condensed','manrope','caveat','fredoka',
 'playfair display','space grotesk','outfit','dancing script','syne',
 'literata','exo 2','rubik','lora','bitter',
 'figtree','sora','crimson pro','yanone kaffeesatz','urbanist',
 'teko','vollkorn','josefin sans','unbounded','plus jakarta sans',
 'libre franklin','archivo narrow','raleway',
 'abril fatface','alfa slab one','audiowide','balsamiq sans','bree serif',
 'caveat brush','chakra petch','comfortaa','dosis','ibm plex mono',
 'lobster','pacifico','patrick hand','quicksand','righteous',
 'saira condensed','shantell sans','space mono','spectral','yeseva one'];
export const fontScenes=[0,1,2,3,4,5,6,2,3,4,5,3,1,3,2,0,0,4,4,1,3,2,3,5,5,2,4,0,3,1,
 0,3,3,5,0,5,3,2,4,4,5,5,5,4,2,3,5,4,1,0];
const aliases=['dmserifdisplay','cormorant','fraunces','barlowcondensed','manrope','caveat','fred'];
export const fontFamilies=lettering.map((name,i)=>aliases[i]||name.replaceAll(' ','-'));
const clamp=(x,low,high)=>Math.min(high,Math.max(low,x));

export function readTags(file){
 if(!file||file.size>40*1024*1024)return Promise.resolve({});
 return new Promise(resolve=>{
  let worker,timeout;
  function finish(data){
   clearTimeout(timeout);worker?.terminate();resolve(data);
  }
  try{
   worker=new Worker(new URL('./vendor/tags.js',import.meta.url),{type:'module'});
   worker.onmessage=e=>finish(e.data);
   worker.onerror=()=>finish({});
   timeout=setTimeout(()=>finish({}),5000);
   worker.postMessage(file);
  }catch{finish({})}
 });
}
function inspectPalette(canvas){
 const {width:w,height:h}=canvas;
 const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
 let lum=0,lum2=0,sat=0,warm=0,pink=0,green=0,structure=0,n=0;
 for(let i=0;i<pixels.length;i+=16){
  const r=pixels[i]/255,g=pixels[i+1]/255,b=pixels[i+2]/255;
  const light=.2126*r+.7152*g+.0722*b;
  lum+=light;lum2+=light*light;sat+=Math.max(r,g,b)-Math.min(r,g,b);
  pink+=Math.max(0,Math.min(r-g,b-g)*1.5);
  green+=Math.max(0,g-(r+b)/2);
  warm+=r-b;
  if(i>=16)structure+=Math.abs(g-pixels[i-15]/255);
  n++;
 }
 return {light:lum/n,contrast:Math.sqrt(Math.max(0,lum2/n-(lum/n)**2)),sat:sat/n,warm:warm/n,pink:pink/n,green:green/n,structure:structure/n};
}
// Keep each featured song's typeface when the same recording is imported.
const featuredFonts=new Map([
 ['kanye west/good morning',6],['tame impala/new person, same old mistakes',2],
 ['radiohead/all i need',3],['radiohead/exit music (for a film)',4],['radiohead/exit music',4],
 ['coldplay/yellow',1],['daft punk/get lucky',5]
]);
function songKey(track){
 const normalize=value=>value.trim().toLowerCase().replace(/\s+/g,' ');
 return normalize(track.artist||'local music')+'/'+normalize(track.title||'');
}
export function songFont(track){
 if(track.fixedFont)return track.font;
 if(isCastSong(track))return 33;
 const key=songKey(track);
 if(/^daft punk(, .*?)?\/get lucky( \(feat\..*)?$/.test(key))return 5;
 return featuredFonts.get(key);
}
function songSeed(key){
 let seed=2166136261;
 for(const c of key)seed=Math.imul(seed^c.codePointAt(0),16777619);
 return seed>>>0;
}
function recordingKey(track){
 const value=track.appleId?'apple-'+track.appleId:track.id||songKey(track);
 return songSeed(value).toString(36)+'-'+songSeed(value+'|'+value.length).toString(36);
}
export function variation(track){
 const seed=songSeed(recordingKey(track));
 return {weight:seed%151-75,spacing:((seed>>>8)%361-180)/10000,
   words:((seed>>>17)%661-330)/10000,leading:((seed>>>23)%79-39)/1000};
}
const reserved=new Set(featuredFonts.values());
const pool=lettering.map((_,i)=>i).filter(i=>!reserved.has(i));
const assignments=new Map(),overrides=new Map();
let storageKey;
export function loadLettering(owner){
 storageKey='opennote-fonts-'+owner;
 assignments.clear();overrides.clear();
 try{
   const state=JSON.parse(localStorage.getItem(storageKey)||'{}');
   for(const [key,font] of state.auto||[])if(pool.includes(font))assignments.set(key,font);
   for(const [key,font] of state.manual||[])if(Number.isInteger(font)&&lettering[font])overrides.set(key,font);
 }catch{}
}
function persist(){
 if(!storageKey)return;
 try{localStorage.setItem(storageKey,JSON.stringify({auto:[...assignments],manual:[...overrides]}))}catch{}
}
function remember(key,font){
 assignments.set(key,font);
 if(assignments.size>5000)assignments.delete(assignments.keys().next().value);
 persist();
}
export function preferredFont(track){
 return overrides.get(recordingKey(track));
}
export function setFont(track,font){
 const key=recordingKey(track);
 if(font==null)overrides.delete(key);
 else if(Number.isInteger(font)&&lettering[font])overrides.set(key,font);
 persist();
}
export function matchFont(track,commit=false){
 const chosen=songFont(track);
 if(chosen!==undefined)return chosen;
 const key=recordingKey(track);
 if(assignments.has(key))return assignments.get(key);
 if(track.fontVersion===1&&pool.includes(track.font)){
   if(commit)remember(key,track.font);
   return track.font;
 }
 const {palette={},bpm=90,genre=''}=track;
 const {light=.5,contrast=.2,sat=.15,warm=0,pink=0,green=0,structure=.1}=palette;
 const tempo=clamp((bpm-90)/45,-1,1);
 const weights=[
  warm*2+contrast+.4-tempo*.3,
  (.6-light)*1.5-tempo*.7+(.25-sat),
  pink*4+light*.8+warm*.3,
  tempo*.95+structure+contrast+(.38-light)*.7+sat*.6,
  .52-warm*.9-structure*.3-tempo*.25,
  green*4+structure*.7+warm*.3+.12
 ];
 [/soul|jazz|r&b/,/classical|piano|blues/,/pop|disco/,/hip.?hop|rock|techno|metal|rap|punk/,/chill|ambient|electronic/,/folk|acoustic|country/]
 .forEach((re,i)=>{if(re.test(genre.toLowerCase()))weights[i]+=.65});
 // Prefer unused families, then score the least-used set by mood.
 const counts=lettering.map(()=>0);
 for(const font of assignments.values())counts[font]++;
 const least=Math.min(...pool.map(i=>counts[i]));
 let seed=songSeed(key);
 let best=-Infinity,choice;
 for(const i of pool){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   if(counts[i]!==least)continue;
   const score=weights[fontScenes[i]]+.45*seed/4294967296;
   if(score>best){best=score;choice=i}
 }
 if(commit)remember(key,choice);
 return choice;
}

export async function inspectCover(blob){
 if(!blob||blob.size>12*1024*1024)throw Error('choose a cover under 12 mb.');
 const data=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 const magic=String.fromCharCode(...data);
 const type=data[0]===255&&data[1]===216?'jpeg':magic.slice(1,4)==='PNG'?'png':magic.slice(8,12)==='WEBP'?'webp':'';
 if(!type)throw Error('choose a jpeg, png or webp cover.');
 const cover=blob.slice(0,blob.size,'image/'+type);
 const src=URL.createObjectURL(cover), image=new Image();
 try{
  image.src=src;await image.decode();
  if(image.naturalWidth*image.naturalHeight>32000000)throw Error('choose an image under 32 megapixels.');
  const sample=document.createElement('canvas'),scale=240/Math.max(image.naturalWidth,image.naturalHeight);
  sample.width=Math.max(1,Math.round(image.naturalWidth*scale));
  sample.height=Math.max(1,Math.round(image.naturalHeight*scale));
  sample.getContext('2d').drawImage(image,0,0,sample.width,sample.height);
  const palette=inspectPalette(sample);
  let focus=[.5,.5];
  try{
   const {topCrop:r}=await crop(sample,{width:64,height:64,minScale:.42,maxScale:.62,step:5});
   if(r?.width)focus=[(r.x+r.width/2)/sample.width,(r.y+r.height/2)/sample.height];
  }catch{/* Very small or extreme aspect ratios use a centered crop. */}
  return {cover,palette,focus};
 }finally{URL.revokeObjectURL(src)}
}

export function assignImage(image,art){
 if(image._url)URL.revokeObjectURL(image._url);
 image._url=art instanceof Blob?URL.createObjectURL(art):null;
 if(art)image.src=image._url||art;
 else image.removeAttribute('src');
 image.hidden=!art;
}
export function thumbnail(container,track){
 const img=new Image();
 img.alt='';img.loading='lazy';
 assignImage(img,track.thumb||track.cover);
 container.prepend(img);
}
// Crop at most a fifth of an uncurated sleeve. A focal point chosen in
// the editor or a purpose-built composition can explicitly opt into fill.
function shouldCenter(w,h,ratio,layout){
 if(layout==='centered')return true;
 if(layout==='currents'||layout==='photo'||(layout==='sky'&&w<h&&ratio<.9))return false;
 const scale=ratio*h/w;
 return Math.min(scale,1/scale)<.8;
}
export function framing(w,h,ratio,focus,layout){
 if(shouldCenter(w,h,ratio,layout)){
   const width=Math.min(w,h*ratio),height=width/ratio;
   return {centered:true,width,height,left:(w-width)/2,top:(h-height)/2};
 }
 const [fx,fy]=focus;
 const zoom=layout==='currents'?1.09:1;
 const height=Math.ceil(Math.max(h,w/ratio)*zoom);
 const width=Math.ceil(height*ratio);
 return {
   width,height,
   left:Math.round(clamp(w*.5-fx*width,w-width,0)),
   top:Math.round(clamp(h*(layout==='photo' ? .5 : .54)-fy*height,h-height,0))
 };
}

// Sample contrast under the lyric area.
function contrast(img,rect,w,h,onPalette){
 const sample=document.createElement('canvas');
 sample.width=sample.height=64;
 const ctx=sample.getContext('2d',{willReadFrequently:true});
 if(onPalette){
   ctx.drawImage(img,0,0,64,64);
   onPalette(inspectPalette(sample));
 }
 const {left,top,width,height}=rect;
 ctx.drawImage(img,64*(left/w-.27)/.72,64*(top/h-.04)/.21,64*width/w/.72,64*height/h/.21);
 return inspectPalette(sample).light>.68;
}

// Some sleeves have key subjects on both edges. Compose these editions at
// display resolution so the artwork can respond to different phone sizes.
function portraitScene(stage,img,w,h){
 const scale=Math.min(devicePixelRatio,2,2048/h);
 const W=stage.width=Math.round(w*scale),H=stage.height=Math.round(h*scale);
 const ctx=stage.getContext('2d');
 const sw=img.naturalWidth,sh=img.naturalHeight;
 ctx.imageSmoothingQuality='high';
 // Fit the two diagonal subjects, then carry the sky and foreground
 // through the safe areas. No part of the second illustration is lost.
 const ih=Math.round(W*sh/sw);
 if(ih>=H)return;
 const y=Math.round((H-ih)*.52);
 ctx.drawImage(img,0,0,sw,sh*.025,0,0,W,y+1);
 ctx.drawImage(img,0,sh*.976,sw,sh*.024,0,y+ih-1,W,H-y-ih+1);
 ctx.drawImage(img,0,y,W,ih);
 const fade=[y/H,(y+.09*W)/H,(y+ih-.12*W)/H,(y+ih)/H];
 // Add depth of field behind the captions without leaving a hard edge.
 let soft=stage;
 const minWidth=9;
 while(soft.width>minWidth){
  const next=document.createElement('canvas');
  next.width=Math.max(minWidth,Math.round(soft.width/2));
  next.height=Math.round(H*next.width/W);
  next.getContext('2d').drawImage(soft,0,0,next.width,next.height);
  soft=next;
 }
 const mask=ctx.createLinearGradient(0,0,0,H);
 fade.forEach((y,i)=>mask.addColorStop(clamp(y,0,1),i===0||i===3?'transparent':'black'));
 ctx.globalCompositeOperation='destination-in';ctx.fillStyle=mask;ctx.fillRect(0,0,W,H);
 ctx.globalCompositeOperation='destination-over';ctx.imageSmoothingQuality='low';ctx.drawImage(soft,0,0,W,H);
 img.style.visibility='hidden';
 stage.hidden=false;
}

// Scan along the axis that would be clipped. Find the window retaining
// the most visible edges, including a safety margin for the breathing motion.
// Blank borders are expendable. Lettering or subjects near both edges aren't.
export function safeFocus(data,width,height,fraction,horizontal){
 const size=horizontal?width:height, span=Math.floor(size*fraction);
 if(span<12)return null;
 const energy=new Float64Array(size);
 let opaque=true;
 for(let y=1;y<height;y++)for(let x=1;x<width;x++){
   const k=4*(y*width+x);
   if(data[k+3]<255)opaque=false;
   let delta=0;
   for(let c=k;c<k+3;c++){
     delta=Math.max(delta,Math.abs(data[c]-data[c-4]),Math.abs(data[c]-data[c-width*4]));
   }
   // Emphasize outlines over film grain or compression noise.
   energy[horizontal?x:y]+=Math.max(0,delta-10)**2;
 }
 const mean=energy.reduce((a,b)=>a+b,0)/size;
 if(!mean)return opaque?[.5,.5]:null;
 // Remove only a limited amount of texture common to the whole sleeve.
 // A densely patterned image should still resist a deep crop.
 const baseline=Math.min(mean*.4,energy.slice().sort()[Math.floor(size*.3)]);
 const sums=new Float64Array(size+1);
 for(let i=0;i<size;i++)sums[i+1]=sums[i]+Math.max(0,energy[i]-baseline);
 const total=sums[size];
 const pad=Math.ceil(span*.035);
 let retained=-1,center=.5;
 for(let i=0;i+span<=size;i++){
   const score=sums[i+span-(i+span<size?pad:0)]-sums[i+(i?pad:0)];
   const focus=(i+span/2)/size;
   if(score>retained||(score===retained&&Math.abs(focus-.5)<Math.abs(center-.5))){
     retained=score;center=focus;
   }
 }
 const required=fraction>=.8?.85:.92;
 if(retained<total*required)return null;
 return horizontal?[center,.5]:[.5,center];
}
function automaticFrame(img,w,h){
 const sw=img.naturalWidth,sh=img.naturalHeight;
 const scale=Math.min(1,240/Math.max(sw,sh));
 const ratio=sw/sh,screen=w/h;
 const fraction=Math.min(screen/ratio,ratio/screen);
 if(fraction>=.95)return [.5,.5];
 if(Math.min(sw,sh)<180||Math.max(w/sw,h/sh)>2.5)return null;
 const sample=document.createElement('canvas');
 sample.width=Math.max(1,Math.round(sw*scale));
 sample.height=Math.max(1,Math.round(sh*scale));
 const ctx=sample.getContext('2d');
 ctx.drawImage(img,0,0,sample.width,sample.height);
 const {data}=ctx.getImageData(0,0,sample.width,sample.height);
 return safeFocus(data,sample.width,sample.height,fraction,ratio>screen);
}

// Extend edge pixels to avoid repeating faces or lettering.
function backdrop(canvas,img,w,h,rect,onPalette){
 const longest=Math.max(w,h);
 const factor=Math.min(1,720/longest);
 const cw=canvas.width=Math.ceil(w*factor),ch=canvas.height=Math.ceil(h*factor);
 const ctx=canvas.getContext('2d');
 const pyramid=[];
 const mini=document.createElement('canvas'),mc=mini.getContext('2d',{willReadFrequently:true});
 for(let size=256;size>=2;size/=2){
   mini.width=mini.height=size;
   mc.imageSmoothingQuality='high';
   mc.fillStyle='#242327';mc.fillRect(0,0,size,size);
   mc.drawImage(img,0,0,size,size);
   if(size===64)onPalette?.(inspectPalette(mini));
   pyramid.push({size,data:mc.getImageData(0,0,size,size).data});
 }
 function sample(layer,x,y,k){
   const {size,data}=pyramid[layer];
   const u=clamp(x*size-.5,0,size-1.001),v=clamp(y*size-.5,0,size-1.001);
   const a=u|0,b=v|0,du=u-a,dv=v-b;
   const index=4*(b*size+a)+k,below=index+4*size;
   return (data[index]*(1-du)+data[index+4]*du)*(1-dv)
         +(data[below]*(1-du)+data[below+4]*du)*dv;
 }
 const bright=sample(6,.5,0,0)*.24+sample(6,.5,0,1)*.68+sample(6,.5,0,2)*.08;
 if(rect.left<=0&&rect.top<=0&&rect.width+rect.left>=w&&rect.height+rect.top>=h){
   img.style.maskImage=img.style.webkitMaskImage='none';
   return bright>174;
 }
 const buf=ctx.createImageData(cw,ch);
 const {left,top,width,height}=rect;
 const minSide=Math.min(width,height);
 // On text-heavy sleeves the glyphs can run right up to the edge.
 // Detect strong contrast there and switch to a very short inside fade.
 function edgeDetail(start){
   const {data,size}=pyramid[0];
   let delta=0;
   for(let j=start;j<start+12;j++){
     for(let i=2;i<size;i++){
       const n=(j*size+i)*4;
       delta+=Math.abs(data[n]-data[n-8])+Math.abs(data[n+1]-data[n-7])+Math.abs(data[n+2]-data[n-6]);
     }
   }
   return delta/(12*254*3);
 }
 const detailed=edgeDetail(0)>13||edgeDetail(244)>13;
 const pad=(detailed ? .025 : width/height<.78 ? .095 : .135)*minSide;
 const softTop=top>0, softBottom=top+height<h,softLeft=left>0,softRight=left+width<w;
 for(let j=0;j<ch;j++){
   const y=(j+.5)*h/ch;
   const dy=Math.max(softTop?top-y:-Infinity,softBottom?y-top-height:-Infinity);
   for(let i=0;i<cw;i++){
     const x=(i+.5)*w/cw;
     const dx=Math.max(softLeft?left-x:-Infinity,softRight?x-left-width:-Infinity);
     const dist=Math.max(dx,dy);
     if(dist < -pad)continue;
     // Increase blur with distance from the cover edge.
     const edge=clamp((dist+pad)/minSide,0,.8);
     const outside=Math.max(0,dist/minSide);
     const softness=detailed ? Math.min(1,edge/.03)*3.7+outside*12 : Math.log2(1+edge*edge*235+outside*65);
     const blur=clamp(softness,0,6.99);
     const level=Math.floor(blur),mix=blur-level;
     const inset=detailed ? clamp(edge*1.2,0,.115) : 0;
     const u=clamp((x-left)/width,inset,1-inset),v=clamp((y-top)/height,inset,1-inset);
     const d=(j*cw+i)*4;
     for(let k=0;k<3;k++){
       buf.data[d+k]=sample(level,u,v,k)*(1-mix)+sample(level+1,u,v,k)*mix;
     }
     buf.data[d+3]=255;
   }
 }
 ctx.putImageData(buf,0,0);
 const edges=[softTop,softBottom,softLeft,softRight];
 const fades=['bottom','top','right','left'].map((side,i)=>edges[i]?
   'linear-gradient(to '+side+',transparent, black '+(pad*.97)+'px)':'').filter(Boolean);
 img.style.maskImage=fades.join(',')||'none';
 img.style.maskComposite='intersect';
 img.style.webkitMaskImage=img.style.maskImage;
 if(!CSS.supports('mask-composite','intersect'))img.style.webkitMaskComposite='source-in';
 return bright>174;
}

export function showArt(img,track,audio,reduce,onPalette){
 const sleeve=img.parentElement, panel=sleeve.parentElement;
 const variant=!track.manualFocus&&track.layout!=='centered'&&track.portrait&&panel.clientHeight>panel.clientWidth;
 const sources=[...new Set([variant&&track.portrait,track.cover,track.backupCover,track.thumb].filter(Boolean))];
 const art=sources[0];
 panel.classList.toggle('noArtwork',!art);
 panel.classList.remove('lightCover');
 sleeve.style.opacity='0';
 if(!art)return ()=>{};
 let frame,last=-1,alive=true;
 const stage=sleeve.querySelector('canvas');
 function layout(){
   if(!alive||!img.naturalWidth)return;
   const w=panel.clientWidth,h=panel.clientHeight;
   const ratio=img.naturalWidth/img.naturalHeight;
   let mode=track.manualFocus?'photo':track.layout;
   let focus=track.focus||[.5,.5];
   if(mode==='currents'&&w>h)mode='centered';
   if(!mode||(mode==='sky'&&!(w<h&&ratio<.9))){
     let safe=null;
     try{safe=automaticFrame(img,w,h)}catch{
       // WebKit can block pixel reads even for a bundled portrait.
       if(variant&&source===track.portrait&&!shouldCenter(w,h,ratio))safe=focus;
     }
     if(!safe&&variant&&source===track.portrait&&track.cover&&source!==track.cover){
       // A tall frame that still won't fit is less useful than the original.
       retry=null;load();return;
     }
     mode=safe?'photo':'centered';
     if(safe)focus=safe;
   }
   if(!alive)return;
   const rect=framing(w,h,ratio,focus,mode);
   panel.dataset.layout=rect.centered?'centered':mode==='photo'?'full':mode;
   img.style.visibility='';
   img.style.maskImage=img.style.webkitMaskImage='none';
   stage.hidden=true;
   const {left,top,width,height}=rect;
   Object.assign(img.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
   // WebKit can display an image even when it disallows pixel reads.
   // Keep the original visible if a canvas or palette operation fails.
   try{
     if(rect.centered){
       const light=backdrop(stage,img,w,h,rect,onPalette);
       panel.classList.toggle('lightCover',light);
       stage.hidden=false;
     }else{
       const light=contrast(img,rect,w,h,onPalette);
       panel.classList.toggle('lightCover',light&&mode!=='currents'&&mode!=='sky');
       if(mode==='sky'&&w<h)portraitScene(stage,img,w,h);
     }
   }catch{
     stage.hidden=true;
     onPalette?.({});
     img.style.visibility='visible';
     img.style.maskImage=img.style.webkitMaskImage='none';
   }
   sleeve.style.transformOrigin=(left+focus[0]*width)+'px '+(top+focus[1]*height)+'px';
   sleeve.style.transform='none';
   sleeve.style.opacity='1';
   if(!reduce&&!rect.centered)frame=requestAnimationFrame(move);
 }
 function move(){
   const t=audio.currentTime;
   if(!alive)return;
   if(Math.abs(last-t)>.025){
     const beat=t*track.bpm/60;
     const bass=(1-beat%1)**3;
     const lift=(1-Math.cos(beat*Math.PI/16))*.011;
     sleeve.style.transform='scale('+(1+lift+bass*.002)+')';
     last=t;
   }
   frame=requestAnimationFrame(move);
 }
 img.onload=layout;
 let retry,source;
 function load(){
   if(!alive)return;
   if(!retry&&!sources.length){panel.classList.add('noArtwork');onPalette?.({});return}
   const next=source=retry||sources.shift();
   if(!retry&&typeof next==='string'&&next.startsWith('https://')){
     img.crossOrigin='anonymous';
     retry=next;
   }else{
     // Retry a CDN image without CORS. This still permits normal display.
     img.removeAttribute('crossorigin');
     retry=null;
   }
   assignImage(img,next);
 }
 img.onerror=load;
 load();
 return ()=>{alive=false;cancelAnimationFrame(frame);img.onload=img.onerror=null;assignImage(img,null)};
}
