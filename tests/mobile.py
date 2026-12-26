"""Run after building both archives. Requires Playwright WebKit and Chromium."""
from pathlib import Path
import json
import os
import shutil
import tempfile
import zipfile
import wave

from playwright.sync_api import sync_playwright, expect


def account(page, signup, password):
    page.click('#session .pill' if signup else '#session .text')
    page.fill('#content [name=name]', 'listener')
    page.fill('#content [name=password]', password)
    if signup:
        expect(page.locator('#content [name=display]')).to_have_value('visitor')
        page.fill('#content [name=display]', '  First Light  ')
        page.check('#content [name=terms]')
        page.fill('#content [name=genres]', 'psychedelic pop, rock')
    page.click('#content .pill')


def panel(page, name):
    page.click('[data-page=profile]')
    expect(page.locator('.menuItem strong')).to_have_text(['profile','friends','settings'])
    if name in ('privacy','signin'):
        page.click('[data-panel-link=settings]')
    page.click('[data-panel-link='+name+']')


def upgrade(page, url):
    page.goto(url)
    expect(page.locator('#welcome')).to_have_count(0)
    expect(page.locator('.greeting')).to_be_visible()
    page.click('#session .pill')
    page.fill('[name=name]','siberia')
    page.fill('[name=password]','upgrade-test-password')
    page.check('[name=terms]')
    page.click('#content .pill')
    assert page.locator('[name=genres]').evaluate('input=>input.validity.valueMissing')
    page.fill('[name=genres]','Rock, jazz, ROCK')
    page.click('#content .pill')
    expect(page.locator('#who')).to_have_text('siberia')
    panel(page,'profile')
    expect(page.locator('.badge-owner')).to_have_count(0)
    # Simulate the encrypted profile and session present before migration.
    page.evaluate("localStorage.removeItem('opennote-device-owner-v1')")
    page.reload()
    expect(page.locator('#who')).to_have_text('siberia')
    panel(page,'profile')
    expect(page.locator('.badge-owner')).to_be_visible()
    page.click('text=manage badges')
    page.fill('[name=label]','vinyl club')
    page.click('button[aria-label=disc]')
    page.click('[value=award]')
    expect(page.locator('.badge-custom')).to_have_text('vinyl club')
    page.click('text=your music style')
    expect(page.locator('[name=genres]')).to_have_value('rock, jazz')
    page.fill('[name=genres]', 'hip-hop, jazz')
    page.check('[name=reset]')
    page.click('#content .pill')
    page.reload()
    expect(page.locator('#who')).to_have_text('siberia')
    page.click('[data-page=music]')
    expect(page.locator('#genres button').first).to_have_text('hip-hop')
    expect(page.locator('.row strong').first).to_have_text('good morning')
    panel(page,'profile')
    expect(page.locator('.badge-custom')).to_have_text('vinyl club')
    page.click('text=manage badges')
    page.fill('[name=label]','vinyl club')
    page.click('[value=remove]')
    expect(page.locator('.badge-custom')).to_have_count(0)
    panel(page,'settings')
    page.click('#delete')
    page.click('#content .danger')
    expect(page.locator('#session .pill')).to_be_visible()


