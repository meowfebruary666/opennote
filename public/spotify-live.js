// Public Spotify clients use authorization code + PKCE, with no private key.
const callback='app.opennote.notes://spotify/callback';
const pendingKey='opennote-spotify-pending';
const client='4c28a1a9c05847e5b3c301e083074066';
const native=()=>!!window.opennoteMobile;
const redirect=()=>native()?callback:location.origin+'/music/';
const storage=()=>native()?localStorage:sessionStorage;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
let session=null,generation=0;

export function connected(key){return session?.key===key}
export function disconnect(){
 generation++;
 session=null;
 storage().removeItem(pendingKey);
}

export async function authorization(key){
 const uri=redirect();
 if(!native()&&location.protocol!=='https:'&&!['127.0.0.1','[::1]'].includes(location.hostname))
   throw Error('use https or a loopback ip address for spotify sign-in.');
 const verifier=random(),state=random();
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
 const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 storage().setItem(pendingKey,JSON.stringify({client,key,state,verifier,uri,until:Date.now()+600000}));
 return 'https://accounts.spotify.com/authorize?'+new URLSearchParams({
   client_id:client,response_type:'code',scope:'user-modify-playback-state',redirect_uri:uri,state,
   code_challenge_method:'S256',code_challenge:challenge
 });
}

async function token(fields){
 const r=await fetch('https://accounts.spotify.com/api/token',{
   method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
   signal:AbortSignal.timeout(12000),body:new URLSearchParams({client_id:client,...fields})
 });
 if(!r.ok)throw Error('spotify sign-in failed. reconnect from profile.');
 const data=await r.json();
 if(typeof data.access_token!=='string'||!data.access_token||!(data.expires_in>0))throw Error('invalid spotify response.');
 return {access:data.access_token,refresh:data.refresh_token||fields.refresh_token,expires:Date.now()+data.expires_in*1000};
}

// Strip the short-lived callback before drawing any player or making requests.
export function takeCallback(){
 if(native())return null;
 const q=new URLSearchParams(location.search);
 if(!q.has('state')||!(q.has('code')||q.has('error')))return null;
 history.replaceState(null,'',location.pathname);
 return q;
}
export async function finishSpotify(q,key){
 const store=storage(),raw=store.getItem(pendingKey);
 const pending=raw&&JSON.parse(raw);
 if(!pending||pending.client!==client||pending.state!==q.get('state')||pending.uri!==redirect()||pending.key!==key)
   throw Error('spotify sign-in didn’t match this session. reconnect from profile.');
 store.removeItem(pendingKey);
 if(pending.until<Date.now()||!q.get('code')||q.has('error'))throw Error('spotify sign-in cancelled or expired.');
 const attempt=++generation;
 const result=await token({grant_type:'authorization_code',code:q.get('code'),
   code_verifier:pending.verifier,redirect_uri:pending.uri});
 if(attempt!==generation)throw Error('spotify sign-in cancelled.');
 session={...result,key};
}

async function access(key){
 const auth=session;
 if(!auth||auth.key!==key)throw Error('connect spotify from profile.');
 if(auth.expires<=Date.now()+30000){
   if(!auth.refresh){disconnect();throw Error('reconnect spotify from profile.')}
   auth.renewing??=token({grant_type:'refresh_token',refresh_token:auth.refresh})
     .finally(()=>{delete auth.renewing});
   Object.assign(auth,await auth.renewing);
 }
 if(auth!==session)throw Error('spotify disconnected.');
 return auth;
}

export async function playSpotifyAt(key,track,start){
 if(!/^[a-zA-Z0-9]{22}$/.test(track.spotifyId)||!Number.isFinite(start)||start<0||
    start>=(track.fullDuration||86400))throw Error('invalid song position.');
 const auth=await access(key);
 const r=await fetch('https://api.spotify.com/v1/me/player/play',{
   method:'PUT',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
   headers:{Authorization:'Bearer '+auth.access,'Content-Type':'application/json'},
   body:JSON.stringify({uris:['spotify:track:'+track.spotifyId],position_ms:Math.round(start*1000)}),
   signal:AbortSignal.timeout(12000)
 });
 if(auth!==session)throw Error('spotify disconnected.');
 if(r.status===401){disconnect();throw Error('reconnect spotify from profile.')}
 if(r.status===404)throw Error('play a song in spotify to activate your device, then try again.');
 if(r.status===403)throw Error('check spotify premium and playback permissions.');
 if(r.status===429)throw Error('spotify is busy. try again later.');
 if(!r.ok)throw Error('spotify playback unavailable.');
}

export async function liveSearch(key,term,offset=0){
 const auth=await access(key);
 const query=new URLSearchParams({q:term,type:'track',limit:10,offset});
 const r=await fetch('https://api.spotify.com/v1/search?'+query,{
   headers:{Authorization:'Bearer '+auth.access},credentials:'omit',redirect:'error',
   signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer'
 });
 if(auth!==session)throw Error('spotify disconnected.');
 if(r.status===401){disconnect();throw Error('reconnect spotify from profile.')}
 if(r.status===403)throw Error('check spotify developer access for this account.');
 if(r.status===429)throw Error('spotify is busy. try again later.');
 if(!r.ok)throw Error('spotify search unavailable.');
 const {tracks}=await r.json();
 const songs=[];
 for(const t of tracks.items){
   if(!/^[a-zA-Z0-9]{22}$/.test(t?.id)||!t.name||!t.artists?.length)continue;
   const art=t.album?.images?.[0]?.url;
   const cover=/^https:\/\/i\.scdn\.co\/image\/[a-zA-Z0-9]+$/.test(art)?art:null;
   const src=/^https:\/\/p\.scdn\.co\/mp3-preview\/[a-zA-Z0-9]+$/.test(t.preview_url)?t.preview_url:null;
   songs.push({id:'spotify-'+t.id,spotifyId:t.id,title:t.name.toLowerCase(),
     artist:t.artists.map(a=>a.name).join(', ').toLowerCase(),album:(t.album?.name||'').toLowerCase(),
     store:'https://open.spotify.com/track/'+t.id,thumb:cover,cover,src,
     fullDuration:t.duration_ms/1000,duration:30,bpm:84,lines:[],preview:true,pending:!src});
 }
 return {songs,next:tracks.next&&offset<1000?offset+10:null};
}

export function spotifySetting(section,key,toast){
 const row=document.createElement('button');
 row.type='button';row.className='option';row.id='spotifyConnect';
 function draw(){
   row.innerHTML='<span>spotify<small>'+(connected(key)?'search and playback connected':'search and control playback')+'</small></span><span class="text">'+(connected(key)?'disconnect':'connect')+'</span>';
 }
 draw();section.append(row);
 row.onclick=async()=>{
   if(connected(key)){disconnect();draw();toast('spotify disconnected');return}
   row.disabled=true;
   try{
     const url=await authorization(key);
     if(row.isConnected)location.assign(url);
   }catch(error){toast(error.message)}
   finally{row.disabled=false}
 };
}
