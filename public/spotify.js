import {matchSavedTrack} from './search.js';
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9]{22}$/.test(id);
const oldIds={
 1097861833:'4Na0siMtWOW9pJoWJ1Ponv',1442846038:'6MXXY2eiWkpDCezVCc0cMH',
 1440838708:'52ojopYMUzeNcudsoz7O9D',1109715293:'5Qv2Nby1xTr9pQyjkrc94J'
};
export const migratedId=value=>valid(value)?value:Object.hasOwn(oldIds,value)?oldIds[value]:null;

export function spotifyId(term){
 const value=term.trim();
 const uri=value.match(/^spotify:track:([a-zA-Z0-9]{22})$/);
 if(uri)return uri[1];
 if(!/^(?:https?:|spotify:|open\.spotify\.com\/)/i.test(value))return null;
 try{
   const url=new URL(value.startsWith('open.')?'https://'+value:value);
   const id=url.pathname.match(/^\/(?:intl-[a-zA-Z-]+\/)?(?:embed\/)?track\/([a-zA-Z0-9]{22})\/?$/)?.[1];
   if(url.origin==='https://open.spotify.com'&&!url.password&&!url.username&&id)return id;
 }catch{}
 throw Error('paste a spotify track link or a spotify:track uri.');
}
export function openSpotify(url){
 const a=document.createElement('a');
 a.href=url;
 a.target=window.opennoteMobile?'_self':'_blank';
 a.rel='noopener noreferrer';
 a.click();
}
export function searchSpotify(term){
 openSpotify('https://open.spotify.com/search/'+encodeURIComponent(term.trim())+'/tracks');
}

// Parse only public track metadata. Never mount page markup or run its scripts.
export function metadata(id,html){
 if(!valid(id)||typeof html!=='string'||html.length>3000000)throw Error('invalid spotify response.');
 const root=document.createElement('template');
 root.innerHTML=html.split(/<\/head>/i,1)[0].slice(0,200000);
 const tag=k=>root.content.querySelector('meta[property="'+k+'"],meta[name="'+k+'"]')?.content?.trim()||'';
 const store='https://open.spotify.com/track/'+id;
 const title=tag('og:title'),parts=tag('og:description').split(' · ');
 const artist=tag('music:musician_description')||parts[0];
 if(tag('og:url')!==store||!title||!artist||tag('og:type')!=='music.song')throw Error('this spotify track is unavailable.');
 const art=tag('og:image'),audio=tag('og:audio');
 const cover=/^https:\/\/i\.scdn\.co\/image\/[a-zA-Z0-9]+$/.test(art)?art:null;
 const src=/^https:\/\/p\.scdn\.co\/mp3-preview\/[a-zA-Z0-9]+$/.test(audio)?audio:null;
 return {spotifyId:id,id:'spotify-'+id,title:title.toLowerCase(),artist:artist.toLowerCase(),
   album:(parts[1]||'').toLowerCase(),cover,thumb:cover,store,src,preview:true,bpm:84,lines:[],
   duration:30,fullDuration:Number(tag('music:duration'))||0};
}
const cache=new Map();
export async function catalog(term,request){
 const id=spotifyId(term);
 if(!id)throw Error('paste a spotify track link.');
 if(!cache.has(id)){
   if(cache.size>=100)cache.delete(cache.keys().next().value);
   cache.set(id,request('spotify',{id}).then(data=>metadata(id,data.html))
     .catch(e=>{cache.delete(id);throw e}));
 }
 return [{...await cache.get(id)}];
}
export async function resolveNote(profile,previews,request){
 const saved=profile?.spotify;
 if(!saved)return;
 const id=migratedId(saved.spotifyId||saved.appleId)||await matchSavedTrack(saved).catch(()=>null);
 if(!id){
   profile.spotify=null;
   if(saved.title)profile.legacySearch=[saved.artist,saved.title].filter(Boolean).join(' ');
   return;
 }
 const source=previews.find(t=>t.spotifyId===id)||
   (valid(saved.spotifyId)&&saved.title?saved:null)||
   (await catalog('spotify:track:'+id,request).catch(()=>[]))[0];
 profile.spotify=source?{...source,noteStart:saved.spotifyId?saved.noteStart||0:0}:null;
 if(!source)profile.spotify={
   spotifyId:id,id:'spotify-'+id,title:'spotify track',artist:'open in spotify ↗',
   preview:true,store:'https://open.spotify.com/track/'+id,noteStart:saved.spotifyId?saved.noteStart||0:0,duration:30,lines:[]
 };
}
