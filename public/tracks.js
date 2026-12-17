export function lyrics(text,external=false){
 const plain=[],timed=[];
 const shift=Number(text.match(/\[offset:\s*([+-]?\d+)\s*\]/i)?.[1]||0)/1000;
 const seconds=m=>Number(m[1])*60+Number(m[2])-shift;
 for(const raw of text.split('\n')){
  const marks=[...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:\.\d+)?)\]/g)];
  const source=raw.replace(/\[.*?\]/g,'').trim().toLowerCase();
  const wordMark=/<(\d{1,3}):(\d{1,2}(?:\.\d+)?)>/g;
  let line=source.replace(wordMark,'').trim();
  if(!line||/^[♪♫]+$/.test(line)){
    for(const mark of marks)timed.push({time:seconds(mark),silence:true});
    continue;
  }
  if(external&&line.length>110)line=line.slice(0,109)+'…';
  if(line.length>110)throw Error('keep each lyric line under 110 characters.');
  if(!marks.length){plain.push(line);continue}
  const stamps=[...source.matchAll(wordMark)];
  const words=[];
  for(let i=0;i<stamps.length;i++){
    const mark=stamps[i];
    const value=source.slice(mark.index+mark[0].length,stamps[i+1]?.index).trim();
    if(value)words.push({value,at:seconds(mark),end:stamps[i+1]?seconds(stamps[i+1]):null});
  }
  for(const mark of marks){
    const time=seconds(mark);
    const cue={time,text:line};
    if(words.length&&words.map(w=>w.value).join(' ')===line&&words.every((w,i)=>!i||w.at>=words[i-1].at)){
      const delta=time-seconds(marks[0]);
      cue.words=words.map(w=>({...w,at:w.at+delta,end:w.end==null?null:w.end+delta}));
    }
    timed.push(cue);
  }
 }
 if(timed.length){
   timed.sort((a,b)=>a.time-b.time);
   for(const [i,cue] of timed.entries()){
     const next=timed[i+1];
     const end=cue.words?.at(-1)?.end??(next?.silence?next.time:null);
     if(end!=null&&end>cue.time)cue.end=end;
   }
   const sung=timed.filter(cue=>!cue.silence);
   if(sung.length)return sung;
 }
 return plain.map((text,i)=>({text,fraction:i/plain.length}));
}
export async function library(method,key,data){
 const db=await new Promise((ok,no)=>{
  const req=indexedDB.open('opennote-local',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('music');
  req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
 });
 try{
  return await new Promise((ok,no)=>{
   const tx=db.transaction('music',method==='get'?'readonly':'readwrite');
   const store=tx.objectStore('music');
   const req=method==='get'?store.get(key):method==='save'?store.put(data,key):store.delete(key);
   tx.oncomplete=()=>ok(req.result||[]);tx.onabort=()=>no(tx.error);
  });
 }finally{db.close()}
}

// Public Spotify links, with bundled cover fallbacks for curated layouts.
export const radiohead = {
  "id": "exit-music",
  "title": "exit music (for a film)",
  "artist": "radiohead",
  "album": "ok computer",
  "genre": "alternative",
  "cover": "covers/ok-computer.jpg",
  "portrait": "covers/ok-computer-portrait.png",
  "focus": [
    0.5,
    0.49
  ],
  "scene": 4,
  "font": 4,
  "bpm": 75,
  "preview": true,
  "duration": 30,
  "lines": [],
  "spotifyId": "4Na0siMtWOW9pJoWJ1Ponv",
  "src": "https://p.scdn.co/mp3-preview/b0df587478b3aab22ebb6ed8c8178cfe0307e61c",
  "store": "https://open.spotify.com/track/4Na0siMtWOW9pJoWJ1Ponv",
  "fullDuration": 267
};
export const albums = [
  {
    "id": "spotify-6MXXY2eiWkpDCezVCc0cMH",
    "title": "good morning",
    "artist": "kanye west",
    "genre": "hip-hop",
    "album": "graduation",
    "thumb": "https://i.scdn.co/image/ab67616d0000b27326f7f19c7f0381e56156c94a",
    "cover": "https://i.scdn.co/image/ab67616d0000b27326f7f19c7f0381e56156c94a",
    "src": "https://p.scdn.co/mp3-preview/db99c81aacfb47b85a37bbc131556a53c2547a63",
    "store": "https://open.spotify.com/track/6MXXY2eiWkpDCezVCc0cMH",
    "preview": true,
    "duration": 30,
    "lines": [],
    "bpm": 93,
    "slug": "good-morning",
    "focus": [
      0.29,
      0.5
    ],
    "spotifyId": "6MXXY2eiWkpDCezVCc0cMH",
    "fullDuration": 195
  },
  {
    "id": "spotify-52ojopYMUzeNcudsoz7O9D",
    "title": "new person, same old mistakes",
    "artist": "tame impala",
    "genre": "psychedelic pop",
    "album": "currents",
    "thumb": "covers/currents.jpg",
    "cover": "covers/currents.jpg",
    "src": "https://p.scdn.co/mp3-preview/5a899c2e48f474ac5cc4cd4472596f328331170a",
    "store": "https://open.spotify.com/track/52ojopYMUzeNcudsoz7O9D",
    "preview": true,
    "duration": 30,
    "lines": [],
    "bpm": 76,
    "slug": "currents",
    "focus": [
      0.542,
      0.65
    ],
    "layout": "currents",
    "spotifyId": "52ojopYMUzeNcudsoz7O9D",
    "fullDuration": 363
  },
  {
    "id": "spotify-5Qv2Nby1xTr9pQyjkrc94J",
    "title": "all i need",
    "artist": "radiohead",
    "genre": "alternative rock",
    "album": "in rainbows",
    "cover": "covers/in-rainbows.jpg",
    "src": "https://p.scdn.co/mp3-preview/6651c3f7d1f36876785355e7094b1f57212ce4fd",
    "store": "https://open.spotify.com/track/5Qv2Nby1xTr9pQyjkrc94J",
    "preview": true,
    "duration": 30,
    "lines": [],
    "bpm": 88,
    "slug": "in-rainbows",
    "layout": "centered",
    "focus": [
      0.5,
      0.5
    ],
    "spotifyId": "5Qv2Nby1xTr9pQyjkrc94J",
    "fullDuration": 229
  }
];
