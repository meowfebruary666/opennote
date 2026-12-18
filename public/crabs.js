const fold=s=>(s||'').normalize('NFD').toLowerCase().replace(/\p{M}/gu,'')
 .replace(/[^a-z0-9]+/g,' ').trim();
const phrase='remelem rakot kapnak a rakok';

export function crabLine(text){
 return fold(text)===phrase;
}

export function crabCue(track,line,next){
 if(!line||!crabLine(line.text))return null;
 const artist=fold(track.artist),title=fold(track.title);
 if(![1770405721,1763254026].includes(track.appleId)&&
   !(artist==='lil kubik a creeper'&&/^a ferfi aki beleesett az arokba(?: feat |$)/.test(title)))return null;
 const index=line.words?.findIndex(w=>fold(w.value)==='rakok')??4;
 if(index<0)return null;
 const stamp=line.words?.[index];
 const end=stamp?.end??line.end??next??line.time+3;
 const at=stamp?.at??line.time+Math.min(3,end-line.time)*.7;
 return {index,at,until:Math.min(at+.92,end)};
}

// Drive the flight from the audio clock so pauses, seeks and timing edits
// move the burst and the word together.
export function crabBurst(player){
 let layer,particles,anchor,still;
 function clear(){
   if(!layer)return;
   layer.remove();
   layer=particles=anchor=null;
 }
 function draw(cue,time,reduce){
   if(!cue||time<cue.at||time>=cue.until||!cue.word)return clear();
   if(anchor!==cue.word||still!==reduce){
     clear();
     anchor=cue.word;still=reduce;
     const rect=anchor.getBoundingClientRect(),bounds=player.getBoundingClientRect();
     const x=rect.left+rect.width/2-bounds.left;
     layer=document.createElement('div');
     layer.className='crabBurst';
     layer.setAttribute('aria-hidden','true');
     layer.style.left=x+'px';
     const bottom=reduce?anchor.closest('#lyrics').getBoundingClientRect().bottom+8:rect.bottom-4;
     layer.style.top=bottom-bounds.top+'px';
     const spread=Math.min(bounds.width*.85,bounds.height*.54,510);
     const gravity=Math.min(bounds.height*.72,590);
     particles=Array.from({length:reduce?1:16},(_,i)=>{
       const crab=document.createElement('span');
       crab.textContent='🦀';
       crab.style.fontSize=reduce?'24px':(19+i*7%17)+'px';
       layer.append(crab);
       const angle=(i/15-.5)*Math.PI*1.09;
       const speed=.62+(i*11%17)/37;
       return {crab,dx:spread*(Math.sin(angle)*speed+1.6*(.5-x/bounds.width)),
         dy:gravity*(.31+Math.cos(angle)*speed*.69),spin:(i%2?1:-1)*(110+i*17),gravity};
     });
     player.append(layer);
   }
   if(reduce)return;
   const p=(time-cue.at)/(cue.until-cue.at);
   for(const {crab,dx,dy,spin,gravity} of particles){
     const x=dx*p,y=dy*p+gravity*p*p*.42;
     const scale=Math.min(1,.22+p*9,2.6*(1-p));
     crab.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px) rotate('+spin*p+'deg) scale('+scale+')';
     crab.style.opacity=Math.min(1,(1-p)*4);
   }
 }
 return {draw,clear};
}
