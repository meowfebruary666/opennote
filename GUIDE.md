# opennote

## accounts and profiles

on mobile, sign up or log in from home, or listen as a guest. enter 1–8 comma-separated genres at signup. under profile → profile → your music style, change genres or clear recent plays. recommendations use up to 40 genre tags per account on this device. plays of eight seconds or longer count, with more weight on recent plays.

edit your photo, display name and bio under profile → profile. photos stay on this device. setting the entire bio to “there’s nothing” loops a video until you change it. either apostrophe works. tap the speaker for sound.

under profile → settings, manage sharing, change sign-in options or delete your account. mobile accounts stay signed in by default. keep your password safe. it protects your signed-out profile and note. there’s no password recovery or cloud backup. imported audio stays unencrypted on this device. guests in the same browser share imports.

on the hosted web player, use the same chatgpt account on each authorized device. your profile, note, apple music selection, friends and email preferences sync online. reload before saving conflicting edits. mobile accounts and friend lists are separate.

## friends and privacy

on mobile, both people need build 27 or later. open add friend → enable username requests, choose your username and send a request to the other person’s @username. accept requests under profile → friends. tap a friend’s name or photo to view their profile.

notes and bios start private. in settings → privacy settings, choose what to share with accepted friends and save. sharing your bio includes your display name. turning off note sharing removes the shared note. home refreshes when reopened and every 12 seconds.

an encrypted device key controls the mobile username. uninstalling or clearing app data can lose access. deleting the linked account while online removes its username, shared note and friendships. anyone with an invite code can read its signed snapshot and import it for seven days. add friends by username for live updates.

## music and notes

add a song, up to 120 characters, or both. search by title, artist or album, or paste an apple music link. mobile searches hungary, the us and the uk by default. pick a region to narrow results. select an artist to browse releases and available podcast episodes. use the top-left controls to pause, seek or skip.

tap + beside a song or the waveform in the player. choose a start time, tap listen and save. apple music playback is limited to preview clips. imports use the full file. tap artwork to pause or resume, swipe sideways to skip and swipe down to close. keyboard controls are space, arrow keys and escape.

import audio up to 40 mb and jpeg, png or webp covers up to 12 mb. opennote reads embedded tags and artwork locally. it centers covers that would lose important detail in a fullscreen crop. set a focal point in note → edit to override framing. portrait lookup sends artist and release details to apple. choose from 50 fonts in the editor or lyrics menu. font choices stay on this device.

## lyrics

opennote checks lrclib, then genius. imports use embedded lyrics, pasted text or an lrc file. enabling find missing lyrics sends song details to the providers. audio stays on the device. original lyrics turns off the app’s preview masking. the recording and any omissions in the source stay unchanged.

timing uses recording and clip identifiers, aac cut information or a match to on-device english speech recognition. aac offsets repeat every 256 seconds at 44.1 khz, so ambiguous cuts need another match. word timing uses the recording first, then matching words on other editions or estimates from audio. estimates can drift. enhanced lrc supports word timestamps and offsets.

recognition requires webassembly simd and a compatible decoder. it uses no microphone. replay the preview after the first pass to see timing from the start. up to ten results stay in memory while the app is open. auto-transcribed lyrics can contain errors.

to correct timing, search for words you hear in the lyrics menu and tap the line when it starts. earlier and later adjust by 0.25 seconds. reset clears the adjustment for that preview on this device.

jack caunter’s “spongebob, patrick, squidward, sandy” uses timed names for character pictures. imports default to 0:15. enable find missing lyrics or supply a timed lyric file. apple preview times are relative to the clip. saved starts take priority.

## owner tools

under profile → profile → manage badges, enter a username, pick an icon and name the badge. reuse the name to change its icon. profiles support up to eight custom badges. the verified badge requires email confirmation.

- hosted worker — set the secret `OPENNOTE_OWNER_EMAIL` to the verified sign-in email before registering @siberia. the worker checks the platform identity and binds the role to the profile.
- python server — set `OPENNOTE_OWNER_LIBRARY` to the intended account’s library id from its authenticated profile.
- mobile — the first ownership check binds local tools to the existing encrypted @siberia profile. recreating the username cannot restore access. tools apply only to profiles on that installation.

## mobile builds

the [release](https://github.com/meowfebruary666/opennote/releases/latest) includes a signed android apk and unsigned iphone ipa. build from the repository root with python 3, imagemagick and esbuild 0.28.2 on your path.

the build downloads and verifies the 32 mb whisper tiny.en model once. for offline builds, save ggml-tiny.en-q5_1.bin as `build/tiny.en-q5_1.bin`. rebuild the recognizer with `bash packaging/recognition/build.sh`.

set `OPENNOTE_FRIENDS_ORIGIN` to the https origin of your friends worker or python server. leave it unset for invite-only sharing. published builds use the opennote friends service.

### android 8 and later

install jdk 21 and android build tools 35. set `ANDROID_JAR` to the platform 35 android.jar, `KEYSTORE` to your signing keystore and `STORE_PASS` to its password. back up the key privately for updates. run `bash packaging/android/build.sh` to sign and verify `dist/opennote.apk`.

### iphone with ios 16 and later

use xcode on macos or clang and lld 19 with arm64 cross-compilation support. run `python3 packaging/ios/build.py`. sign `dist/opennote.ipa` with an apple signing identity and matching provisioning profile before installing. on macos, run `bash packaging/ios/test-launch.sh` to check simulator startup.

## local server

use python 3.11 or newer.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python packaging/model.py
python server.py
```

open http://localhost:3000/music/. set `PORT` to change the port. profiles and hashed sessions live in `~/.opennote/accounts.sqlite3`. back up the database before moving it. use `OPENNOTE_DB` for another private path outside `public/`.

keep the optional `APPLE_MUSIC_DEVELOPER_TOKEN` on the server. search falls back to public itunes results. the local server sends no email. opting out of updates removes the saved address.

for public deployments, use https, request size limits and rate limits. review terms and privacy disclosures and add operator contact details before launch.

## hosted services

`hosted/` uses sites sign-in. `friends-server/` serves mobile friends. give each worker its own cloudflare d1 database bound as `DB` and apply its migrations before serving traffic. keep deployment settings and user data out of git. the hosted build copies `hosted/.openai/hosting.json` if present.

use node 24 and run these commands from the repository root.

```sh
python packaging/model.py
for service in hosted friends-server; do
  (cd "$service" && npm ci --ignore-scripts && npm test && npm run build) || exit 1
done
```

### verification email

set `RESEND_API_KEY` as a hosted secret and `VERIFICATION_FROM` to a sender on your verified resend domain. deploy both settings to enable sending. keep the key out of the app, git and chat.

in the hosted profile, enter your address under verify email and tap send code. codes expire after ten minutes or five attempts and work once. requests are limited to one per minute. remove the verification and optional update addresses separately.

## tests and assets

use httpx for server tests and playwright with chromium and webkit for browser tests. build both mobile archives before running the last command.

```sh
python -m unittest discover -s tests
for test in tests/*.mjs; do node "$test" || exit 1; done
python tests/browser.py
python tests/mobile_friends.py
python tests/mobile.py
```

rebuild the metadata and crop libraries with `sh tooling/build.sh`. see `public/vendor/licenses.txt`, `public/fonts/` and `public/covers/credits.txt` for licenses and credits.