def cast_song(page,url):
    # The test recording is silent. Name cues here are unrelated to the song.
    with tempfile.TemporaryDirectory() as folder:
        silent=Path(folder)/'sample.wav'
        with wave.open(str(silent),'wb') as stream:
            stream.setparams((1,2,16000,0,'NONE',''))
            stream.writeframes(bytes(16000*2*31))
        page.goto(url)
        page.click('[data-page=music]')
        page.click('#import')
        page.set_input_files('#file',silent)
        expect(page.locator('#content .pill')).to_be_enabled()
        page.fill('#name','Spongebob, Patrick, Squidward, Sandy (feat. roastfellow)')
        page.fill('#by','Jack Caunter')
        page.fill('#words','[00:00]gary\n[00:14]<00:14>patrick <00:17.65>neptune\n[00:21]sandy\n[00:24]plankton\n[00:27]spongebob')
        page.click('#content .pill')
        row=page.locator('.row',has_text='jack caunter')
        row.locator('.use').click()
        photo=page.locator('.castPhoto img')
        expect(page.locator('#clipStart')).to_have_value('15')
        expect(photo).to_have_attribute('alt','patrick')
        expect(page.locator('#world')).to_be_hidden()
        page.click('#clipPicker .cancel')
        audio=page.locator('audio').first
        audio.evaluate('a=>a.pause()')
        assert 15<=audio.evaluate('a=>a.currentTime')<17.65
        for t,name in [(22,'sandy'),(25,'plankton'),(28,'spongebob'),(17.72,'king neptune'),(1,'gary'),(16,'patrick')]:
            audio.evaluate('(a,t)=>{a.currentTime=t}',t)
            expect(photo).to_have_attribute('alt',name)
            assert photo.evaluate('img=>img.decode().then(()=>img.naturalWidth>0)')
        page.click('#use')
        page.fill('#clipStart','1')
        page.click('#clipPicker .confirm')
        page.click('#featured .title')
        expect(photo).to_have_attribute('alt','gary')
        page.click('#close')
        expect(photo).to_have_count(0)
        page.click('[data-page=music]')
        page.locator('.row',has_text='new person').first.locator('.songInfo').click()
        expect(page.locator('#world')).to_be_visible()
        expect(photo).to_have_count(0)
        page.click('#close')


def artist_page(page, ios, url):
    artwork = 'https://is1-ssl.mzstatic.com/image/thumb/Music/100x100bb.jpg'
    album = dict(collectionId=5, collectionName='test album', trackCount=10, artworkUrl100=artwork)
    tracks = [dict(album, kind='song', artistId=1466296494, artistName='Lil Kubik a Creeper',
                   trackId=n, trackName=f'track {n}',
                   previewUrl=f'https://audio-ssl.itunes.apple.com/itunes-assets/{n}.m4a')
              for n in (1, 2)]
    if ios:
        page.evaluate("""({album,tracks})=>{
            window.webkit.messageHandlers.apple.postMessage=async path=>{
                const kind=new URLSearchParams(path.split('?')[1]).get('entity');
                return JSON.stringify({results:kind==='album'?[album]:tracks});
            };
        }""", dict(album=album, tracks=tracks))
    else:
        page.route('**/catalog/lookup?*', lambda r: r.fulfill(json={
            'results': [album] if 'entity=album' in r.request.url else tracks}))
    page.route('https://audio-ssl.itunes.apple.com/**', lambda r: r.fulfill(
        path=Path('tests/fixtures/import.mp3'), content_type='audio/mpeg'))
    page.click('[data-page=music]')
    page.fill('#query','lil kubik a creeper')
    page.click('#catalog')
    page.click('.artistResult')
    expect(page.locator('.artistHeading h1')).to_have_text('lil kubik a creeper')
    expect(page.locator('.artistSleeve')).to_have_css('opacity','1')
    expect(page.locator('.artistRow')).to_have_count(2)
    page.click('.artistSkip')
    expect(page.locator('.playingInfo strong')).to_have_text('track 2')
    page.click('[data-section=albums]')
    page.click('.artistItem')
    expect(page.locator('.albumBack')).to_contain_text('test album')
    expect(page.locator('.artistRow')).to_have_count(2)
    page.locator('.artistRow .icon').first.click()
    expect(page.locator('#clipPicker')).to_be_visible()
    page.click('#clipPicker .cancel')
    page.click('#close')
    expect(page.locator('#artistPage')).to_be_visible()
    page.click('.artistClose')
    expect(page.locator('#artistPage')).to_have_count(0)
    page.click('#musicSearch button:text-is("artists")')
    page.click('.artistResult')
    expect(page.locator('.artistRow')).to_have_count(2)
    page.click('.artistClose')
    assert page.url.split('#', 1)[0] == url and len(page.context.pages) == 1, page.url


