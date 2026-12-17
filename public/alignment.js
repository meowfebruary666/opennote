// Recognition supplies positions only. Display the provider's text, never
// substitute the recognizer's guesses for the lyrics.
const normalize=s=>s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
function heardWords(tokens){
 const words=[];
 for(const [at,end,text,confidence] of tokens){
   if(!Number.isFinite(at)||at<0||at>=30||end<at)continue;
   const key=normalize(text);
   if(!key)continue;
   if(words.length&&!/^\s/.test(text)){
     words.at(-1).key+=key;
     words.at(-1).end=end;
   }else words.push({key,at,end,confidence});
 }
 return words;
}
function scriptWords(lines,timed){
 const words=[];
 for(const [index,line] of lines.entries()){
   const parts=line.text.split(/\s+/).map(normalize).filter(Boolean);
   const length=timed?Math.min(lines[index+1]?.time-line.time||6,parts.length*1.35):0;
   for(const [i,key] of parts.entries()){
     const at=timed?(line.words?.[i]?.at??line.time+i*length/parts.length):0;
     words.push({index,i,key,at});
   }
 }
 return words;
}

// Local sequence alignment tolerates missed words and backing vocals. Compare
// separate occurrences so a repeated chorus cannot decide the start by itself.
export function matchPreview(lines,timed,tokens){
 if(!tokens?.length||tokens.length>600)return null;
 const heard=heardWords(tokens),script=scriptWords(lines,timed);
 if(heard.length<5||!script.length||script.length>12000)return null;
 const width=heard.length+1;
 const scores=new Int16Array((script.length+1)*width);
 const ends=[];
 for(let j=1;j<=script.length;j++){
   let best=0;
   for(let i=1;i<width;i++){
     const k=j*width+i,word=heard[i-1].key;
     const hit=word===script[j-1].key;
     scores[k]=Math.max(0,scores[k-1]-2,scores[k-width]-2,
       scores[k-width-1]+(hit?Math.min(6,word.length+1):-3));
     if(hit&&scores[k]>scores[best])best=k;
   }
   if(scores[best]>=16)ends.push(best);
 }
 let winner=null;
 for(let k of ends.sort((a,b)=>scores[b]-scores[a]).slice(0,120)){
   const score=scores[k];
   if(winner&&score<winner.score*.84)break;
   let pairs=[];
   while(scores[k]){
     if(scores[k]===scores[k-1]-2){k--;continue}
     if(scores[k]===scores[k-width]-2){k-=width;continue}
     const word=script[Math.floor(k/width)-1],sample=heard[k%width-1];
     if(word.key===sample.key)pairs.push({...word,t:sample.at,end:sample.end,confidence:sample.confidence,diff:word.at-sample.at});
     k-=width+1;
   }
   pairs.reverse();
   if(pairs.length<5)continue;
   let offset=null;
   if(timed){
     const center=median(pairs.map(p=>p.diff));
     pairs=pairs.filter(p=>Math.abs(p.diff-center)<=1.65);
     if(pairs.length<5)continue;
     // Prefer the starts of lines over interpolated positions inside them.
     const starts=pairs.filter(p=>p.i===0);
     offset=median((starts.length>=3?starts:pairs).map(p=>p.diff));
     if(offset< -1.5)continue;
     offset=Math.max(0,Math.round(offset*100)/100);
   }
   const rows=new Set(pairs.map(p=>p.index));
   if(rows.size<2||new Set(pairs.map(p=>p.key)).size<4||
      pairs.at(-1).t-pairs[0].t<3||pairs.filter(p=>p.key.length>=3).length<3)continue;
   if(winner){
     if(timed?Math.abs(winner.offset-offset)>3:![...rows].some(i=>winner.rows.has(i)))return null;
     continue;
   }
   winner={score,offset,rows,pairs};
 }
 if(!winner)return null;
 const anchors=winner.pairs.filter(p=>p.confidence>=.65&&p.end>p.t&&p.end-p.t<3)
   .map(p=>({index:p.index,word:p.i,at:p.t,end:p.end}));
 if(timed)return {offset:winner.offset,anchors};
 const cues=[];
 for(const i of winner.rows){
   const hits=winner.pairs.filter(p=>p.index===i);
   if(hits.length<2)continue;
   const t=Math.max(0,hits[0].t-.32*hits[0].i);
   if(!cues.length||t>cues.at(-1)[1]+.3)cues.push([i,t]);
 }
 return cues.length>=2?{cues,anchors}:null;
}

