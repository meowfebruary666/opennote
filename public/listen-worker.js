// One worker per preview. All buffers and the recognizer die with the worker.
if(typeof createRecognizer==='undefined')importScripts('vendor/recognizer.js');
onmessage=async({data:{samples,weights}})=>{
 try{
   if(!weights){
     weights=new Uint8Array(32166155);
     for(let i=0;i<4;i++){
       const r=await fetch('vendor/weights'+i+'.bin');
       if(!r.ok)throw Error('missing weights');
       weights.set(new Uint8Array(await r.arrayBuffer()),i*8100000);
     }
   }
   const digest=await crypto.subtle.digest('SHA-256',weights);
   const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
   if(hex!=='c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b')throw Error('invalid weights');
   const engine=await createRecognizer({printErr:()=>{}});
   const copy=bytes=>{
     const ptr=engine._malloc(bytes.length);
     engine.HEAPU8.set(bytes,ptr);
     return ptr;
   };
   engine.tokens=[];
   const code=engine._transcribe(copy(weights),weights.length,copy(new Uint8Array(samples.buffer)),samples.length);
   postMessage(code?null:engine.tokens);
 }catch{postMessage(null)}
};
