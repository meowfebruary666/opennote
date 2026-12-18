// Device credentials are scoped to the server pinned at build time.
export const origin=document.querySelector('meta[name="friends-origin"]')?.content||'';

export function createIdentity(){
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 return {origin,key:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')};
}

export async function social(identity,path,data){
 if(!origin||identity?.origin!==origin)throw Error('friends server unavailable in this build.');
 const headers={Authorization:'Bearer '+identity.key};
 if(data)headers['Content-Type']='application/json';
 let res,result;
 try{
   res=await fetch(origin+'/music/mobile/'+path,{
     method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined,
     credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
     signal:AbortSignal.timeout(12000)
   });
   result=await res.json();
 }catch{throw Error('couldn’t reach the friends server. try again.')}
 if(!res.ok)throw Error(result.detail||'friends unavailable. try again.');
 return result;
}

export function publish(profile){
 const {identity,display,sharing,apple,noteText}=profile;
 const note=sharing?{noteText,appleId:apple?.appleId,country:apple?.country,noteStart:apple?.noteStart||0}:{};
 const bio=profile.shareBio?profile.bio||'':'';
 return social(identity,'share',{display:sharing||bio?display:'',sharing,bio,...note});
}
