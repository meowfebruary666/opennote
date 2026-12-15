import {parseBlob,selectCover} from 'music-metadata';
self.onmessage=async({data:file})=>{
 try{
  const {common}=await parseBlob(file,{skipPostHeaders:true});
  const art=selectCover(common.picture);
  const cover=art?.data?.byteLength<=12582912?new Blob([art.data],{type:art.format}):null;
  postMessage({cover,album:common.album?.slice(0,100),title:common.title?.slice(0,60),artist:common.artist?.slice(0,50),bpm:common.bpm,genre:common.genre?.[0]?.slice(0,80)});
 }catch{postMessage({})}
};
