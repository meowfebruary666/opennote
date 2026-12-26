const normalize=s=>(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

export function isCastSong(track){
 if(track.episode)return false;
 if(track.appleId===1595627559||track.id==='apple-1595627559')return true;
 return /^jack caunter(?: (?:feat |ft |featuring |and |x )?roastfellow)?$/.test(normalize(track.artist))&&
   /^sponge ?bob patrick(?: squidward sandy)?(?: (?:feat |ft |featuring )?roastfellow)?$/.test(normalize(track.title));
}

// Horizontal focal points keep faces in view on portrait screens.
const pictures={
 spongebob:['spongebob',51],patrick:['patrick',48],squidward:['squidward',52],
 sandy:['sandy',42],krabs:['mr. krabs',47],plankton:['plankton',49],
 gary:['gary',53],puff:['mrs. puff',42],karen:['karen',54],
 pearl:['pearl',48],larry:['larry',50],neptune:['king neptune',49]
};
const pairs=new Map([
 ['sponge bob','spongebob'],['mr krabs','krabs'],['mister krabs','krabs'],
 ['mrs puff','puff'],['ms puff','puff'],['miss puff','puff'],['king neptune','neptune'],
 ['patrick star','patrick'],['sandy cheeks','sandy'],['pearl krabs','pearl'],
 ['squidward tentacles','squidward'],['spongebob squarepants','spongebob']
]);

// Use the word timestamps after preview alignment and any manual timing edits.
// Until word sync is ready, treat multi-word names as one unit within the line.
export function pictureCues(line,next){
 if(!line)return [];
 const words=line.words?.length?line.words:[{value:line.text}];
 const tokens=words.flatMap(w=>normalize(w.value).split(' ').filter(Boolean)
   .map((text,i)=>({text,at:i?undefined:w.at})));
 const units=[];
 for(let i=0;i<tokens.length;i++){
   const {text,at}=tokens[i];
   const pair=pairs.get(text+' '+tokens[i+1]?.text);
   if(pair)i++;
   units.push({name:pair||text,at});
 }
 const start=line.time??0;
 const end=line.end??line.words?.at(-1)?.end??next??start+units.length;
 const span=Math.max(0,Math.min(end-start,Math.max(4,units.length*1.5)));
 return units.flatMap(({name,at},i)=>Object.hasOwn(pictures,name)?
   [{name,at:at??start+span*i/units.length}]:[]);
}

export function castPhotos(player){
 const panel=document.createElement('div');
 panel.className='castPhoto';
 const images=new Map();
 for(const [key,[name,focus]] of Object.entries(pictures)){
   const image=new Image();
   image.alt=name;
   image.style.objectPosition=focus+'% 50%';
   image.src='covers/cast/'+key+'.png';
   images.set(key,image);
 }
 player.classList.remove('noArtwork','lightCover');
 player.dataset.layout='cast';
 player.querySelector('#sleeve').after(panel);
 let previous,shown,cues=[];
 function show(lines,length,time){
   if(lines!==previous){
     previous=lines;
     cues=lines.flatMap((line,i)=>pictureCues(line,lines[i+1]?.time??length)).sort((a,b)=>a.at-b.at);
   }
   let low=0,high=cues.length;
   while(low<high){
     const mid=(low+high)>>>1;
     if(cues[mid].at<=time)low=mid+1;else high=mid;
   }
   const name=cues[low-1]?.name??'spongebob';
   if(name===shown)return;
   shown=name;
   const photo=images.get(name);
   panel.style.backgroundImage='url("'+photo.src+'")';
   panel.replaceChildren(photo);
 }
 function close(){
   panel.remove();
   delete player.dataset.layout;
 }
 return {show,close};
}
