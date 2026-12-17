"""Run after building both archives. Requires Playwright WebKit and Chromium."""
from pathlib import Path
import json
import os
import shutil
import tempfile
import zipfile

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
    page.click('[data-page=profile]')
    expect(page.locator('.badge-owner')).to_have_count(0)
    # Simulate the encrypted profile and session present before migration.
    page.evaluate("localStorage.removeItem('opennote-device-owner-v1')")
    page.reload()
    expect(page.locator('#who')).to_have_text('siberia')
    page.click('[data-page=profile]')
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
    page.click('[data-page=profile]')
    expect(page.locator('.badge-custom')).to_have_text('vinyl club')
    page.click('text=manage badges')
    page.fill('[name=label]','vinyl club')
    page.click('[value=remove]')
    expect(page.locator('.badge-custom')).to_have_count(0)
    page.click('#delete')
    page.click('#content .danger')
    expect(page.locator('#session .pill')).to_be_visible()


def check(page, url):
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
    expect(page.locator('#lyricActions a[href^="https://genius.com"]')).to_have_count(1)
    page.click('.timing button:text-is("earlier")')
    expect(page.locator('.timing output')).to_have_text('+0.25s')
    page.click('.timing button:text-is("reset")')
    expect(page.locator('#lyrics h2')).to_have_text('new person, same old mistakes')
    page.select_option('#songFont','12')
    expect(page.locator('#lyrics')).to_have_attribute('data-font','12')
    page.click('#dismiss')
    page.reload()
    expect(page.locator('#lyrics')).to_have_attribute('data-font','12')
    page.click('#close')
    # A missing CORS header must not make an otherwise valid sleeve invisible.
    page.route('https://i.scdn.co/**', lambda r: r.fulfill(
        path=Path('public/covers/in-rainbows.jpg'), content_type='image/jpeg'))
    page.evaluate("location.hash='good-morning'")
    expect(page.locator('#sleeve')).to_have_css('opacity', '1')
    expect(cover).to_be_visible()
    assert cover.get_attribute('src').startswith('https://')
    page.click('#close')
    page.evaluate("location.hash=''")
    password = 'test-password-123'
    page.click('[data-page=profile]')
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
    assert float(page.get_attribute('#clipStart','max'))>350
    expect(page.locator('#clipPicker .listen')).to_have_text('listen')
    page.fill('#clipStart','202')
    expect(page.locator('#clipPicker .listen')).to_contain_text('spotify')
    page.click('#clipPicker .highlight')
    expect(page.locator('#clipPicker .listen')).to_have_text('listen')
    page.fill('#clipStart','283.5')
    page.click('#clipPicker .confirm')
    expect(page.locator('#featured .title')).to_contain_text('new person')
    page.click('[data-page=profile]')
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
    page.locator('.note .title').first.click()
    expect(page.locator('#toggle span')).to_contain_text('4:43')
    page.click('#use')
    expect(page.locator('#clipStart')).to_have_value('283.5')
    page.click('#clipPicker .cancel')
    page.click('#close')
    page.click('.addFriend')
    page.click('.connection button')
    expect(page.locator('.connection')).to_have_count(0)
    page.click('#delete')
    page.click('#content .danger')
    account(page,False,password)
    expect(page.locator('#who')).to_have_text('first light')
    page.click('[data-page=profile]')
    page.set_input_files('#photoFile','public/covers/currents.jpg')
    page.click('#savePhoto')
    expect(page.locator('#photoButton img')).to_be_visible()
    page.evaluate('sessionStorage.clear()')
    page.reload()
    expect(page.locator('#who')).to_have_text('first light')
    expect(page.locator('#featured .face img')).to_be_visible()
    page.click('[data-page=profile]')
    expect(page.locator('.account strong')).to_have_text('first light')
    expect(page.locator('.account small')).to_have_text('@listener')
    page.fill('#display', '')
    page.click('#settings .actions .pill')
    expect(page.locator('.account strong')).to_have_text('listener')
    page.fill('#display', 'summer')
    page.click('#settings .actions .pill')
    expect(page.locator('.account strong')).to_have_text('summer')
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
    page.click('[data-page=music]')
    page.fill('#query','https://open.spotify.com/playlist/37i9dQZEVXbMDoHDwVN2tF?si=abc')
    page.click('#catalog')
    expect(page.locator('.row strong')).to_have_text('test song outside index')
    page.fill('#query','something just like this coldplay')
    page.click('#catalog')
    page.locator('.row',has_text='something just like this').first.locator('.use').click()
    expect(page.locator('#clipStart')).to_have_attribute('type','number')
    page.fill('#clipStart','152.2')
    page.click('#clipPicker .confirm')
    expect(page.locator('#featured .title')).to_contain_text('something just like this')
    page.reload()
    expect(page.locator('#featured .title')).to_contain_text('something just like this')
    page.click('[data-page=profile]')
    page.click('#delete')
    page.click('#content .danger')
    expect(page.locator('#session .pill')).to_be_visible()
    assert not page.evaluate("localStorage.getItem('opennote-profile:listener')")
    assert not errors, errors