// A long Apple recording can have several cuts with identical sample trims.
// Require independent, ordered vocal evidence and reject repeated choruses.
export function matchCut(lines,starts,tokens){
 if(!starts||starts.length<2||starts.length>12||!tokens?.length||tokens.length>600)return null;
 const heard=heardWords(tokens).filter(w=>w.confidence>=.7&&w.key.length>=3);
 if(heard.length<3)return null;
 const script=scriptWords(lines,true);
 const results=starts.map(offset=>{
   let last=-1;
   const keys=new Set(),rows=new Set();
   for(const word of script){
     const t=word.at-offset;
     if(t< -1.5||t>31.5||keys.has(word.key))continue;
     const i=heard.findIndex((w,i)=>i>last&&w.key===word.key&&Math.abs(w.at-t)<1.5);
     if(i<0)continue;
     last=i;
     keys.add(word.key);
     rows.add(word.index);
   }
   return {offset,count:keys.size,rows:rows.size};
 }).sort((a,b)=>b.count-a.count);
 const [best,other]=results;
 return best.count>=3&&best.rows>=2&&best.count>=other.count+2?{offset:best.offset,anchors:[]}:null;
}

// When a full song cannot be placed, keep only short, well-supported phrases
// from this clip. Never extrapolate between phrases or through an instrumental.
export function transcribedLines(tokens,reference=[]){
 if(!tokens?.length||tokens.length>600)return [];
 const words=[];
 for(const [at,end,raw,p] of tokens){
   if(!Number.isFinite(at)||!Number.isFinite(end)||at<0||end<=at||end>31||!Number.isFinite(p))continue;
   const value=raw.replace(/[^a-zA-Z0-9'’.,!?-]/g,'').toLowerCase();
   if(!value)continue;
   const last=words.at(-1);
   if(last&&!/^\s/.test(raw)){
     last.value+=value;
     last.end=end;
     last.p=Math.min(p,last.p);
   }else if(/[a-z]/.test(value))words.push({value,at,end,p});
 }
 const source=reference.map(l=>l.text.split(/\s+/).map(normalize).join(' ')).join(' ');
 const phrases=[];
 let run=[];
 function flush(){
   const text=run.map(w=>w.value).join(' ');
   const key=run.map(w=>normalize(w.value)).join(' ');
   const confidence=run.reduce((sum,w)=>sum+w.p,0)/run.length;
   if(run.length>=3&&text.length<=100&&new Set(run.map(w=>normalize(w.value))).size>=3&&
      run.at(-1).end-run[0].at>=.85&&run.at(-1).end-run[0].at<=8&&
      !/subscribe|watching|subtitles|amara\.org|upbeat music|music playing|applause|instrumental/.test(text)&&
      (source?(' '+source+' ').includes(' '+key+' '):confidence>=.87)){
     phrases.push({text,time:run[0].at,end:run.at(-1).end+.5,
       words:run.map(({value,at,end})=>({value,at,end}))});
   }
   run=[];
 }
 for(const word of words){
   const last=run.at(-1);
   if(last&&(word.at<last.at||word.at-last.end>.65||word.at-last.at>2.6||
      /[,.!?]$/.test(last.value)||run.length>=8||word.end-run[0].at>6))flush();
   if(word.p<(source ? .28 : .48)||word.end-word.at>3.5){flush();continue}
   run.push(word);
 }
 flush();
 return !source&&phrases.length<2?[]:phrases;
}
