const strokes={
 friends:'M14 8a3.75 3.75 0 1 1-7.5 0A3.75 3.75 0 0 1 14 8ZM2 21c0-8.8 15-8.8 15 0M17 5a3.4 3.4 0 0 1 0 6.5M18 15c2.6.7 4 2.5 4 5',
 settings:'M3 6h4m5 0h9M3 18h10m5 0h3M12 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM18 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
 lock:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
 key:'M13 11a5.5 5.5 0 1 0-1 1L4 20H2v-3l3-3h3v-2l3-3M17 7h.1',
 star:'m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z',
 heart:'M12 21 3.8 13C-2 6 6 0 12 7c6-7 14-1 8.2 6Z',
 bolt:'M14 2 4 14h7l-1 8 10-12h-7Z',
 crown:'M3 6l5 5 4-8 4 8 5-5-2 12H5ZM6 21h12',
 moon:'M21 14A9 9 0 0 1 10 3a9.3 9.3 0 1 0 11 11Z',
 disc:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M5 12a7 7 0 0 1 7-7',
 wave:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
 diamond:'M2 9l5-6h10l5 6-10 12ZM2 9h20M12 3 8 9l4 12 4-12Z',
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
