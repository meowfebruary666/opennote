// Offline invites sign a snapshot of the note and its catalog ID.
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
 const track=include&&profile.apple;
 const fields=[x,y,profile.name,Date.now(),include?profile.noteText||'':'',track?.appleId||0,track?.noteStart||0];
 const encoder=new TextEncoder();
 let body=encoder.encode(JSON.stringify(fields));
 if(track?.title&&track.artist){
   const labeled=encoder.encode(JSON.stringify([...fields,track.title.slice(0,120),track.artist.slice(0,100),track.country||null]));
   if(labeled.length<=1728)body=labeled;
 }
 const signature=await crypto.subtle.sign(signing,key,body);
 return 'on1.'+encode(body)+'.'+encode(signature);
}

export async function inspectInvite(value){
 try{
   if(typeof value!=='string'||value.length>2400)throw Error();
   const [prefix,raw,sig,...extra]=value.trim().split('.');
   if(prefix!=='on1'||extra.length)throw Error();
   const body=decode(raw);
   const [x,y,name,time,noteText,appleId,noteStart,title,artist,country]=JSON.parse(new TextDecoder().decode(body));
   if(!validName(name)||![x,y].every(t=>typeof t==='string'&&/^[\w-]{43}$/.test(t))||
      !Number.isSafeInteger(time)||time>Date.now()+300000||time<Date.now()-7*86400000||
      typeof noteText!=='string'||noteText.length>120||
      !(Number.isSafeInteger(appleId)&&appleId>=0&&appleId<1e12||
        typeof appleId==='string'&&/^[A-Za-z0-9]{22}$/.test(appleId))||
      !Number.isFinite(noteStart)||noteStart<0||noteStart>=30)throw Error();
   const key=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x,y},algorithm,false,['verify']);
   if(!await crypto.subtle.verify(signing,key,decode(sig),body))throw Error();
   const label=typeof title==='string'&&typeof artist==='string'&&title.length<=120&&artist.length<=100?{title,artist}:null;
   return {name,time,noteText,appleId:typeof appleId==='number'?appleId:0,noteStart,label,country:typeof country==='string'&&/^[a-z]{2}$/.test(country)?country:null,id:x+'.'+y,status:'friend'};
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
 if(action==='preview')return {name:friend.name,update:!!old,hasNote:!!(friend.appleId||friend.noteText)};
 if(action!=='accept')throw Error('check your invite.');
 profile.contacts=[friend,...list.filter(f=>f.id!==friend.id)];
 return {};
}