def check(page, url, ios):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('https://lrclib.net/**',lambda r:r.fulfill(json=[],headers={'Access-Control-Allow-Origin':'*'}))
    page.goto(url + '#currents')
    cover = page.locator('#world')
    expect(page.locator('#sleeve')).to_have_css('opacity', '1')
    expect(cover).to_be_visible()
    assert cover.evaluate('el => el.naturalWidth') > 0
    assert cover.get_attribute('src').endswith('covers/currents.jpg')
    expect(page.locator('#syncStatus')).to_be_visible()
    page.click('#use')
    expect(page.locator('#clipStart')).to_be_visible()
    for control in ['#syncStatus','#use','#wordsButton']:
        expect(page.locator(control)).to_be_hidden()
    page.click('#clipPicker .cancel')
    for control in ['#syncStatus','#use','#wordsButton']:
        expect(page.locator(control)).to_be_visible()
    expect(page.locator('#lyrics h2')).to_have_text('new person, same old mistakes')
    page.click('#wordsButton')
    expect(page.locator('#syncHint')).to_contain_text('tap the line you hear')
    page.click('#lyricRows button:text-is("second cue")')
    expect(page.locator('#lyrics h2')).to_have_text('second cue')
    page.reload()
    expect(page.locator('#lyrics h2')).to_have_text('second cue')
    page.click('#wordsButton')
    expect(page.locator('#lyricActions a')).to_have_count(0)
    expect(page.locator('#lyricActions button:text-is("more by artist")')).to_be_visible()
    page.click('.timing button:text-is("earlier")')
    expect(page.locator('.timing output')).to_have_text('+0.25s')
    page.click('.timing button:text-is("reset")')
    expect(page.locator('#lyrics h2')).to_have_text('new person, same old mistakes')
    expect(page.locator('#songFont option')).to_have_count(51)
    page.select_option('#songFont','39')
    page.click('.fontPreview [aria-label="next font"]')
    expect(page.locator('#songFont')).to_have_value('40')
    assert page.locator('.fontPreview span').evaluate('el=>getComputedStyle(el).fontFamily.startsWith("lobster")')
    expect(page.locator('#lyrics')).to_have_attribute('data-font','40')
    page.click('#dismiss')
    page.reload()
    expect(page.locator('#lyrics')).to_have_attribute('data-font','40')
    page.click('#close')
    # A missing CORS header must not make an otherwise valid sleeve invisible.
    page.route('https://*.mzstatic.com/**', lambda r: r.fulfill(
        path=Path('public/covers/in-rainbows.jpg'), content_type='image/jpeg'))
    page.evaluate("location.hash='good-morning'")
    expect(page.locator('#sleeve')).to_have_css('opacity', '1')
    expect(cover).to_be_visible()
    assert cover.get_attribute('src').startswith('https://')
    page.click('#close')
    page.evaluate("location.hash=''")
    password = 'test-password-123'
    panel(page,'profile')
    page.fill('#display', 'Visitor')
    page.click('#settings button:text-is("save name")')
    expect(page.locator('.account strong')).to_have_text('visitor')
    page.reload()
    expect(page.locator('#who')).to_have_text('visitor')
    account(page, True, password)
    expect(page.locator('#who')).to_have_text('first light')
    page.click('#homeText')
    page.fill('#noteText', 'afternoon playlist')
    page.click('#content .pill')
    expect(page.locator('.noteLine')).to_have_text('afternoon playlist')
    page.click('#addNote')
    page.locator('.row', has_text='new person').locator('.use').click()
    page.fill('#clipStart','3.5')
    page.click('#clipPicker .confirm')
    expect(page.locator('#featured .title')).to_contain_text('new person')
    expect(page.locator('#featured .noteVisibility')).to_have_text('private · only you')
    if page.locator('#shareNote').inner_text()=='share a copy':
        page.click('#shareNote')
        expect(page.locator('#content input[type=checkbox]')).to_be_checked()
        page.click('#dismiss')
    panel(page,'profile')
    expect(page.locator('.badge-member')).to_be_visible()
    expect(page.locator('.badge-writer')).to_be_visible()
    expect(page.locator('.badge-listener')).to_be_visible()
    expect(page.locator('.badge-verified')).to_have_count(0)
    expect(page.locator('.cloudAccess,.cloudLink,#session a')).to_have_count(0)
    page.click('.addFriend')
    expect(page.locator('#friend')).to_be_focused()
    page.click('#inviteFriend')
    page.check('#content [type=checkbox]')
    page.click('#content .pill')
    page.wait_for_selector('#content textarea')
    invite=page.input_value('#content textarea')
    assert invite.startswith('on1.')
    page.click('#dismiss')
    panel(page,'signin')
    page.click('#logout')
    page.click('#session .pill')
    page.fill('[name=name]','otherfriend')
    page.fill('[name=password]',password)
    page.fill('[name=genres]','jazz')
    page.check('[name=terms]')
    page.click('#content .pill')
    page.click('.addFriend')
    page.fill('#friend',invite)
    page.click('.invite button')
    expect(page.locator('#content h2')).to_have_text('add @listener?')
    page.click('#content .pill')
    expect(page.locator('.connection strong')).to_have_text('@listener')
    page.reload()
    expect(page.locator('.noteLine')).to_have_text('afternoon playlist')
    expect(page.locator('.note .title')).to_contain_text('new person')
    page.click('.addFriend')
    page.click('.connection button:text-is("remove")')
    expect(page.locator('.connection')).to_have_count(0)
    panel(page,'settings')
    page.click('#delete')
    page.click('#content .danger')
    account(page,False,password)
    expect(page.locator('#who')).to_have_text('first light')
    panel(page,'profile')
    page.set_input_files('#photoFile','public/covers/currents.jpg')
    page.click('#savePhoto')
    expect(page.locator('#photoButton img')).to_be_visible()
    page.evaluate('sessionStorage.clear()')
    page.reload()
    expect(page.locator('#who')).to_have_text('first light')
    expect(page.locator('#featured .face img')).to_be_visible()
    panel(page,'profile')
    expect(page.locator('.account strong')).to_have_text('first light')
    expect(page.locator('.account small')).to_have_text('@listener')
    page.fill('#display', '')
    page.click('#settings .actions .pill')
    expect(page.locator('.account strong')).to_have_text('listener')
    page.fill('#bio','there’s nothing')
    video=page.locator('bio-video video')
    video.scroll_into_view_if_needed()
    expect(video).to_have_js_property('videoWidth',576)
    expect(video).to_have_js_property('paused',False)
    assert video.evaluate('v=>v.loop&&v.muted&&v.playsInline&&v.duration>22')
    video.evaluate('v=>{ v.currentTime=v.duration-.2 }')
    page.wait_for_timeout(1000)
    assert video.evaluate('v=>!v.paused && v.currentTime>0 && v.currentTime<3')
    page.click('.clipSound')
    expect(video).to_have_js_property('muted',False)
    page.click('.clipPlay')
    expect(video).to_have_js_property('paused',True)
    page.fill('#bio',"there's nothing else")
    expect(video).to_have_count(0)
    page.fill('#bio','Music and 🦀')
    page.fill('#display', 'summer')
    page.click('#settings .actions .pill')
    expect(page.locator('.account strong')).to_have_text('summer')
    expect(page.locator('#bio')).to_have_value('music and 🦀')
    page.click('.panelBack')
    page.click('[data-panel-link=settings]')
    expect(page.locator('.menuItem strong')).to_have_text(['privacy settings','sign in options','delete account'])
    page.click('#delete')
    page.click('#content .pill')
    page.click('[data-panel-link=signin]')
    page.uncheck('#remember')
    expect(page.locator('#remember')).to_be_enabled()
    page.reload()
    expect(page.locator('#session .pill')).to_be_visible()
    account(page,False,password)
    panel(page,'profile')
    expect(page.locator('#bio')).to_have_value('music and 🦀')
    panel(page,'signin')
    expect(page.locator('#remember')).not_to_be_checked()
    page.check('#remember')
    expect(page.locator('#remember')).to_be_enabled()
    page.reload()
    expect(page.locator('#who')).to_have_text('summer')
    panel(page,'signin')
    page.click('#logout')
    expect(page.locator('#session .pill')).to_be_visible()
    page.reload()
    expect(page.locator('#session .pill')).to_be_visible()
    expect(page.locator('#who')).to_have_text('visitor')
    expect(page.locator('.noteLine')).to_have_count(0)
    stored = page.evaluate('JSON.stringify(localStorage)')
    assert password not in stored and 'afternoon playlist' not in stored
    account(page, False, 'incorrect-password')
    expect(page.locator('#content .error')).to_contain_text('check your username')
    page.fill('#content [name=password]', password)
    page.click('#content .pill')
    expect(page.locator('#who')).to_have_text('summer')
    expect(page.locator('#featured .face img')).to_be_visible()
    expect(page.locator('.noteLine')).to_have_text('afternoon playlist')
    expect(page.locator('#featured .title')).to_contain_text('new person')
    panel(page,'profile')
    panel(page,'settings')
    page.click('#delete')
    page.click('#content .danger')
    expect(page.locator('#session .pill')).to_be_visible()
    assert not page.evaluate("localStorage.getItem('opennote-profile:listener')")
    artist_page(page, ios, url)
    cast_song(page,url)
    assert not errors, errors


