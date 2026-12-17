export function lyrics(text,external=false){
 const plain=[],timed=[];
 const shift=Number(text.match(/\[offset:\s*([+-]?\d+)\s*\]/i)?.[1]||0)/1000;
 const seconds=m=>Number(m[1])*60+Number(m[2])-shift;
 for(const raw of text.split('\n')){
  const marks=[...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:\.\d+)?)\]/g)];
  const source=raw.replace(/\[.*?\]/g,'').trim().toLowerCase();
  const wordMark=/<(\d{1,3}):(\d{1,2}(?:\.\d+)?)>/g;
  let line=source.replace(wordMark,'').trim();
  if(!line||/^[♪♫♬🎵🎶\s]+$/u.test(line)||/^(?:instrumental|instrumental break)$/i.test(line)&&marks.length){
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

// Stream Apple Music previews only when selected.
export const radiohead = {
  id:'exit-music',appleId:1097861833,albumId:1097861387,title:'exit music (for a film)',artist:'radiohead',album:'ok computer',genre:'alternative',
  cover:'covers/ok-computer.jpg',portrait:'covers/ok-computer-portrait.png',focus:[.5,.49],scene:4,font:4,bpm:75,
  src:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/f9/12/e3/f912e3f3-41a6-28f7-251f-dffb260ff0a2/mzaf_563254257801619937.plus.aac.p.m4a',
  store:'https://music.apple.com/us/album/ok-computer/1097861387?i=1097861833',
  preview:true,duration:30,lines:[]
};

export const albums = [
  {
    "id": "apple-1442846038",
    "appleId": 1442846038,
    "albumId": 1442845779,
    "title": "good morning",
    "artist": "kanye west",
    "genre": "hip-hop",
    "album": "graduation",
    "thumb": "https://is1-ssl.mzstatic.com/image/thumb/Music128/v4/39/25/2d/39252d65-2d50-b991-0962-f7a98a761271/00602517483507.rgb.jpg/100x100bb.jpg",
    "cover": "https://is1-ssl.mzstatic.com/image/thumb/Music128/v4/39/25/2d/39252d65-2d50-b991-0962-f7a98a761271/00602517483507.rgb.jpg/1200x1200bb.jpg",
    "src": "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/b5/53/34/b55334dc-45c3-dcc5-5b0c-b3e880b69785/mzaf_16441568084654417704.plus.aac.p.m4a",
    "store": "https://music.apple.com/us/album/1442845779?i=1442846038",
    "preview": true,
    "duration": 30,
    "lines": [],
    "bpm": 93,
    "slug": "good-morning",
    "layout": "sky",
    "portrait": "https://is1-ssl.mzstatic.com/image/thumb/Video122/v4/d5/8f/45/d58f459a-3309-582f-7ecf-d60f50fd5441/Joba1bc70e4-4986-4e18-ae11-b154538c6bda-136664221-PreviewImage_preview_image_nonvideo_sdr-Time1663689384956.png/1200x1600bb.jpg",
    "focus": [
      0.29,
      0.5
    ]
  },
  {
    "id": "apple-1440838708",
    "appleId": 1440838708,
    "albumId": 1440838039,
    "title": "new person, same old mistakes",
    "artist": "tame impala",
    "genre": "psychedelic pop",
    "album": "currents",
    "thumb": "covers/currents.jpg",
    "cover": "covers/currents.jpg",
    "src": "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/55/9b/44/559b443e-06b6-bc62-f3f7-5f21a37971b0/mzaf_16483469776306833254.plus.aac.p.m4a",
    "store": "https://music.apple.com/us/album/1440838039?i=1440838708",
    "preview": true,
    "duration": 30,
    "lines": [],
    "bpm": 76,
    "slug": "currents",
    "focus": [
      0.542,
      0.65
    ],
    "layout": "currents"
  },
  {
    "id": "apple-1109715293",
    "appleId": 1109715293,
    "albumId": 1109714933,
    "title": "all i need",
    "artist": "radiohead",
    "genre": "alternative rock",
    "album": "in rainbows",
    "cover": "covers/in-rainbows.jpg",
    "src": "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/8e/c3/d5/8ec3d546-17d7-3322-662d-e09a89fbefd8/mzaf_7126755987197906481.plus.aac.p.m4a",
    "store": "https://music.apple.com/us/album/all-i-need/1109714933?i=1109715293&uo=4",
    "preview": true,
    "duration": 30,
    "lines": [],
    "bpm": 88,
    "slug": "in-rainbows",
    "layout": "centered",
    "focus": [
      0.5,
      0.5
    ]
  }
];
