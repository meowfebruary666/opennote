from playwright.sync_api import sync_playwright
from pathlib import Path
import secrets,sys
import os, shutil, tempfile, subprocess, time, urllib.request, atexit
temp = tempfile.TemporaryDirectory()
# Keep the account and sharing tests independent of Apple's availability.
stub = '''
import server, uvicorn
def lookup(song_id):
 assert song_id==1109715293
 return dict(appleId=song_id,id="apple-1109715293",albumId=1109714933,artist="radiohead",
             album="in rainbows",title="all i need",bpm=88,preview=True,lines=[],duration=30,
             cover="covers/in-rainbows.jpg",src="https://audio-ssl.itunes.apple.com/itunes-assets/example.m4a",
             store="https://music.apple.com/us/album/1109714933?i=1109715293")
server.lookup=lookup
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
  p.route("https://audio-ssl.itunes.apple.com/**",lambda route:route.fulfill(path="tests/fixtures/import.mp3",content_type="audio/mpeg"))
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
  p.click('[data-panel-link=settings]')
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
   const {lettering,fontFamilies}=await import('./artwork.js');
   const el=document.querySelector('#lyrics'),h=el.querySelector('h2');
   const families=new Set();
   for(let i=0;i<lettering.length;i++){
     el.dataset.font=i;
     const family=getComputedStyle(h).fontFamily.split(',')[0];
     if(family!==fontFamilies[i])throw Error('preview mismatch '+family);
     const loaded=await document.fonts.load('32px '+family,'songs');
     if(i>=30&&!(await document.fonts.load('32px '+family,'őű')).length)throw Error('missing accents '+family);
     if(!loaded.length)throw Error('missing font '+family);
     families.add(family);
   }
   return families.size;
 }""")==50
 # Render uncurated covers through the same image loader and framing as the player.
 assert p.evaluate("""async ()=>{
   const {showArt}=await import('./artwork.js');
   const panel=document.createElement('div');
   panel.style.cssText='position:fixed;width:390px;height:844px;visibility:hidden';
   panel.innerHTML='<div><canvas></canvas><img></div>';
   document.body.append(panel);
   const img=panel.querySelector('img'),cover=document.createElement('canvas');
   cover.width=cover.height=512;
   const ctx=cover.getContext('2d');
   ctx.fillStyle='#211c33';
   ctx.fillRect(0,0,512,512);
   ctx.fillStyle='white';
   async function frame(extra={}){
     const stop=showArt(img,{cover:cover.toDataURL(),...extra},null,true);
     await img.decode();
     await new Promise(requestAnimationFrame);
     const result=[panel.dataset.layout,img.clientHeight,parseInt(img.style.left)];
     stop();
     return result;
   }
   ctx.fillRect(355,125,108,185);
   const [layout,height,x]=await frame();
   ctx.fillRect(32,135,80,180);
   const [wide,side]=await frame();
   const [manual,full]=await frame({manualFocus:true,focus:[.5,.5]});
   panel.remove();
   return layout==='full' && height===844 && x+355*844/512>=0 && x+463*844/512<=390 &&
     wide==='centered' && side===390 && manual==='full' && full===844;
 }""")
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
 assert p.locator('.row small').all_inner_texts() and all('apple music preview' in text for text in p.locator('.row small').all_inner_texts())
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
 p.fill('#clipStart','2.5')
 p.click('#clipPicker .confirm')
 p.wait_for_selector('#home:not([hidden])')
 assert p.inner_text('#featured .title')=='all i need'
 p.click('[data-page=profile]')
 p.click('[data-panel-link=profile]')
 p.set_input_files('#photoFile','public/covers/currents.jpg')
 p.click('#savePhoto')
 p.wait_for_selector('#photoButton img')
 p.fill('#display','orchid')
 p.fill('#bio','listening to radiohead')
 p.check('#shareBio')
 p.click('#settings .pill')
 p.wait_for_selector('.account strong:text-is("orchid")')
 p.click('.panelBack')
 p.click('[data-panel-link=settings]')
 p.click('[data-panel-link=privacy]')
 p.click('#updates')
 p.fill('#email','example@example.invalid')
 p.click('#sharing')
 p.click('form .pill:visible')
 p.wait_for_function('()=>document.querySelector("#notice").textContent==="changes saved"')
 p.reload()
 p.wait_for_selector('#session .pill',state='detached')
 p.click('[data-page=profile]')
 p.click('[data-panel-link=settings]')
 p.click('[data-panel-link=privacy]')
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
 p.click('[data-panel-link=friends]')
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
 other.click('.note .viewName')
 assert other.inner_text('.about')=='listening to radiohead'
 other.click('#dismiss')
 other.click('.note .title')
 assert other.inner_text('#track')=='all i need'
 other.click('#close')
 other.click('[data-page=profile]')
 other.click('[data-panel-link=friends]')
 other.click('.connection button:text-is("remove")')
 other.wait_for_selector('.connection',state='detached')
 p.click('[data-page=home]')
 p.wait_for_selector('.note:not(#featured)',state='detached')
 p.click('[data-page=profile]')
 leave(other)
 p.click('[data-panel-link=settings]')
 p.click('[data-panel-link=signin]')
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
 p.click('#featured .title')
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
   words="- text: first cue\n  start_ms: 30050\n  end_ms: 32000\n  words:\n  - text: first\n    start_ms: 30050\n  - text: cue\n    start_ms: 31100"
   return route.fulfill(json={'lyrics':dict(id=8,timed=True,text='[00:30.05]first cue',alternate=words)})
  recording=query['recording']
  offset={34274747:30.05,571255:44.7,303911:153,33984:29.8}[recording]
  def mark(t):return f'[{int(t//60):02d}:{t%60:05.2f}]'
  text=mark(offset)+'first cue\n'+mark(offset+2)+'second cue'
  route.fulfill(json={'lyrics':dict(id=recording,timed=True,text=text)})
 p.route("**/music/api/lyrics",trackLyrics)
 p.goto(url+'?preview=exit-music')
 p.wait_for_selector('#player.lightCover #lyrics[aria-label=lyrics]')
 assert 'exit music' in p.inner_text('#track')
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
 p.route("https://is1-ssl.mzstatic.com/**",lambda route:route.fulfill(path="public/covers/currents.jpg",headers={"Access-Control-Allow-Origin":"*"},content_type="image/jpeg"))
 for slug,font in [('good-morning','fred'),('currents','fraunces'),('in-rainbows','barlowcondensed')]:
  p.goto(url+'?preview='+slug)
  p.wait_for_selector('#lyrics[aria-label=lyrics]')
  check_caption(p,font)
  if slug=='in-rainbows':centered(p)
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
 assert not errors,errors
 print('browser tests passed')
server.terminate()
server.wait()
temp.cleanup()
