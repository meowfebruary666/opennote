# opennote

## first visit

mobile opens on home. sign up or log in from the top of the page, or listen as a guest. signup asks for 1–8 comma-separated genres. profile → profile → your music style lets you edit genres or forget recent plays. the note tab ranks available songs and shows three genre searches. each play of at least eight seconds contributes one genre tag, with greater weight for recent plays. up to 40 tags stay on the device per account.

## owner tools

in profile → profile → manage badges, enter a username, pick one of eight icons and enter a custom name. award again with the same name to change the icon, or remove it. profiles can have up to eight custom badges. accepted friends see badge icons next to notes.

the hosted worker reserves @siberia. set the server secret `OPENNOTE_OWNER_EMAIL` to the site owner’s sign-in email before deployment. signup checks the platform-provided identity and binds the owner role to the resulting profile. future badge actions check the authenticated profile on the server. the self-hosted python server instead uses `OPENNOTE_OWNER_LIBRARY` set to the intended account’s library id from its authenticated profile.

on mobile, an existing encrypted @siberia profile at the first launch of 1.3.0 gets badge tools for profiles on the same installation. reinstalling without data or creating a new profile with the same name does not restore this role.

## profile menu

tap profile, then choose profile to change your photo, display name and bio. bios are private by default. after enabling username requests you can turn on share my bio and save. this shares your bio and display name with accepted friends. your photo stays on this device. tap a friend’s name or avatar on home or in friends to view their profile. tap a song to play it.

set your entire bio to “there’s nothing” to play a looping video below it. a straight apostrophe works too. tap the speaker for sound. changing your bio removes the clip. friends can see it only when you share your bio.

settings → privacy settings controls note and bio sharing separately. settings → sign in options lets you turn off stay signed in on mobile or log out. remember your password before turning off automatic sign in. deleting an account requires confirmation.

## friends on mobile

both people need build 27 or later. open add friend → enable username requests. pick a username for this device, then send a request using the other person’s @username. the recipient accepts in profile → friends. tap share note on home or turn on share my note in settings → privacy settings and save. home refreshes every 12 seconds and when reopened. imported audio stays on the device.

sharing is optional. turning it off removes the shared note. an encrypted device key controls the server username. clearing app data or uninstalling can lose access. deleting the linked account while online removes its username, shared note and friendships.

earlier invite codes are signed, one-time copies. add friends again by username to receive future changes. invite copies can be read by anyone holding the code and expire for import after seven days.

published mobile builds connect to the opennote friends service. when building from source, set `OPENNOTE_FRIENDS_ORIGIN` to the https origin of your own server.py deployment, or leave it unset for invite-only sharing.

`friends-server/` contains the deployed worker and schema. run `npm test` with node 24 in that directory. for a separate deployment, bind a d1 database as `DB` and apply the included migrations before serving the worker.

## using multiple devices on the web

open the online player in your browser and use the same chatgpt account on each authorized device. choose a username once. the server stores your profile, note, apple music selection, friends and email preferences. other open home screens refresh on focus and every 12 seconds. if two edits conflict, reload before saving again.

device-only accounts remain separate. passwords, device notes, photos and imported audio are never automatically uploaded. the hosted service’s access settings determine who can sign in.

member, listener, writer and collector badges reflect your account, current song, note text and local imports. the verified badge requires confirming an email code online.

## mobile builds

