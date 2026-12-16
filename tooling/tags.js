import {parseBlob,selectCover} from 'music-metadata';
self.onmessage=async({data:file})=>{
 try{
  const {common}=await parseBlob(file,{skipPostHeaders:true});
  const art=selectCover(common.picture);
  const cover=art?.data?.byteLength<=12582912?new Blob([art.data],{type:art.format}):null;
  const tag=common.lyrics?.find(t=>t.syncText?.length)||common.lyrics?.find(t=>t.text);
  const words=(tag?.syncText?.length?tag.syncText.map(line=>{
    if(tag.timeStampFormat!==2||!Number.isFinite(line.timestamp))return line.text;
    const min=Math.floor(line.timestamp/60000);
    const sec=((line.timestamp%60000)/1000).toFixed(3).padStart(6,'0');
    return '['+min+':'+sec+'] '+line.text;
  }).join('\n'):tag?.text)?.slice(0,16000);
  postMessage({cover,words,album:common.album?.slice(0,100),title:common.title?.slice(0,60),artist:common.artist?.slice(0,50),bpm:common.bpm,genre:common.genre?.[0]?.slice(0,80)});
 }catch{postMessage({})}
};
