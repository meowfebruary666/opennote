import {isCastSong} from './cast.js';

const clean=s=>s.normalize('NFKC').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const simplify=s=>s.replace(/\s*[(\[]?(?:feat\.?|featuring|ft\.)\s+.+$/i,'')
 .replace(/\s*(?:[-–(\[]\s*)?(?:\d{4}\s+)?(?:remaster(?:ed)?|radio edit|explicit version|album version)(?:\s+\d{4})?[)\]]?$/i,'').trim();

export function songInfo(track){
 const artist=clean(track.artist||'').split(/, | (?:feat\.?|ft\.|featuring) /i)[0];
 const title=clean(track.title||'');
 const album=clean(track.album||'');
 const duration=Math.round(track.preview?track.fullDuration||0:track.duration||0);
 return {artist,title,album,duration};
}
function slugPart(value){
 return value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/&/g,' and ')
  .replace(/['’.$]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}
export function geniusPath(info){
 const artist=slugPart(info.artist),title=slugPart(simplify(info.title));
 if(!artist||!title||artist.length+title.length>210)return '';
 const name=artist+'-'+title+'-lyrics';
 return name[0].toUpperCase()+name.slice(1);
}
export function geniusLyrics(html,path){
 if(typeof html!=='string'||html.length>3000000)return null;
 // Template contents remain inert. Only text from lyric containers leaves the template.
 const template=document.createElement('template');
 template.innerHTML=html;
 const root=template.content;
 const canonical=root.querySelector('link[rel="canonical"]')?.getAttribute('href')||
   root.querySelector('meta[property="og:url"]')?.getAttribute('content');
 if(!canonical||canonical.toLowerCase()!=='https://genius.com/'+path.toLowerCase())return null;
 const parts=[];
 for(const node of root.querySelectorAll('[data-lyrics-container="true"]')){
   node.querySelectorAll('script,style,svg,button,noscript,[hidden],[aria-hidden="true"],[data-exclude-from-selection]').forEach(el=>el.remove());
   node.querySelectorAll('br').forEach(el=>el.replaceWith('\n'));
   parts.push(node.textContent.trim());
 }
 const text=parts.join('\n').split(/\r?\n/).map(s=>s.trim())
   .filter(s=>s&&!/^\[[^\]]+\]$/.test(s)).join('\n');
 if(!text||text.length>64000||/^instrumental$/i.test(text))return null;
 return {text,id:'genius-'+path,timed:false,source:'genius',url:'https://genius.com/'+path};
}

export async function lookup(track,clip,request){
 const info=songInfo(track);
 const candidates=[];
 if(clip)candidates.push({recording:clip[0]});
 // This release credits the featured artist in a separate field on Apple.
 if(isCastSong(track)&&(!info.duration||Math.abs(info.duration-169)<=3)){
   candidates.push({recording:23382845});
 }
 if(info.artist&&info.title&&info.artist!=='local music'){
   candidates.push(info);
   const title=simplify(info.title);
   const artist=info.artist.split(/ (?:&|x|and) /i)[0];
   if(title!==info.title||artist!==info.artist)candidates.push({...info,artist,title});
 }
 let failed=false,plain=null;
 for(const q of candidates){
   try{
     const {lyrics}=await request('lyrics',q);
     if(lyrics?.instrumental===true)return {instrumental:true,id:lyrics.id};
     if(lyrics?.text?.trim()){
       const result={...lyrics,source:'lrclib',url:'https://lrclib.net/'};
       if(lyrics.timed||q.recording===27195181)return result;
       plain??=result;
     }
   }catch{failed=true}
 }
 if(plain)return plain;
 const path=geniusPath(info);
 if(path&&info.artist!=='local music'){
   try{
     const {html}=await request('genius',{path});
     const result=geniusLyrics(html,path);
     if(result)return result;
   }catch{failed=true}
 }
 if(failed)throw Error('lyric services unavailable');
 return null;
}