the [release](https://github.com/meowfebruary666/opennote/releases/latest) includes a signed android apk and an unsigned iphone ipa. use sign up on home or profile to create a device account. you stay signed in until you log out. the password protects your profile and note when signed out. choose add photo in profile to crop a picture. photos are saved on this device. imported music stays in local storage without password encryption. there is no password recovery or cloud backup. web accounts and friend lists are separate.

the mobile build downloads and verifies the 32 mb whisper tiny.en weights once. to build offline, put ggml-tiny.en-q5_1.bin in `build/tiny.en-q5_1.bin`. the bundled worker can be rebuilt with `bash packaging/recognition/build.sh`.

build from the repository root with python 3, imagemagick and esbuild 0.28.2 on your path.

### android 8 and later

install jdk 21 and android build tools 35. set `ANDROID_JAR` to the platform 35 android.jar, `KEYSTORE` to your signing keystore and `STORE_PASS` to its password. keep a private backup of the key for app updates.

```sh
bash packaging/android/build.sh
```

the build signs and verifies `dist/opennote.apk`.

### iphone with ios 16 and later

use xcode on macos or clang and lld 19 with arm64 cross-compilation support.

```sh
python3 packaging/ios/build.py
```

sign `dist/opennote.ipa` with an apple signing identity and matching provisioning profile before installing. on macos, run `bash packaging/ios/test-launch.sh` to check startup in the simulator.

## local server

use python 3.11 or newer.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python packaging/model.py
python server.py
```

open http://localhost:3000/music/. set `PORT` to change the port. profiles and hashed sessions live in `~/.opennote/accounts.sqlite3`. set `OPENNOTE_DB` to use another private path outside `public/`. back up the database before moving it.

sharing is off by default. only accepted friends can see shared notes. opting out of updates removes the saved email address. the server has no outbound mail service. guest imports are visible to other guests in the same browser.

use https, request size limits and rate limits for public deployments. review the terms and privacy policy and add operator contact details before launch.

## hosted server

run `python packaging/model.py` from the repository root before building the hosted client to include the verified speech weights.

the worker in `hosted/` uses sites sign-in and a separate cloudflare d1 database. use node 24 for the in-memory tests and build.

```sh
cd hosted
npm ci --ignore-scripts
npm test
npm run build
```

configure a sites project with a d1 binding named `DB` and apply the migrations. the build copies `hosted/.openai/hosting.json` if present. keep deployment settings and user data out of git.

### verification email

in the hosted site’s environment settings, add `RESEND_API_KEY` as a secret and `VERIFICATION_FROM` as a sender address on your verified resend domain. deploy the configuration. never put the api key in the app, git or chat. sending is disabled until both settings exist.

in the online player, go to profile, enter your address under verify email and tap send code. codes last ten minutes, have five attempts and can be used once. requests are limited to one per minute. remove the verification email and the optional update address separately.

## music and notes

tap + beside a song or the waveform in the player to choose where a note starts. drag the slider, tap listen and save note. apple previews are limited to the available clip. imported tracks use the full file. mobile friends use the in-app friends section.

the lyrics menu’s original lyrics switch shows the provider’s text without the app’s preview masking. the recording and any omissions in the source stay unchanged.

add up to 120 characters, a song or both. search by title, artist or album, or paste an apple music link. tap the artwork to pause or resume, swipe sideways to change tracks and swipe down to close. on a keyboard, use space, arrow keys and escape.

catalog playback uses short apple previews. mobile searches hungary, the us and the uk together by default. choose a region in note to focus the search, or switch to artists and select an artist to browse songs. the player’s lyrics menu can open the album or other tracks by the artist in the app. the local server accepts an optional `APPLE_MUSIC_DEVELOPER_TOKEN` and falls back to public itunes search. keep the token on the server. personal playlists and subscription playback are unavailable.

on mobile, tap an artist in search to play previews and browse albums, singles, eps and related podcast episodes. use the top-left controls to pause, seek or skip. tap the song title for lyrics or + to make a note. the background uses the first full album in apple’s results, falling back to a release or song cover. apple doesn’t supply album play counts. episodes depend on regional availability and supported audio hosts.

opennote checks lrclib and then tries the public song page on genius. availability depends on the recording and the provider. checked previews use their recording and exact audio asset. for other apple previews with timed lyrics, the player checks the clip’s aac edit list for a unique whole-second cut within the track. the frame offset repeats every 256 seconds at 44.1 khz. if there are multiple possible cuts, the file format differs or timestamps are missing, the player tries to match an on-device english transcription to the provider’s lyrics. word timing uses the selected recording first. missing cues can come from matching words at nearby timestamps on another edition. if a timed line still has no word cues, opennote estimates word boundaries from changes in the audio on the device. these estimates can drift with drums, long notes or overlapping vocals. the lyrics menu indicates when estimates are used. silence, cut-off phrases and uncertain matches can fall back to whole lines. reduced motion keeps the word highlighting without the animated sweep.

the speech recognizer runs only for previews without a known lyric match. the first pass may take most of the clip. play again to see the saved timing from the start. it needs a browser with webassembly simd and a compatible audio decoder. no microphone or audio upload is used. if neither lyric provider has text, opennote can show timestamped phrases transcribed directly from the preview. these are labeled auto-transcribed and may contain errors. recognition results for up to ten previews stay in memory while the app is open.

if the match is uncertain, open the lyrics menu, search for words you hear and tap the line as it starts. for plain previews only matched or tapped lines appear. timing is saved for that version of the preview on this device. use earlier or later to adjust by 0.25 seconds, or reset to clear the adjustment on this device. enhanced lrc files support word timestamps and offset tags. plain imported lyrics use approximate timing.

jack caunter’s “spongebob, patrick, squidward, sandy” shows character pictures in place of its cover. the default start is 0:15 on an imported track. the preview picker uses time within apple’s clip. a saved note start overrides the default. for an import, enable find missing lyrics or supply a timed lyric file. pictures use the word timing when available and estimate name positions between line timestamps otherwise.

imports use embedded lyrics. you can paste lyrics, add an lrc file or enable find missing lyrics for that track. online searches send song details to the providers. audio files stay on the device.

use song font in the lyrics menu to override automatic lettering. preview any of the 50 bundled fonts with the arrows in the player or import editor. opennote combines the font with per-track weight, spacing and line height. choices stay on this device.

local audio files can be up to 40 mb. embedded artwork, tempo and track tags are read on the device. add a jpeg, png or webp cover up to 12 mb. use note → edit to choose the focal point and typeface. portrait lookup sends the artist and album or song title to apple. the player checks for a portrait frame, then estimates how much detail would be lost in a fullscreen crop. it can shift a fullscreen crop to keep an off-center subject in view. when important detail spans both edges it centers the complete cover. a manual focus point overrides automatic framing.

## tests and assets

```sh
python -m unittest discover -s tests
node tests/display.mjs
node tests/lyrics.mjs
node tests/preview.mjs
node tests/words.mjs
python tests/browser.py
# after both mobile builds, with playwright chromium and webkit installed
python tests/mobile.py
```

server tests use httpx. browser tests use playwright, chromium and a temporary database. run `sh tooling/build.sh` to rebuild the bundled metadata and crop libraries. licenses are in `public/vendor/licenses.txt` and `public/fonts/`. artwork credits are in `public/covers/credits.txt`.
