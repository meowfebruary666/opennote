const strokes={
 home:'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2Z',
 profile:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21c0-8.5 16-8.5 16 0Z',
 music:'M9 17V6l11-3v12M9 17a3.3 2.8 0 1 1-6.6 0 3.3 2.8 0 1 1 6.6 0M20 15a3.3 2.8 0 1 1-6.6 0 3.3 2.8 0 1 1 6.6 0M9 10l11-3',
 plus:'M5 12h14M12 5v14',check:'m4 12 5 5L20 6',
 x:'M6 6l12 12M6 18 18 6',down:'m5 9 7 7 7-7',
 search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
 loop:'m15 2 4 4-4 4M19 6H7a4 4 0 0 0-4 4v3m6 9-4-4 4-4m-4 4h12a4 4 0 0 0 4-4v-3',
 sound:'M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6M19 6q6 6 0 12',
 mute:'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5',
 trash:'M3 6h18M9 6V3h6v3m-10 0 1 14h12l1-14m-9 4v6m4-6v6'
};
const fill={play:'M6 4Q6 2 8 3L21 11Q22.5 12 21 13L8 21Q6 22 6 20Z',pause:'M5 4h5v16H5zM14 4h5v16h-5z',prev:'M3 4h3v16H3zM20 4 6 12l14 8z',next:'M21 4h-3v16h3zM4 4l14 8-14 8z'};
export function icon(name){
 return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(fill[name]?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(fill[name]?1:2)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+(fill[name]||strokes[name])+'"/></svg>';
}