with sync_playwright() as pw, tempfile.TemporaryDirectory() as temp:
    for platform in ('ipa', 'apk'):
        with zipfile.ZipFile('dist/opennote.' + platform) as archive:
            assert archive.testzip() is None
            if platform == 'ipa':
                for entry in archive.infolist():
                    mode = entry.external_attr >> 16
                    assert mode & 0o004, entry.filename
                    if entry.filename == 'Payload/Opennote.app/Opennote':
                        assert mode & 0o001, entry.filename
            archive.extractall(temp)
        ios = platform == 'ipa'
        browser = pw.webkit.launch() if ios else pw.chromium.launch(executable_path=shutil.which('chromium'))
        page = browser.new_page(viewport=dict(width=390, height=844), is_mobile=True, reduced_motion='reduce')
        page.set_default_timeout(6000)
        page.route('https://**', lambda route: route.abort())
        slug='Tame-impala-new-person-same-old-mistakes-lyrics'
        fixture=(f'<link rel="canonical" href="https://genius.com/{slug}">'
                 '<div data-lyrics-container="true">[verse]<br>first <a>test</a> cue<br>'
                 'second cue<script>throw Error("unexpected script")</script></div>')
        track_id='6RUKPb4LETWmmr3iAEQktW'
        spotify=('<meta property="og:title" content="Something Just Like This">'
                 '<meta property="og:description" content="The Chainsmokers, Coldplay · Memories · Song">'
                 '<meta property="og:type" content="music.song">'
                 '<meta property="og:audio" content="https://p.scdn.co/mp3-preview/abc">'
                 f'<meta property="og:url" content="https://open.spotify.com/track/{track_id}">')
        collection='spotify/playlist/37i9dQZEVXbMDoHDwVN2tF'
        entity=dict(uri=collection.replace('/',':'), trackList=[dict(uri='spotify:track:2FRnf9qhLbvw8fu4IBXx78',title='test song outside index',subtitle='test artist')])
        html='<script id="__NEXT_DATA__">'+json.dumps(dict(props=dict(pageProps=dict(state=dict(data=dict(entity=entity))))))+'</script>'
        if ios:
            page.add_init_script('''window.webkit={messageHandlers:{music:{postMessage:async path=>{
                if(path==="'''+collection+'''")return '''+json.dumps(html)+''';
                if(path==="spotify/"+'''+json.dumps(track_id)+''')return '''+json.dumps(spotify)+''';
                if(path!=="genius/"+'''+json.dumps(slug)+''')throw Error('wrong song');
                return '''+json.dumps(fixture)+''';
            }}}}''')
            url = (Path(temp) / 'Payload/Opennote.app/index.html').as_uri()
        else:
            origin = 'https://appassets.androidplatform.net/'
            page.route(origin + '**', lambda r: r.fulfill(path=Path(temp) / 'assets' / r.request.url[len(origin):]))
            page.route(origin+collection,lambda r:r.fulfill(body=html,content_type='text/plain'))
            page.route(origin+'spotify/'+track_id,lambda r:r.fulfill(body=spotify,content_type='text/plain'))
            page.route(origin+'genius/**',lambda r:r.fulfill(status=404,body=''))
            page.route(origin+'genius/'+slug,lambda r:r.fulfill(body=fixture,content_type='text/plain'))
            url = origin + 'index.html'
        upgrade(page, url)
        check(page, url)
        print(platform, 'cover and account tests passed')
        browser.close()
