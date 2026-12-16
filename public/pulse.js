// The decoder supplies 16 kHz mid/side audio. Measure changes in the centred
// voice band every 10 ms. Work in a worker so playback keeps its own clock.
const size=512,hop=160,rate=100;
const windowFn=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
const reverse=Uint16Array.from({length:size},(_,i)=>{
 let r=0;
 for(let bit=1;bit<size;bit*=2){r=2*r+(i&1);i>>=1}
 return r;
});
const cosine=windowFn.map((_,i)=>Math.cos(2*Math.PI*i/size));
const sine=windowFn.map((_,i)=>-Math.sin(2*Math.PI*i/size));
function spectrum(signal,start,re,im,out){
 for(let i=0;i<size;i++){
   re[reverse[i]]=(signal[start+i]||0)*windowFn[i];
   im[i]=0;
 }
 for(let step=1;step<size;step*=2){
   const stride=size/(2*step);
   for(let base=0;base<size;base+=2*step){
     for(let i=base,k=0;i<base+step;i++,k+=stride){
       const j=i+step;
       const real=re[j]*cosine[k]-im[j]*sine[k];
       const imag=re[j]*sine[k]+im[j]*cosine[k];
       re[j]=re[i]-real;im[j]=im[i]-imag;
       re[i]+=real;im[i]+=imag;
     }
   }
 }
 for(let k=5;k<out.length;k++)out[k]=Math.sqrt(re[k]*re[k]+im[k]*im[k]);
}
export function activity(mid,side){
 const frames=Math.ceil(mid.length/hop);
 const level=new Float32Array(frames),rise=new Float32Array(frames);
 const re=new Float32Array(size),im=new Float32Array(size);
 const center=new Float32Array(155),edges=new Float32Array(155);
 const slow=new Float32Array(155),fast=new Float32Array(155);
 let maximum=0;
 for(let f=0;f<frames;f++){
   const pos=f*hop-size/2;
   spectrum(mid,pos,re,im,center);
   if(side)spectrum(side,pos,re,im,edges);
   let energy=0,flux=0;
   for(let k=5;k<center.length;k++){
     const v=Math.log1p(Math.max(0,center[k]-.8*edges[k])*5);
     const weight=k<12 ? .55 : k>106 ? .48 : 1;
     slow[k]+=.035*(v-slow[k]);
     const excess=Math.max(0,v-.7*slow[k]);
     energy+=weight*excess;
     flux+=weight*Math.max(0,excess-fast[k]);
     fast[k]+=.5*(excess-fast[k]);
   }
   level[f]=energy;
   rise[f]=flux;
   maximum=Math.max(maximum,energy);
 }
 const strength=new Float32Array(frames);
 if(maximum<1)return {level,strength};
 for(let f=0;f<frames;f++){
   level[f]/=maximum;
   if(f<2||f>=frames-3)continue;
   const pulse=rise[f]+.45*(rise[f-1]+rise[f+1]);
   let total=0;
   for(let k=Math.max(0,f-18);k<=Math.min(frames-1,f+18);k++)total+=rise[k];
   strength[f]=Math.min(4,pulse/(.02*maximum+total/19));
 }
 return {level,strength};
}

const segmenters=new Map();
export function parts(text){
 if(/\s/u.test(text))return text.split(/\s+/);
 if(!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(text)||!Intl.Segmenter)return [text];
 if(!segmenters.has('word'))segmenters.set('word',new Intl.Segmenter(undefined,{granularity:'word'}));
 const result=[];
 for(const part of segmenters.get('word').segment(text)){
   if(part.isWordLike||!result.length)result.push(part.segment);
   else result[result.length-1]+=part.segment;
 }
 return result;
}
function units(word){
 const groups=word.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/[aeiouyаеиоуыэюяё]+/gu);
 return 1+.65*Math.min(4,Math.max(0,(groups?.length||1)-1));
}

// Constrain each path to observed attacks and the original line boundaries.
// The duration penalty favours plausible gaps, without assuming a fixed tempo.
function assign(words,start,end,features,anchors){
 const {level,strength}=features;
 const first=Math.max(0,Math.round(start*rate)),last=Math.min(level.length,Math.round(end*rate));
 const count=words.length;
 if(last-first<Math.max(9,count*5)||count>55)return;
 let peak=0;
 for(let k=first;k<last;k++)peak=Math.max(peak,level[k]);
 if(peak<.025)return;
 let a=first,b=last;
 while(a<b&&level[a]<peak*.115)a++;
 while(b>a&&level[b-1]<peak*.115)b--;
 if(b-a<count*5)return;
 if(a-first<8)a=first;
 if(last-b<10)b=last;
 const attacks=[];
 for(let k=a+4;k<b-3;k++){
   if(strength[k]<.64||level[k]<peak*.07)continue;
   if(strength[k]>=strength[k-1]&&strength[k]>strength[k+1])attacks.push(k);
 }
 if(attacks.length<count-1)return;
 const weights=words.map(units);
 // A phrase ending often sustains the last note. Give that note room
 // without dragging preceding words into the release or trailing silence.
 weights[count-1]*=Math.min(2,1+(b-a)/count/175);
 const scale=(b-a)/weights.reduce((sum,w)=>sum+w,0);
 let paths=[{cost:0,at:a}],ideal=a;
 for(let i=1;i<=count;i++){
   const duration=scale*weights[i-1];
   ideal+=duration;
   const anchor=anchors?.find(x=>x.word===i);
   const next=[];
   for(const at of i===count?[b]:attacks){
     const error=(at-ideal)/Math.max(9,scale);
     if(Math.abs(error)>2.25)continue;
     let prev=null,best=Infinity;
     for(const p of paths){
       const gap=at-p.at;
       if(gap<5)continue;
       const penalty=Math.log(gap/duration);
       const cost=p.cost+penalty*penalty*1.35;
       if(cost<best){best=cost;prev=p}
     }
     const distance=anchor?Math.min(3,Math.abs(at-anchor.at*rate)/14):0;
     if(prev)next.push({at,prev,cost:best+.52*error*error+distance-(i===count?0:.52*strength[at])});
   }
   if(!next.length)return;
   paths=next;
 }
 const times=[];
 for(let p=paths[0];p;p=p.prev)times.unshift(p.at/rate);
 return words.map((value,i)=>({value,at:times[i],end:times[i+1]}));
}

export function estimate(lines,features,duration){
 const changes=[];
 for(const [index,line] of lines.entries()){
   if(line.words||!Number.isFinite(line.time))continue;
   const start=line.time;
   const next=lines[index+1]?.time??line.end??duration;
   const end=Math.min(line.end??next,next);
   if(end<=0||start>=duration||end-start>35)continue;
   const tokens=parts(line.text);
   // A cut may start or end inside a phrase. Don't squeeze all of the
   // missing words into the audible part.
   if(start<-.18||end>duration+.18)continue;
   const stamps=assign(tokens,Math.max(0,start),Math.min(duration,end),features,line.anchors);
   if(stamps)changes.push({index,words:stamps});
 }
 return changes;
}
