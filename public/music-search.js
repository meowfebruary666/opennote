const regions='ar au at be br bg ca cl cn co cr hr cy cz dk do ec eg ee fi fr de gh gr hk hu is in id ie il it jp ke kr lv lt lu my mt mx nl nz ng no pe ph pl pt ro sa sg sk si za es se ch tw th tr ua ae gb us vn'.split(' ');

export function musicSearch(change){
 const bar=document.createElement('div');
 bar.id='musicSearch';
 bar.innerHTML='<button type="button" aria-pressed="true">songs</button><button type="button" aria-pressed="false">artists</button><select aria-label="apple music region"><option value="">hu + us + uk</option></select>';
 const [songs,artists]=bar.querySelectorAll('button');
 const select=bar.querySelector('select');
 const names=Intl.DisplayNames&&new Intl.DisplayNames('en',{type:'region'});
 const options=regions.map(code=>new Option(names?.of(code.toUpperCase()).toLowerCase()||code,code));
 select.append(...options.sort((a,b)=>a.text.localeCompare(b.text)));
 document.querySelector('#catalog').before(bar);
 function mode(byArtist){
   songs.setAttribute('aria-pressed',String(!byArtist));
   artists.setAttribute('aria-pressed',String(byArtist));
   document.querySelector('#query').placeholder=byArtist?'search artists':'search apple music';
 }
 songs.onclick=()=>{mode(false);change()};
 artists.onclick=()=>{mode(true);change()};
 select.onchange=change;
 return {select,mode,get artists(){return artists.getAttribute('aria-pressed')==='true'}};
}

export function artistRows(area,artists,choose){
 area.replaceChildren();
 if(!artists.length)area.textContent='no artists found. try another region or spelling.';
 for(const artist of artists){
   const row=document.createElement('button');
   row.className='artistResult';
   const name=document.createElement('strong');
   name.textContent=artist.name;
   const action=document.createElement('span');
   action.textContent='artist →';
   row.append(name,action);
   row.onclick=()=>choose(artist);
   area.append(row);
 }
}
