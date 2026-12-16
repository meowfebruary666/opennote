import {library} from '../public/tracks.js';

// Keep a non-exportable session key in the app's IndexedDB until logout.
const encoder=new TextEncoder();
const session='opennote-session';
const profileKey=name=>'opennote-profile:'+name;
const random=n=>crypto.getRandomValues(new Uint8Array(n));
function encode(bytes){
 const data=new Uint8Array(bytes);
 let text='';
 for(let i=0;i<data.length;i+=8192)text+=String.fromCharCode(...data.subarray(i,i+8192));
 return btoa(text);
}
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
async function authenticate({name,display,password,signup,accepted,avatar,noteText,apple,photo}){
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
   account.profile={name,avatar,noteText,apple,photo,display,library:encode(random(18)),sharing:false,updates:false,email:'',song:0};
   const saved=await seal(account,account.profile);
   if(read(name))throw Error('that username is already on this device.');
   localStorage.setItem(profileKey(name),saved);
 }else{
   try{account.profile=await open(name,key,record)}
   catch{throw Error('check your username and password on this device.')}
 }
 try{
   await library('save',session,{name,key});
 }catch{
   // Keep the current login usable if the device has run out of storage.
   account.temporary=true;
 }
 sessionStorage.removeItem(session);
 active=account;
 return account.temporary?{...account.profile,temporary:true}:account.profile;
}
export async function accountRequest(path,data){
 if(path==='me'){
   const saved=await library('get',session).catch(()=>null);
   if(!saved?.key)return {me:null};
   try{
     const {name,key}=saved;
     const record=read(name);
     const profile=await open(name,key,record);
     active={name,key,salt:decode(record.salt),profile};
     return {me:profile};
   }catch{await library('delete',session);return {me:null}}
 }
 if(path==='auth')return authenticate(data);
 const account=signedIn();
 if(path==='logout'||path==='delete'){
   await library('delete',session);
   if(path==='delete')localStorage.removeItem(profileKey(account.name));
   sessionStorage.removeItem(session);
   active=null;
   return {};
 }
 if(path==='settings'){
   const {avatar,display,noteText,apple,photo}=data;
   const profile={...account.profile,avatar,display,apple,photo,noteText:noteText??account.profile.noteText};
   const saved=await seal(account,profile);
   if(active!==account)throw Error('log in again to continue.');
   localStorage.setItem(profileKey(account.name),saved);
   account.profile=profile;
   return profile;
 }
 throw Error('this action requires the web version of opennote.');
}