with sync_playwright() as pw, tempfile.TemporaryDirectory() as temp:
    for platform in ('ipa', 'apk'):
        with zipfile.ZipFile('dist/opennote.' + platform) as archive:
            assert archive.testzip() is None
            archive.extractall(temp)
        ios = platform == 'ipa'
        # WebKit private contexts cannot save imported audio blobs to IndexedDB.
        settings = dict(viewport=dict(width=390, height=844), is_mobile=True, reduced_motion='reduce')
        if ios:
            browser = pw.webkit.launch_persistent_context(user_data_dir='', **settings)
            page = browser.pages[0] if browser.pages else browser.new_page()
        else:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
            page = browser.new_page(**settings)
        page.set_default_timeout(6000)
        page.route('https://**', lambda route: route.abort())
        slug='Tame-impala-new-person-same-old-mistakes-lyrics'
        fixture=(f'<link rel="canonical" href="https://genius.com/{slug}">'
                 '<div data-lyrics-container="true">[verse]<br>first <a>test</a> cue<br>'
                 'second cue<script>throw Error("unexpected script")</script></div>')
        if ios:
            page.add_init_script('''window.webkit={messageHandlers:{apple:{postMessage:async path=>{
                if(path!=="genius/"+'''+json.dumps(slug)+''')throw Error('wrong song');
                return '''+json.dumps(fixture)+''';
            }}}}''')
            url = (Path(temp) / 'Payload/Opennote.app/index.html').as_uri()
        else:
            origin = 'https://appassets.androidplatform.net/'
            page.route(origin + '**', lambda r: r.fulfill(path=Path(temp) / 'assets' / r.request.url[len(origin):]))
            page.route(origin+'portrait/**',lambda r:r.fulfill(status=404,body=''))
            page.route(origin+'genius/**',lambda r:r.fulfill(status=404,body=''))
            page.route(origin+'genius/'+slug,lambda r:r.fulfill(body=fixture,content_type='text/plain'))
            url = origin + 'index.html'
        upgrade(page, url)
        check(page, url, ios)
        print(platform, 'cover, account and artist tests passed')
        browser.close()
