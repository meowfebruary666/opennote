import {createIdentity,origin,publish,social} from './social.js';
import {editContacts} from './friends.js';
import {genres} from '../public/taste.js';
import {symbols,badgeLabel} from '../public/badges.js';
import {library,radiohead,albums} from '../public/tracks.js';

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
 const profile=JSON.parse(new TextDecoder().decode(bytes));
 if(!('apple' in profile)){
   const saved=profile.spotify;
   const ids={'4Na0siMtWOW9pJoWJ1Ponv': 1097861833, '6MXXY2eiWkpDCezVCc0cMH': 1442846038, '52ojopYMUzeNcudsoz7O9D': 1440838708, '5Qv2Nby1xTr9pQyjkrc94J': 1109715293};
   profile.apple=saved?.appleId?saved:[radiohead,...albums].find(t=>t.appleId===ids[saved?.spotifyId])??null;
 }
 return profile;
}
function read(name){
 return JSON.parse(localStorage.getItem(profileKey(name)));
}
// Bind local ownership to the original account salt before the first signup.
const ownerKey='opennote-device-owner-v1';
function migrateOwner(){
 if(localStorage.getItem(ownerKey)===null){
   localStorage.setItem(ownerKey,read('siberia')?.salt||'-');
 }
}
const awardsKey=salt=>'opennote-awards:'+salt;
function localProfile(account){
 const salt=encode(account.salt);
 const role=account.name==='siberia'&&localStorage.getItem(ownerKey)===salt?'owner':'member';
 const {contactKey,contacts,identity,...visible}=account.profile;
 visible.staySignedIn=visible.staySignedIn!==false&&!account.temporary;
 visible.friendsName=identity?.name;
 visible.friendsEnabled=!!origin;
 return {...visible,role,badges:JSON.parse(localStorage.getItem(awardsKey(salt))||'[]')};
}
function award(account,{name,symbol,label,action}){
 if(localProfile(account).role!=='owner')throw Error('badge access required.');
 if(!/^[a-z0-9_]{3,20}$/.test(name)||!symbols.includes(symbol)||badgeLabel(label)!==label||
    !['award','remove'].includes(action))throw Error('check your badge.');
 const target=read(name);
 if(!target)throw Error('that account isn’t on this device.');
 const key=awardsKey(target.salt);
 const before=JSON.parse(localStorage.getItem(key)||'[]'),after=before.filter(b=>b.label!==label);
 if(action==='award')after.push({label,symbol});
 else if(after.length===before.length)throw Error('no badge with that name.');
 if(after.length>8)throw Error('remove a badge first.');
 localStorage.setItem(key,JSON.stringify(after));
 return {ok:true};
}
function signedIn(){
 if(!active)throw Error('log in again to continue.');
 return active;
}
async function authenticate({name,display,genres:choices,password,signup,accepted,avatar,noteText,apple,photo}){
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
   account.profile={genres:genres(choices),name,avatar,noteText,apple,photo,display,library:encode(random(18)),sharing:false,updates:false,email:'',song:0};
   const saved=await seal(account,account.profile);
   if(read(name))throw Error('that username is already on this device.');
   localStorage.setItem(profileKey(name),saved);
 }else{
   try{account.profile=await open(name,key,record)}
   catch{throw Error('check your username and password on this device.')}
 }
 try{
   if(account.profile.staySignedIn===false)await library('delete',session);
   else await library('save',session,{name,key});
 }catch{
   // Keep the current login usable if the device has run out of storage.
   account.temporary=true;
 }
 sessionStorage.removeItem(session);
 active=account;
 return {...localProfile(account),temporary:!!account.temporary};
}
export async function accountRequest(path,data){
 migrateOwner();
 if(path==='me'){
   if(active)return {me:localProfile(active)};
   const saved=await library('get',session).catch(()=>null);
   if(!saved?.key)return {me:null};
   try{
     const {name,key}=saved;
     const record=read(name);
     const profile=await open(name,key,record);
     if(profile.staySignedIn===false){await library('delete',session);return {me:null}}
     active={name,key,salt:decode(record.salt),profile};
     return {me:localProfile(active)};
   }catch{await library('delete',session);return {me:null}}
 }
 if(path==='auth')return authenticate(data);
 const account=signedIn();
 const {identity,contacts=[]}=account.profile;
 if(path==='session'){
   const remember=data.remember===true;
   if(!remember)await library('delete',session);
   await storeProfile(account,{...account.profile,staySignedIn:remember});
   if(remember)await library('save',session,{name:account.name,key:account.key});
   account.temporary=false;
   return localProfile(account);
 }
 if(path==='register'){
   if(!origin)throw Error('friends server unavailable in this build.');
   if(identity?.name)return localProfile(account);
   // Save the key first so a lost response can be retried on the same device.
   if(!identity)await storeProfile(account,{...account.profile,identity:createIdentity()});
   const profile=account.profile;
   const result=await social(profile.identity,'register',{name:data.name});
   if(active!==account||account.profile!==profile)throw Error('profile changed. try again.');
   await storeProfile(account,{...profile,identity:{...profile.identity,name:result.name}});
   return localProfile(account);
 }
 if(path==='notes'){
   const live=identity?.name?await social(identity,'notes'):[];
   return [...live.map(friend=>({...friend,live:true})),...contacts];
 }
 if(path==='connection'){
   if(!identity?.name)throw Error('enable username requests first.');
   return social(identity,'friends',{name:data.name,action:data.action});
 }
 if(path==='friends'){
   const previous=account.profile;
   const profile={...previous};
   const result=await editContacts(profile,data);
   if(previous!==account.profile||active!==account)throw Error('profile changed. try again.');
   if(data.action==='preview')return result;
   await storeProfile(account,profile);
   return result;
 }
 if(path==='badges')return award(account,data);
 if(path==='logout'||path==='delete'){
   if(path==='delete'&&identity)await social(identity,'delete',{});
   if(active!==account)throw Error('profile changed. try again.');
   await library('delete',session);
   if(path==='delete'){
     localStorage.removeItem(profileKey(account.name));
     localStorage.removeItem(awardsKey(encode(account.salt)));
     if(account.name==='siberia')localStorage.setItem(ownerKey,'-');
   }
   sessionStorage.removeItem(session);
   active=null;
   return {};
 }
 if(path==='settings'){
   const {avatar,display,noteText,apple,photo}=data;
   const profile={...account.profile,avatar,display,apple,photo,noteText:noteText??account.profile.noteText};
   if(data.bio!==undefined){
     if(typeof data.bio!=='string'||data.bio.length>160||/[\x00-\x09\x0b-\x1f\x7f]/.test(data.bio))throw Error('use up to 160 characters for your bio.');
     profile.bio=data.bio;
   }
   if(data.shareBio!==undefined)profile.shareBio=!!identity?.name&&data.shareBio===true;
   if(data.genres!==undefined)profile.genres=genres(data.genres);
   if(identity?.name){
     profile.sharing=!!data.sharing;
     const previous=account.profile;
     const changed=profile.sharing!==previous.sharing||profile.display!==previous.display||
       profile.noteText!==previous.noteText||profile.apple?.appleId!==previous.apple?.appleId||
       profile.apple?.country!==previous.apple?.country||profile.apple?.noteStart!==previous.apple?.noteStart;
     const bioChanged=profile.shareBio!==previous.shareBio||
       (profile.shareBio&&(profile.bio!==previous.bio||profile.display!==previous.display));
     if(bioChanged||changed&&(profile.sharing||previous.sharing)){
       await publish(profile);
       if(active!==account||account.profile!==previous)throw Error('profile changed. try again.');
     }
   }
   await storeProfile(account,profile);
   return localProfile(account);
 }
 throw Error('this action requires the web version of opennote.');
}

async function storeProfile(account,profile){
 const previous=account.profile;
 const saved=await seal(account,profile);
 if(active!==account||previous!==account.profile)throw Error('profile changed. try again.');
 localStorage.setItem(profileKey(account.name),saved);
 account.profile=profile;
}
