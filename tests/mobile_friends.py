"""Run the mobile source in two isolated browser contexts against the real API."""
from pathlib import Path
import os
import shutil
import sys
import tempfile
from urllib.parse import urlparse

from fastapi.testclient import TestClient
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
origin = 'https://appassets.androidplatform.net'
backend = 'https://notes.test'


def serve(route):
    req = route.request
    path = urlparse(req.url).path
    if req.url.startswith(backend+'/music/mobile/'):
        headers = {k:v for k,v in req.headers.items() if k in ('authorization','content-type','origin')}
        headers.setdefault('origin',origin)
        response = api.request(req.method,path,headers=headers,content=req.post_data)
        route.fulfill(status=response.status_code,headers=dict(response.headers),body=response.content)
        return
    if req.url.startswith('https://audio-ssl.itunes.apple.com/'):
        route.fulfill(path=root/'tests/fixtures/import.mp3',content_type='audio/mpeg')
        return
    if not req.url.startswith(origin+'/'):
        route.abort()
        return
    if path == '/public/index.html':
        html = (root/'public/index.html').read_text().replace('<head>',f'<head><meta name="friends-origin" content="{backend}">')
        html = html.replace('src="app.js"></script>', 'src="/packaging/mobile.js"></script><script type="module" src="app.js"></script>')
        route.fulfill(content_type='text/html',body=html)
        return
    file = (root/path.lstrip('/')).resolve()
    if file.is_relative_to(root) and file.is_file():
        route.fulfill(path=file)
    else:
        route.abort()


def device(name,share):
    p=browser.new_page(viewport={'width':390,'height':844},reduced_motion='reduce')
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.set_default_timeout(6000)
    p.route('**/*',serve)
    p.goto(origin+'/public/index.html')
    p.click('#session .pill')
    p.fill('[name=name]',name)
    p.fill('[name=password]','test-only-password')
    p.fill('[name=genres]','rock')
    p.check('[name=terms]')
    p.click('#content .pill')
    p.click('.addFriend')
    p.click('text=enable username requests')
    if share:
        p.check('#content [type=checkbox]')
    p.click('#content .pill')
    expect(p.locator('#friends')).to_contain_text('your username · @'+name)
    return p


def refresh(p):
    p.evaluate('window.dispatchEvent(new Event("focus"))')


with tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
    os.environ['OPENNOTE_DB']=folder+'/friends.sqlite'
    import server
    api=TestClient(server.app,base_url=backend)
    errors=[]
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    alice=device('alice',False)
    bob=device('bob',False)
    alice.click('[data-page=profile]')
    alice.click('[data-panel-link=profile]')
    alice.fill('#bio','indie music <b>🎶</b>')
    alice.check('#shareBio')
    alice.click('#settings .actions .pill')
    expect(alice.locator('#notice')).to_have_text('changes saved')
    alice.click('.panelBack')
    alice.click('[data-panel-link=friends]')
    alice.fill('#friend','@BOB')
    alice.click('.invite button')
    expect(alice.locator('.connection')).to_contain_text('request sent')
    alice.click('[data-page=home]')
    alice.click('#homeText')
    alice.fill('#noteText','first note')
    alice.click('#content .pill')
    expect(alice.locator('.noteLine')).to_have_text('first note')
    expect(alice.locator('#featured .noteVisibility')).to_have_text('private · only you')
    refresh(bob)
    bob.wait_for_selector('.connection button:text-is("accept")')
    expect(bob.locator('.connection button.friendIdentity')).to_have_count(0)
    bob.click('.connection button:text-is("accept")')
    expect(bob.locator('.connection')).to_contain_text('remove')
    bob.click('.friendIdentity')
    expect(bob.locator('.about')).to_have_text('indie music <b>🎶</b>')
    expect(bob.locator('.about b,.personNote')).to_have_count(0)
    bob.click('#dismiss')
    bob.click('[data-page=home]')
    expect(bob.locator('.noteLine')).to_have_count(0)
    alice.click('#shareNote')
    alice.click('#content .pill')
    expect(alice.locator('#featured .noteVisibility')).to_have_text('shared with friends')
    refresh(bob)
    expect(bob.locator('.noteLine')).to_have_text('first note')
    alice.click('#homeText')
    alice.fill('#noteText','changed note')
    alice.click('#content .pill')
    expect(alice.locator('.noteLine')).to_have_text('changed note')
    bob.reload()
    expect(bob.locator('.noteLine')).to_have_text('changed note')
    server.lookup=lambda song_id: dict(appleId=song_id,id='apple-'+str(song_id),
        title='all i need',artist='radiohead',album='in rainbows',duration=30,
        preview=True,lines=[],bpm=88,cover='covers/in-rainbows.jpg',
        src='https://audio-ssl.itunes.apple.com/itunes-assets/example.m4a')
    alice.click('[data-page=music]')
    alice.fill('#query','all i need')
    alice.click('.use')
    alice.fill('#clipStart','2')
    alice.click('#clipPicker .confirm')
    expect(alice.locator('#featured .title')).to_have_text('all i need')
    refresh(bob)
    expect(bob.locator('.note .title')).to_have_text('all i need')
    bob.click('.note .title')
    expect(bob.locator('#track')).to_have_text('all i need')
    bob.wait_for_function('()=>document.querySelector("audio").currentTime>=2')
    bob.click('#close')
    alice.click('[data-page=profile]')
    bob.click('.note .viewName')
    expect(bob.locator('.about')).to_have_text('indie music <b>🎶</b>')
    expect(bob.locator('.personNote')).to_contain_text('changed note')
    alice.click('[data-panel-link=profile]')
    alice.fill('#bio',"there's nothing")
    alice.click('#settings .actions .pill')
    expect(alice.locator('#notice')).to_have_text('changes saved')
    refresh(bob)
    clip=bob.locator('.personView bio-video video')
    expect(clip).to_be_visible()
    expect(clip).to_have_js_property('videoWidth',576)
    expect(clip).to_have_js_property('paused',False)
    original=clip.element_handle()
    refresh(bob)
    expect(bob.locator('.personNote')).to_have_count(1)
    assert original.evaluate('v=>v.isConnected')
    alice.click('.panelBack')
    alice.click('[data-panel-link=settings]')
    alice.click('[data-panel-link=privacy]')
    alice.uncheck('#shareBio')
    alice.uncheck('#sharing')
    alice.click('#settings .actions .pill')
    expect(alice.locator('#notice')).to_have_text('changes saved')
    refresh(bob)
    expect(bob.locator('.noteLine')).to_have_count(0)
    expect(bob.locator('.note .title')).to_have_count(0)
    expect(bob.locator('.about')).to_have_text('no bio yet')
    expect(clip).to_have_count(0)
    assert original.evaluate('v=>!v.isConnected&&v.paused&&!v.hasAttribute("src")')
    expect(bob.locator('.personNote')).to_have_count(0)
    bob.click('#dismiss')
    bob.click('.addFriend')
    bob.click('.connection button:text-is("remove")')
    expect(bob.locator('.connection')).to_have_count(0)
    alice.click('.addFriend')
    alice.click('#inviteFriend')
    alice.check('#content [type=checkbox]')
    alice.click('#content .pill')
    invite=alice.input_value('#content textarea')
    bob.fill('#friend',invite)
    bob.click('.invite button')
    bob.click('#content .pill')
    expect(bob.locator('.connection')).to_contain_text('saved invite')
    bob.click('[data-page=home]')
    expect(bob.locator('.noteLine')).to_have_text('changed note')
    alice.click('#dismiss')
    alice.click('[data-page=profile]')
    alice.click('[data-panel-link=settings]')
    alice.click('#delete')
    alice.click('#content .danger')
    expect(alice.locator('#session .pill')).to_be_visible()
    with server.connect() as db:
        assert not db.execute("SELECT id FROM profiles WHERE name='alice'").fetchone()
    assert not errors,errors
    browser.close()
    print('two-device username requests, live notes, privacy and removal passed')
