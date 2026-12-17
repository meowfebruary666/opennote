// Device profiles never send their passwords or account records to a server.
// Friends exchange signed snapshots. Only a public catalog id can select audio.
const algorithm={name:'ECDSA',namedCurve:'P-256'};
const signing={name:'ECDSA',hash:'SHA-256'};
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const validName=name=>typeof name==='string'&&/^[a-z0-9_]{3,20}$/.test(name);

export async function makeInvite(profile,include){
 if(!profile.contactKey){
   const keys=await crypto.subtle.generateKey(algorithm,true,['sign','verify']);
   profile.contactKey=await crypto.subtle.exportKey('jwk',keys.privateKey);
 }
 const {x,y}=profile.contactKey;
 const key=await crypto.subtle.importKey('jwk',profile.contactKey,algorithm,false,['sign']);
 const track=include&&profile.spotify;
 const body=new TextEncoder().encode(JSON.stringify([x,y,profile.name,Date.now(),
   include?profile.noteText||'':'',track?.spotifyId||0,track?.noteStart||0,track?.songStart]));
 const signature=await crypto.subtle.sign(signing,key,body);
 return 'on1.'+encode(body)+'.'+encode(signature);
}

export async function inspectInvite(value){
 try{
   if(typeof value!=='string'||value.length>2400)throw Error();
   const [prefix,raw,sig,...extra]=value.trim().split('.');
   if(prefix!=='on1'||extra.length)throw Error();
   const body=decode(raw);
   const [x,y,name,time,noteText,spotifyId,noteStart,songStart]=JSON.parse(new TextDecoder().decode(body));
   if(!validName(name)||![x,y].every(t=>typeof t==='string'&&/^[\w-]{43}$/.test(t))||
      !Number.isSafeInteger(time)||time>Date.now()+300000||time<Date.now()-7*86400000||
      typeof noteText!=='string'||noteText.length>120||!(Number.isSafeInteger(spotifyId)&&spotifyId>=0&&spotifyId<1e12||
         typeof spotifyId==='string'&&/^[a-zA-Z0-9]{22}$/.test(spotifyId))||!Number.isFinite(noteStart)||noteStart<0||noteStart>=30||
         (songStart!=null&&(!Number.isFinite(songStart)||songStart<0||songStart>=86400)))throw Error();
   const key=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x,y},algorithm,false,['verify']);
   if(!await crypto.subtle.verify(signing,key,decode(sig),body))throw Error();
   return {name,time,noteText,spotifyId,noteStart,songStart,id:x+'.'+y,status:'friend'};
 }catch{throw Error('check the invite or ask for a new one. invites last 7 days.')}
}

export async function editContacts(profile,{action,name,invite,include}){
 if(action==='create')return {invite:await makeInvite(profile,include===true)};
 const list=profile.contacts||[];
 if(action==='remove'){
   profile.contacts=list.filter(friend=>friend.name!==name);
   return {};
 }
 const friend=await inspectInvite(invite);
 if(friend.name===profile.name)throw Error('you can’t add your own username.');
 const old=list.find(f=>f.name===friend.name||f.id===friend.id);
 if(old&&(old.id!==friend.id||old.name!==friend.name))throw Error('that username belongs to a different contact.');
 if(old&&old.time>=friend.time)throw Error('you already have this invite or a newer one.');
 if(!old&&list.length>=100)throw Error('your friends list is full.');
 if(action==='preview')return {name:friend.name,update:!!old};
 if(action!=='accept')throw Error('check your invite.');
 profile.contacts=[friend,...list.filter(f=>f.id!==friend.id)];
 return {};
}
