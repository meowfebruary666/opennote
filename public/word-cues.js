// Match the timing file against the selected edition's lyrics. The text
// always comes from the selected edition, even when another edition has cues.
function field(s){
 const value=s.trim();
 if(value.startsWith("'")&&value.endsWith("'"))return value.slice(1,-1).replaceAll("''","'");
 if(value.startsWith('"')&&value.endsWith('"')){
   try{return JSON.parse(value)}catch{return value}
 }
 return value;
}
const key=s=>s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
 .replace(/ing$/,'in').replace(/colour/g,'color');

function parse(file){
 const rows=[];
 let row=null;
 const data=file.split(/\r?\n/);
 for(let i=0;i<data.length;i++){
   const line=data[i];
   if(line.startsWith('- text:')){
     const start=Number(data[i+1]?.match(/^  start_ms: (\d+)$/)?.[1])/1000;
     const end=Number(data[i+2]?.match(/^  end_ms: (\d+)$/)?.[1])/1000;
     row=null;
     if(!Number.isFinite(start))continue;
     row={start,end,label:field(line.slice(7)),words:[]};
     rows.push(row);
   }else if(row&&line.startsWith('  - text: ')){
     const at=Number(data[i+1]?.match(/^    start_ms: (\d+)$/)?.[1])/1000;
     const value=field(line.slice(10)).trim();
     if(Number.isFinite(at)&&value)row.words.push({at,value});
   }
 }
 return rows;
}

// Flatten the provider's syllables, retaining the first timestamp for each
// displayed word. This also handles a line being split across two records.
export function wordTimes(lines,file,supplement=false){
 if(typeof file!=='string'||file.length>250000)return;
 const rows=parse(file);
 const starts=new Map(),tokens=[],ends=new Map();
 for(const row of rows){
   const label=key(row.label);
   if(label&&row.end>row.start&&row.end-row.start<=45){
     if(!ends.has(label))ends.set(label,[]);
     ends.get(label).push(row);
   }
   for(const w of row.words){
     const text=key(w.value);
     if(!text)continue;
     if(!starts.has(text[0]))starts.set(text[0],[]);
     starts.get(text[0]).push(tokens.length);
     tokens.push({text,at:w.at,row});
   }
 }
 for(let i=0;i<lines.length;i++){
   const cue=lines[i],next=lines[i+1]?.time??Infinity;
   if(cue.words||!Number.isFinite(cue.time))continue;
   const parts=cue.text.split(/\s+/);
   const names=parts.map(key);
   const label=key(cue.text);
   if(!label||names.some(n=>!n))continue;
   const releases=supplement?[]:ends.get(label)||[];
   for(const r of releases){
     if(Math.abs(r.start-cue.time)<=.15&&r.end>cue.time){
       cue.end=Math.min(r.end,next,cue.end??Infinity);
       break;
     }
   }
   let best=null;
   for(const idx of starts.get(names[0][0])||[]){
     const first=tokens[idx],delta=cue.time-first.at;
     if(Math.abs(delta)>1.25||best&&Math.abs(delta)>=best.distance)continue;
     const words=[];
     let k=idx;
     for(let j=0;j<parts.length&&k<tokens.length;j++){
       const at=tokens[k].at;
       let s='';
       while(k<tokens.length&&s.length<names[j].length)s+=tokens[k++].text;
       if(s!==names[j]||at-first.at>45||at<=(words.at(-1)?.at??-1))break;
       words.push({value:parts[j],at});
     }
     if(words.length!==parts.length)continue;
     const last=tokens[k-1],following=tokens[k];
     const stop=following?.row===last.row?following.at:last.row.end;
     const shift=Math.abs(delta)<=.14?0:delta;
     const limit=Math.min(next,cue.end??Infinity);
     if(last.at+shift>=limit+.2||first.at+shift>=limit)continue;
     const end=stop>last.at&&stop-first.at<=45?Math.min(limit,stop+shift):limit;
     if(end<=last.at+shift)continue;
     best={distance:Math.abs(delta),end,words:words.map((w,j)=>({
       value:w.value,at:w.at+shift,end:j+1<words.length?words[j+1].at+shift:Number.isFinite(end)?end:null
     }))};
   }
   if(best){
     cue.words=best.words;
     if(Number.isFinite(best.end))cue.end=best.end;
   }
 }
}
