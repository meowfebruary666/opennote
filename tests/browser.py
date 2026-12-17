from playwright.sync_api import sync_playwright
from pathlib import Path
import secrets,sys
import os, shutil, tempfile, subprocess, time, urllib.request, atexit
temp = tempfile.TemporaryDirectory()
# Keep the account and sharing tests independent of Spotify's availability.
stub = '''
import server, uvicorn
uvicorn.run(server.app,host="127.0.0.1",port=3123,access_log=False)
'''
server = subprocess.Popen([sys.executable,'-c',stub], env={**os.environ,'OPENNOTE_DB':temp.name+'/accounts.sqlite3','PORT':'3123'})
atexit.register(server.terminate)
for _ in range(60):
 if server.poll() is not None: raise RuntimeError('test server unavailable')
 try:
  urllib.request.urlopen('http://localhost:3123/music/api/me',timeout=.5).close()
  break
 except OSError:
  time.sleep(.1)

url='http://localhost:3123/music/'
password=secrets.token_urlsafe(24)
errors=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'))
 def browser():
  p=b.new_page(viewport=dict(width=390,height=844),reduced_motion='reduce')
  p.set_default_timeout(3800)
  p.on('pageerror',lambda e: errors.append(str(e)))
  p.route("https://p.scdn.co/**",lambda route:route.fulfill(path="tests/fixtures/import.mp3",content_type="audio/mpeg"))
  p.route("**/music/api/lyrics",lambda route:route.fulfill(json={'lyrics':None}))
  p.goto(url)
  p.click('#welcome .guest')
  p.wait_for_selector('#session .pill')
  return p
 def join(p,name):
  p.click('#session .pill')
  p.fill('[name=name]',name)
  p.fill('[name=genres]','indie rock, soul')
  p.fill('[name=password]',password)
  p.click('[data-policy=terms]')
  p.click('#legal button')
  p.check('[name=terms]')
  p.click('form .pill:visible')
  p.wait_for_selector('#session .pill',state='detached')
  p.wait_for_selector('#who:text-is("'+name+'")')
 def leave(p):
  p.click('[data-page=profile]')
  p.click('#delete')
  p.click('#content .danger')
  p.wait_for_selector('#session .pill')
 def check_caption(p,font):
  p.wait_for_selector('#lyrics h2')
  assert p.eval_on_selector('#lyrics h2',"""(el,font)=>{
    const box=el.getBoundingClientRect(), style=getComputedStyle(el);
    return style.textAlign==='right'&&style.fontFamily.startsWith(font)&&
      box.right>innerWidth*.89&&box.right<=innerWidth&&box.top<innerHeight*.15&&
      box.left>=document.querySelector('#close').getBoundingClientRect().right;
  }""",font)
 def centered(page):
  page.wait_for_selector('#player[data-layout=centered] #world')
  assert page.is_visible('#sceneArt')
  assert page.eval_on_selector('#world',"""img=>{
   const r=img.getBoundingClientRect();
   return Math.abs(r.width-r.height)<1 && Math.abs(r.width-Math.min(innerWidth,innerHeight))<1 &&
    Math.abs(r.left+r.right-innerWidth)<1 && Math.abs(r.top+r.bottom-innerHeight)<1;
  }""")
 p=browser()
 # Load the actual faces used in the lyric box, including manual choices.
 assert p.evaluate("""async ()=>{
   const {lettering}=await import('./artwork.js');
   const el=document.querySelector('#lyrics'),h=el.querySelector('h2');
   const families=new Set();
   for(let i=0;i<lettering.length;i++){
     el.dataset.font=i;
     const family=getComputedStyle(h).fontFamily.split(',')[0];
     const loaded=await document.fonts.load('32px '+family,'songs');
     if(!loaded.length)throw Error('missing font '+family);
     families.add(family);
   }
   return families.size;
 }""")==30
 assert p.locator('.note').count()==0
 p.click('#homeText')
 p.fill('#noteText','Hello <i>music</i> 🎵')
 p.click('#content .pill')
 p.wait_for_selector('#featured')
 p.reload()
 p.wait_for_selector('#featured')
 assert p.inner_text('.noteLine')=='hello <i>music</i> 🎵'
 assert p.locator('#featured i').count()==0
 p.click('#homeText')
 p.click('#removeText')
 p.wait_for_selector('#featured',state='detached')
 p.evaluate('localStorage.setItem("opennote-guest-note","2")')
 p.reload()
 p.click('#addNote')
 assert p.locator('.row').count()==4
 assert p.locator('.row small').all_inner_texts() and all('spotify preview' in text for text in p.locator('.row small').all_inner_texts())
 assert p.evaluate("""async()=>{
  const {metadata,spotifyId,resolveNote}=await import('./spotify.js');
  const id='6RUKPb4LETWmmr3iAEQktW', url='https://open.spotify.com/track/'+id;
  if(spotifyId('spotify:track:'+id)!==id||spotifyId(url+'?si=test')!==id)return false;
  try{spotifyId(url.replace('.com/','.com.invalid/'));return false}catch{}
  const meta=(name,value)=>'<meta property="'+name+'" content="'+value+'">';
  const html=meta('og:url',url)+meta('og:title','sample')+meta('og:description','artist')+
    meta('og:type','music.song')+meta('og:audio','https://invalid.example/file');
  const profile={spotify:{spotifyId:id,noteStart:3}};
  await resolveNote(profile,[],async()=>{throw Error()});
  return !metadata(id,html).src&&profile.spotify.store===url&&profile.spotify.noteStart===3;
 }"""
 )
 p.fill('#query','karma police radiohead')
 p.click('#catalog')
 p.wait_for_selector('.row strong:text-is("karma police")')
 assert len(p.context.pages)==1
 assert p.is_visible('#fullCatalog')
 assert p.evaluate("""async()=>{
   const {resolveNote}=await import('./spotify.js');
   const p={spotify:{appleId:123,title:'Karma Police',artist:'Radiohead',album:'OK Computer',noteStart:5}};
   await resolveNote(p,[],async()=>{throw Error()});
   return p.spotify.spotifyId==='63OQupATfueTdZMWTxW03A'&&p.spotify.noteStart===0;
 }""")
 p.fill('#query','love')
 p.click('#catalog')
 p.wait_for_selector('.moreSongs')
 assert p.locator('.row').count()==24
 p.click('.moreSongs')
 assert p.locator('.row').count()>24
 playlist='37i9dQZEVXbMDoHDwVN2tF'
 p.route('**/music/api/spotify',lambda r:r.fulfill(json={'uri':'spotify:playlist:'+playlist,'trackList':[dict(uri='spotify:track:2FRnf9qhLbvw8fu4IBXx78',title='a missing record',subtitle='sample')]}))
 p.fill('#query','spotify:playlist:'+playlist)
 p.click('#catalog')
 p.wait_for_selector('.row strong:text-is("a missing record")')
 p.fill('#query','missing record')
 p.click('#catalog')
 p.wait_for_selector('.row strong:text-is("a missing record")')
 p.unroute('**/music/api/spotify')
 p.fill('#query','afterglow')
 assert p.locator('.row').count()==0
 p.click('[data-page=home]')
 name='ash'+secrets.token_hex(3)
 join(p,name)
 p.click('[data-page=music]')
 p.click('#writeText')
 p.fill('#noteText','on repeat')
 p.click('#content .pill')
 p.wait_for_selector('#textPreview')
 p.fill('#query','all i need')
 p.click('.use')
 p.fill('#clipStart','122.5')
 p.click('#clipPicker .confirm')
 p.wait_for_selector('#home:not([hidden])')
 assert p.inner_text('#featured .title')=='all i need'
 p.click('[data-page=profile]')
 p.set_input_files('#photoFile','public/covers/currents.jpg')
 p.click('#savePhoto')
 p.wait_for_selector('#photoButton img')
 p.click('#updates')
 p.fill('#email','example@example.invalid')
 p.fill('#display','orchid')
 p.click('#sharing')
 p.click('form .pill:visible')
 p.wait_for_function('()=>document.querySelector("#notice").textContent==="changes saved"')
 p.reload()
 p.wait_for_selector('#session .pill',state='detached')
 p.click('[data-page=profile]')
 assert p.input_value('#email')=='example@example.invalid'
 p.click('#updates')
 p.click('form .pill:visible')
 p.wait_for_function('()=>document.querySelector("#notice").textContent==="changes saved"')
 assert p.input_value('#email')==''
 other=browser()
 join(other,'bea'+secrets.token_hex(3))
 assert other.locator('.note').count()==0 and other.is_visible('#addNote')
 other.click('.addFriend')
 other.fill('#friend',name)
 other.click('.invite button')
 other.wait_for_selector('.connection')
 other.click('[data-page=home]')
 assert other.locator('.note').count()==0 and other.is_visible('#addNote')
 p.click('[data-page=profile]')
 p.click('.connection button:text-is("accept")')
 p.wait_for_selector('.connection button:text-is("remove")')
 p.click('[data-page=home]')
 p.wait_for_selector('.note:not(#featured)')
 assert p.inner_text('#who')=='orchid'
 assert 'no note' in p.inner_text('.note:not(#featured)')
 other.click('[data-page=home]')
 other.wait_for_selector('.note:not(#featured)')
 assert 'on repeat' in other.inner_text('.note:not(#featured)')
 assert 'orchid' in other.inner_text('.note:not(#featured)')
 assert 'all i need' in other.inner_text('.note:not(#featured)')
 other.click('.note:not(#featured)')
 assert other.inner_text('#track')=='all i need'
 other.click("#use")
 assert other.input_value("#clipStart")=="122.5"
 other.click("#clipPicker .cancel")
 other.click('#close')
 other.click('[data-page=profile]')
 other.click('.connection button:text-is("remove")')
 other.wait_for_selector('.connection',state='detached')
 p.click('[data-page=home]')
 p.wait_for_selector('.note:not(#featured)',state='detached')
 p.click('[data-page=profile]')
 leave(other)
 p.click('#logout')
 p.wait_for_selector('#session .pill')
 p.click('#session button.text')
 p.fill('[name=name]',name)
 p.fill('[name=password]',password)
 p.click('form .pill:visible')
 p.wait_for_selector('#session .pill',state='detached')
 p.click('[data-page=music]')
 p.click('#import')
 p.set_input_files('#file',str(Path('tests/fixtures/import.mp3').resolve()))
 p.wait_for_selector('#framing img')
 assert p.input_value('#by')=='test artist'
 assert p.input_value('#name')=='test import'
 p.fill('#name','<b>my song</b>')
 p.fill('#words','[00:00]first line\n[00:03.5]second line')
 p.click('form .pill:visible')
 p.wait_for_selector('.remove')
 p.click('.songInfo')
 centered(p)
 p.click('#close')
 p.click('.edit')
 p.set_input_files('#artfile',str(Path('public/covers/currents.jpg').resolve()))
 p.wait_for_selector('#content .pill:enabled')
 p.click('.aim',position={'x':145,'y':90})
 p.select_option('#typeface','2')
 p.click('#content .pill')
 p.wait_for_selector('#content .pill', state='detached')
 p.click('.songInfo')
 p.wait_for_function('()=>document.querySelector("audio").currentTime>0.1')
 assert p.inner_text('#lyrics h2').strip()=='first line'
 p.evaluate('document.querySelector("audio").currentTime=4')
 p.wait_for_function('()=>document.querySelector("#lyrics h2").innerText.trim()==="second line"')
 p.click('#use')
 p.fill('#clipStart','1.5')
 p.click('#clipPicker .confirm')
 # The player closes after the account and IndexedDB writes finish.
 p.wait_for_selector('#home:not([hidden])')
 assert p.inner_text('#featured .title')=='<b>my song</b>'
 p.reload()
 p.wait_for_selector('#session .pill',state='detached')
 assert p.inner_text('#featured .title')=='<b>my song</b>'
 p.click('#featured')
 p.wait_for_function('()=>document.querySelector("audio").currentTime>=1.5')
 p.wait_for_function('()=>document.querySelector("#world").naturalWidth>0')
 def fills_screen(page):
  page.wait_for_function("""()=>{
    const scene=document.querySelector('#sceneArt');
    const art=scene.hidden?document.querySelector('#world'):scene;
    const r=art.getBoundingClientRect();
    return art.parentElement.style.opacity==='1' && r.left<=0 && r.top<=0 &&
      r.right>=innerWidth && r.bottom>=innerHeight;
  }""")
 fills_screen(p)
 assert p.eval_on_selector('#world','img=>img.clientHeight===innerHeight && img.clientWidth===img.clientHeight')
 assert p.locator('.transport,.controls,#seek,#prev,#next').count()==0
 p.click('#wordsButton')
 p.click('#lyricActions button:text-is("hide lyrics")')
 assert p.is_visible('#dateline') and not p.is_visible('#lyrics')
 p.click('#wordsButton')
 p.click('#lyricActions button:text-is("show lyrics")')
 assert p.is_visible('#lyrics') and not p.is_visible('#dateline')
 assert p.get_attribute('#lyrics','data-font')=='2'
 check_caption(p,'fraunces')
 assert p.eval_on_selector('#world','img=>img.src.startsWith("blob:") && img.offsetLeft < -0.5*innerWidth && img.offsetLeft+img.clientWidth>=innerWidth')
 p.click('#toggle')
 assert p.eval_on_selector('audio','a=>a.paused')
 p.keyboard.press('m');p.keyboard.press('r')
 assert p.eval_on_selector('audio','a=>a.muted&&a.loop')
 p.mouse.move(320,400);p.mouse.down();p.mouse.move(60,400,steps=6);p.mouse.up()
 p.keyboard.press('ArrowRight')
 assert p.inner_text('#track')=='<b>my song</b>'
 assert p.eval_on_selector('audio','a=>a.paused')
 p.click('#close')
 p.click('[data-page=music]')
 p.click('.remove')
 p.click('#content .danger')
 p.wait_for_selector('.remove',state='detached')
 leave(p)
 def trackLyrics(route):
  query=route.request.post_data_json
  if 'recording' not in query:
   assert query['artist'] and query['title'] and 'file' not in query
   words="- text: first cue\n  start_ms: 84700\n  end_ms: 86650\n  words:\n  - text: first\n    start_ms: 84700\n  - text: cue\n    start_ms: 85750"
   return route.fulfill(json={'lyrics':dict(id=8,timed=True,text='[01:24.70]first cue',alternate=words)})
  recording=query['recording']
  offset={34274747:84.7,571255:130.3,303911:170.47,33984:121.5}[recording]
  def mark(t):return f'[{int(t//60):02d}:{t%60:05.2f}]'
  text=mark(offset)+'first cue\n'+mark(offset+2)+'second cue'
  route.fulfill(json={'lyrics':dict(id=recording,timed=True,text=text)})
 p.route("**/music/api/lyrics",trackLyrics)
 p.goto(url+'?preview=exit-music')
 p.wait_for_selector('#player.lightCover #lyrics[aria-label=lyrics]')
 assert 'exit music' in p.inner_text('#track')
 assert p.is_visible('#fullTrack')
 p.evaluate("window.linkCapture='';HTMLAnchorElement.prototype.click=function(){window.linkCapture=this.href}")
 p.click('#fullTrack')
 assert p.evaluate('window.linkCapture')=='https://open.spotify.com/track/4Na0siMtWOW9pJoWJ1Ponv'
 assert p.inner_text('#lyrics h2').strip()=='first cue'
 check_caption(p,'manrope')
 assert p.eval_on_selector('audio','a=>a.paused')
 assert p.is_visible('#wordsButton')
 assert p.eval_on_selector('#world',"""img=>img.src.endsWith('ok-computer-portrait.png') &&
  img.clientWidth>=innerWidth && img.clientHeight>=innerHeight && img.offsetLeft>=-4""")
 p.click('#toggle')
 p.wait_for_function('()=>document.querySelector("audio").currentTime>0.1')
 p.wait_for_selector('#lyrics h2:not(.still) span')
 p.evaluate('document.querySelector("audio").currentTime=4')
 p.wait_for_function('()=>document.querySelector("#lyrics h2").innerText.trim()==="second cue"')
 p.set_viewport_size(dict(width=1200,height=800))
 p.wait_for_function('()=>document.querySelector("#world").src.endsWith("ok-computer.jpg")')
 check_caption(p,'manrope')
 p.click('#close')
 assert p.url==url
 p.set_viewport_size(dict(width=320,height=568))
 p.route("https://i.scdn.co/**",lambda route:route.fulfill(path="public/covers/currents.jpg",headers={"Access-Control-Allow-Origin":"*"},content_type="image/jpeg"))
 for slug,font in [('good-morning','fred'),('currents','fraunces'),('in-rainbows','barlowcondensed')]:
  p.goto(url+'?preview='+slug)
  p.wait_for_selector('#lyrics[aria-label=lyrics]')
  check_caption(p,font)
  if slug in ('in-rainbows','good-morning'):centered(p)
  else:fills_screen(p)
  if slug=='currents':
   assert p.get_attribute('#world','src').endswith('covers/currents.jpg')
   assert p.eval_on_selector('#world','img=>img.clientWidth===img.clientHeight && img.clientHeight>innerHeight')
  if slug=='in-rainbows':
   p.set_viewport_size(dict(width=844,height=390))
   p.wait_for_function('()=>document.querySelector("#world").clientWidth===390')
   centered(p)
  assert p.eval_on_selector('#lyrics','el=>el.scrollHeight<=el.clientHeight+1')
  p.click('#close')
 # A chorus selected from the full transcript must reopen on the preview clock.
 h=browser()
 sample='[00:30.00]repeat this phrase\n[00:34.00]another line\n[02:01.50]intro\n[02:03.75]repeat this phrase\n[02:05.00]another line'
 h.route('**/music/api/lyrics',lambda r:r.fulfill(json={'lyrics':dict(id=33984,timed=True,text=sample)}))
 h.click('[data-page=music]')
 h.fill('#query','all i need')
 h.click('.use')
 h.wait_for_selector('#clipPicker .highlight:text-is("highlight")')
 assert h.input_value('#clipStart')=='123.5'
 h.click('#clipPicker .confirm')
 h.wait_for_selector('#featured')
 h.reload()
 h.click('#featured')
 h.wait_for_function('()=>document.querySelector("audio").currentTime>=2 && !document.querySelector("audio").paused')
 h.wait_for_function('()=>document.querySelector("#lyrics h2").innerText.trim()==="repeat this phrase"')
 h.click('#close')
 assert not errors,errors
 print('browser tests passed')
server.terminate()
server.wait()
temp.cleanup()
