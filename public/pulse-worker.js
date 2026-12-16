import {activity,estimate} from './pulse.js';

self.onmessage=({data:{mid,side,lines}})=>{
 const changes=estimate(lines,activity(mid,side),mid.length/16000);
 self.postMessage(changes);
};
