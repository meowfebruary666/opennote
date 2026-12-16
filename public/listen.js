// Only use a public Apple clip. Never record the microphone or read an import.
async function decode(src,signal){
 const url=new URL(src);
 if(url.origin!=='https://audio-ssl.itunes.apple.com'||!url.pathname.startsWith('/itunes-assets/')||
    !url.pathname.endsWith('.m4a'))return;
 const r=await fetch(url,{signal,credentials:'omit',redirect:'error'});
 if(!r.ok||Number(r.headers.get('content-length'))>4e6)return;
 const data=await r.arrayBuffer();
 if(signal.aborted||data.byteLength>4e6)return;
 const ctx=new OfflineAudioContext(1,16000,16000);
 const audio=await ctx.decodeAudioData(data);
 if(audio.duration<5||audio.duration>35)return;
 const mono=new Float32Array(Math.min(audio.length,480000));
 for(let k=0;k<audio.numberOfChannels;k++){
   const channel=audio.getChannelData(k);
   for(let i=0;i<mono.length;i++)mono[i]+=channel[i]/audio.numberOfChannels;
 }
 return mono;
}

async function bundledWeights(signal){
 const weights=new Uint8Array(32166155);
 for(let i=0;i<4;i++){
   signal.throwIfAborted();
   await new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     const done=error=>{
       delete window.opennoteWeights;
       script.remove();
       signal.removeEventListener('abort',cancel);
       if(error)reject(error);else resolve();
     };
     const cancel=()=>done(signal.reason);
     signal.addEventListener('abort',cancel,{once:true});
     script.onerror=()=>done(Error('missing weights'));
     window.opennoteWeights=encoded=>{
       if(document.currentScript!==script)return;
       const bytes=atob(encoded);
       for(let j=0;j<bytes.length;j++)weights[i*8100000+j]=bytes.charCodeAt(j);
       done();
     };
     script.src='weights'+i+'.js';
     document.head.append(script);
   });
 }
 return weights;
}

const recent=new Map();
export function hasTranscript(track){return recent.has(track.src)}
export async function recognize(track,signal){
 if(!track.preview||track.file||!track.src||!globalThis.Worker||!globalThis.OfflineAudioContext)return;
 if(recent.has(track.src))return recent.get(track.src);
 const samples=await decode(track.src,signal);
 if(!samples||signal.aborted)return;
 const weights=window.opennoteMobile?await bundledWeights(signal):null;
 if(signal.aborted)return;
 const worker=new Worker(new URL('./listen-worker.js',import.meta.url));
 try{
   const tokens=await new Promise((resolve,reject)=>{
     signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
     worker.onmessage=e=>resolve(e.data);
     worker.onerror=()=>reject(Error('recognition unavailable'));
     worker.postMessage({samples,weights},weights?[samples.buffer,weights.buffer]:[samples.buffer]);
   });
   if(tokens?.length&&!signal.aborted){
     if(recent.size>=10)recent.delete(recent.keys().next().value);
     recent.set(track.src,tokens);
   }
   return tokens;
 }finally{worker.terminate()}
}
