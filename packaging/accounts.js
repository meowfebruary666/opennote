// Device accounts use a separate encrypted profile for each username. A session
// survives page reloads, but signing out or closing the app discards its key.
const encoder=new TextEncoder();
const session='opennote-session';
const profileKey=name=>'opennote-profile:'+name;
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
let active=null;

async function derive(password,salt){
 const base=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
 return crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,256);
}
async function cipher(secret){
 return crypto.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt','decrypt']);
}
async function seal({name,key,salt},profile){
 const iv=random(12);
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(name)},
   key,encoder.encode(JSON.stringify(profile)));
 return JSON.stringify({iv:encode(iv),salt:encode(salt),data:encode(bytes)});
}
async function open(name,key,record){
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(record.iv),additionalData:encoder.encode(name)},
   key,decode(record.data));
 return JSON.parse(new TextDecoder().decode(bytes));
}
function read(name){
 return JSON.parse(localStorage.getItem(profileKey(name)));
}
function signedIn(){
 if(!active)throw Error('log in again to continue.');
 return active;
}
async function authenticate({name,password,signup,accepted,avatar,noteText,apple}){
 name=name.trim().toLowerCase();
 if(!/^[a-z0-9_]{3,20}$/.test(name))throw Error('use 3–20 letters, numbers or underscores.');
 if(password.length<10||password.length>128)throw Error('use 10–128 characters for your password.');
 if(signup&&!accepted)throw Error('read and accept the terms first.');
 if(!crypto.subtle)throw Error('secure storage is unavailable on this device.');
 const record=read(name);
 if(signup&&record)throw Error('that username is already on this device. try logging in.');
 const salt=record?decode(record.salt):random(16);
 const secret=await derive(password,salt);
 const key=await cipher(secret);
 const account={name,key,salt};
 if(signup){
   account.profile={name,avatar,noteText,apple,display:'',library:encode(random(18)),sharing:false,updates:false,email:'',song:0};
   const saved=await seal(account,account.profile);
   if(read(name))throw Error('that username is already on this device.');
   localStorage.setItem(profileKey(name),saved);
 }else{
   try{account.profile=await open(name,key,record)}
   catch{throw Error('check your username and password on this device.')}
 }
 sessionStorage.setItem(session,JSON.stringify({name,secret:encode(secret)}));
 active=account;
 return account.profile;
}
export async function accountRequest(path,data){
 if(path==='me'){
   const saved=sessionStorage.getItem(session);
   if(!saved)return {me:null};
   try{
     const {name,secret}=JSON.parse(saved);
     const record=read(name),key=await cipher(decode(secret));
     const profile=await open(name,key,record);
     active={name,key,salt:decode(record.salt),profile};
     return {me:profile};
   }catch{sessionStorage.removeItem(session);return {me:null}}
 }
 if(path==='auth')return authenticate(data);
 const account=signedIn();
 if(path==='logout'||path==='delete'){
   if(path==='delete')localStorage.removeItem(profileKey(account.name));
   sessionStorage.removeItem(session);
   active=null;
   return {};
 }
 if(path==='settings'){
   const {avatar,display,noteText,apple}=data;
   const profile={...account.profile,avatar,display,apple,noteText:noteText??account.profile.noteText};
   const saved=await seal(account,profile);
   if(active!==account)throw Error('log in again to continue.');
   localStorage.setItem(profileKey(account.name),saved);
   account.profile=profile;
   return profile;
 }
 throw Error('this action requires the web version of opennote.');
}
