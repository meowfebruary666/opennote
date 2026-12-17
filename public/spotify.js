import {matchSavedTrack} from './search.js';
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9]{22}$/.test(id);
const oldIds={
 1097861833:'4Na0siMtWOW9pJoWJ1Ponv',1442846038:'6MXXY2eiWkpDCezVCc0cMH',
 1440838708:'52ojopYMUzeNcudsoz7O9D',1109715293:'5Qv2Nby1xTr9pQyjkrc94J'
};
export const migratedId=value=>valid(value)?value:Object.hasOwn(oldIds,value)?oldIds[value]:null;

export function spotifyLink(term){
 const value=term.trim();
 const uri=value.match(/^spotify:(track|album|playlist|artist):([a-zA-Z0-9]{22})$/);
 if(uri)return {kind:uri[1],id:uri[2]};
 if(!/^(?:https?:|spotify:|open\.spotify\.com\/)/i.test(value))return null;
 try{
   const url=new URL(value.startsWith('open.')?'https://'+value:value);
   const match=url.pathname.match(/^\/(?:intl-[a-zA-Z-]+\/)?(?:embed\/)?(track|album|playlist|artist)\/([a-zA-Z0-9]{22})\/?$/);
   if(url.origin==='https://open.spotify.com'&&!url.password&&!url.username&&match)return {kind:match[1],id:match[2]};
 }catch{}
 throw Error('paste a spotify track, album, playlist or artist link.');
}
export function spotifyId(term){
 const link=spotifyLink(term);
 return link?.kind==='track'?link.id:null;
}
export function collectionRows(entity,{kind,id}){
 if(entity?.uri!=='spotify:'+kind+':'+id||!Array.isArray(entity.trackList))throw Error('this spotify collection is unavailable.');
 const tracks=[],seen=new Set();
 for(const item of entity.trackList.slice(0,1000)){
   const key=item?.uri?.match?.(/^spotify:track:([a-zA-Z0-9]{22})$/)?.[1];
   if(!key||seen.has(key)||typeof item.title!=='string'||!item.title.trim())continue;
   seen.add(key);
   const text=value=>typeof value==='string'?value.slice(0,300).trim().toLowerCase():'';
   tracks.push({id:'spotify-'+key,spotifyId:key,title:text(item.title),artist:text(item.subtitle)||text(entity.subtitle),
     fullDuration:parseDuration(item.duration/1000),
     album:kind==='album'?text(entity.title):'',preview:true,pending:true,duration:30});
 }
 if(!tracks.length)throw Error('no public tracks found. try a song link.');
 return tracks;
}
export function parseCollection(html,link){
 const json=html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
 let entity;
 try{entity=JSON.parse(json).props.pageProps.state.data.entity}catch{}
 return collectionRows(entity,link);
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

function parseDuration(value){
 const seconds=Number(value);
 return seconds>0&&seconds<=86400?seconds:0;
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
   duration:30,fullDuration:parseDuration(tag('music:duration'))};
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
 profile.spotify=source?{...source,songStart:saved.songStart,noteStart:saved.spotifyId?saved.noteStart||0:0}:null;
 if(!source)profile.spotify={
   spotifyId:id,id:'spotify-'+id,title:'spotify track',artist:'open in spotify ↗',
   preview:true,store:'https://open.spotify.com/track/'+id,songStart:saved.songStart,noteStart:saved.spotifyId?saved.noteStart||0:0,duration:30,lines:[]
 };
}
