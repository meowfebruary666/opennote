// Apple's 30-second AAC clips retain the partial frame at the cut. For a
// whole-second cut, the edit list skips (start * sampleRate) % 1024 samples.
// This repeats after 256 s at 44.1 kHz. Never treat a generic MP4 edit as an
// absolute song timestamp, or choose between two plausible cuts.
function cuts(buffer,fullDuration){
 const view=new DataView(buffer);
 function find(parent,type,min=0){
   if(!parent)return null;
   let pos=parent.start;
   while(pos+8<=parent.end){
     const size=view.getUint32(pos);
     if(size<8||pos+size>parent.end)return null;
     if(view.getUint32(pos+4)===type&&size>=8+min)return {start:pos+8,end:pos+size};
     pos+=size;
   }
   return null;
 }
 const movie=find({start:0,end:view.byteLength},0x6d6f6f76); // moov
 const header=find(movie,0x6d766864,20); // mvhd
 const track=find(movie,0x7472616b); // trak
 const media=find(track,0x6d646961); // mdia
 const clock=find(media,0x6d646864,20); // mdhd
 const list=find(find(track,0x65647473),0x656c7374,20); // edts / elst
 if(!header||!clock||!list)return null;
 const read=(box,n)=>view.getUint32(box.start+n);
 if(read(header,0)||read(clock,0)||read(list,0)||read(list,4)!==1||read(list,16)!==65536)return null;
 if(read(header,12)!==1000||read(clock,12)!==44100||read(clock,16)!==1293*1024)return null;
 const skip=read(list,12);
 if(!skip||skip>=1024||skip%4||Math.abs(read(list,8)-(1293*1024-skip)/44.1)>1)return null;
 if(!Number.isFinite(fullDuration)||fullDuration<30)return null;
 const last=fullDuration-29;
 for(let t=1;t<=Math.min(last,255);t++){
   if(t*44100%1024!==skip)continue;
   const starts=[];
   for(let start=t;start<=last&&starts.length<340;start+=256)starts.push(start);
   return starts;
 }
 return null;
}

export function previewPosition(buffer,fullDuration){
 const starts=cuts(buffer,fullDuration);
 return starts?.length===1?starts[0]:null;
}

const positions=new Map();
export async function inspectPreview(track,signal){
 if(!track.preview||track.file||!track.src||!track.fullDuration)return null;
 const url=new URL(track.src);
 if(url.origin!=='https://audio-ssl.itunes.apple.com'||!url.pathname.startsWith('/itunes-assets/')||
   !url.pathname.endsWith('.m4a'))return null;
 const key=track.src+'|'+track.fullDuration;
 if(positions.has(key))return positions.get(key);
 const response=await fetch(url,{headers:{Range:'bytes=0-32767'},signal,credentials:'omit',redirect:'error'});
 if(!response.ok||Number(response.headers.get('content-length'))>4e6)return null;
 const start=cuts(await response.arrayBuffer(),track.fullDuration);
 if(positions.size>=80)positions.delete(positions.keys().next().value);
 positions.set(key,start);
 return start;
}
