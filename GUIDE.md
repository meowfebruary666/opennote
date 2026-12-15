# setup and builds

this repository contains hush, a music notes app for the web, android and iphone.

- [hosted server](hosted/) includes the worker, database migrations, privacy checks and hosted client.
- [local web app](#running-locally) uses python and sqlite.
- [mobile builds](#mobile-builds) bundle the player and store notes on the device.

tap a row to listen, choose a track in note, and manage your picture, display name and friends in profile. leave the display name blank to use your username. the greeting uses your device’s local time.

guest mode shows your own note or a button to add a song. signed-in users see their own song and one row per accepted friend. add friends by exact username. requests show username, display name and avatar. both people control sharing independently. a friend who has sharing turned off appears with “no note”. the list refreshes when the home or profile tab is opened and periodically while visible.

## hosted server

the hosted version runs on a cloudflare worker with a d1 database and chatgpt sign-in through sites. it shares files with the local client in `public/` and applies its own client files from `hosted/public/music/`. the worker expects a trusted gateway that supplies the authenticated user id. never expose the worker directly with client-controlled identity headers.

run the following with node 24 and npm to test the hosted code using a temporary in-memory database and build the worker.

```sh
cd hosted
npm ci --ignore-scripts
npm test
npm run build
```

to deploy a separate instance, use your own sites project with a d1 binding named `DB`. the build copies `hosted/.openai/hosting.json` when supplied. deployment configuration, signing keys and user records are excluded.

## running locally

use python 3.11 or newer. from the hush directory run

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python server.py
```

open http://localhost:3000/music/ in a recent browser. the player and account service use the same origin. the app includes a web manifest for home-screen installation and requires network access to this server.

## music

the note tab lists your imports, your saved apple music selection and four featured apple music previews. in note, enter a song, artist or album, or paste a music.apple.com song or album link. press enter or tap the search button. tap a result to stream a short preview from apple. tap + beside a song or inside the player to use it as your note. a guest’s selection is remembered in this browser. signed-in selections are saved to the account and appear to accepted friends when sharing is enabled. the player fills the viewport and requests native fullscreen on a tap where supported. tap the art to pause or resume, swipe sideways for another track, or swipe down to close. on a keyboard, use space, arrow keys and escape. the lyrics menu links to the full track on apple music.

the server uses apple’s us catalog and returns songs with playable previews. only submitted search terms and catalog ids are sent to apple for search and selection. pasting a link from another storefront uses its numeric id in the us store. availability may vary. hush stores public metadata and the preview link for an account’s chosen song. preview audio streams from apple.

for the apple music api, set APPLE_MUSIC_DEVELOPER_TOKEN in the server environment to a valid developer token and restart the service. keep it out of the web directory and source files. replace the token before it expires. without a token, or if the authenticated service is unavailable, the server uses apple’s public itunes search and lookup endpoints. both modes support catalog search and short previews. this version does not sign in to a listener’s apple account, sync personal playlists or play subscription tracks in full.

hush requests lyrics from lrclib when playing a catalog preview. the six featured recordings have manually aligned clip start times. alternate recordings can differ. open the lyrics bubble and tap the line you hear to set or correct the start time. the browser remembers this adjustment for the preview. timing is approximate for plain lyrics and word highlights. title and artwork remain available when a match cannot be found. on local imports, find lyrics is an explicit action that sends artist, song, album and duration through the server. you can also paste lyrics or add an lrc file when editing an existing import. try /music/?preview=currents, /music/?preview=in-rainbows, /music/?preview=good-morning or /music/?preview=exit-music.

in portrait mode, hush looks for a tall preview frame on the public album page. availability varies by release and the page format can change. hush animates still artwork locally. for new albums, hush centers the entire cover on a soft backdrop sampled from its edges when filling the display would crop more than 20% of the image. otherwise it finds a focal point locally and fills the screen. tapping a focal point in the import editor opts into fullscreen cropping.

currents uses the full original sleeve because the store’s portrait frame contains a second, smaller copy of the cover. the silver sphere anchors the crop. in rainbows always uses the centered original square with all seven rows in their original positions. graduation uses a separate layout to preserve the two illustrations on opposite edges. these designs apply to tracks on the matching albums. album lookups are limited to apple’s hosts and recent portrait urls are cached in server memory.

for local imports, choose audio supported by your browser (up to 40 mb) and optionally provide lyrics in lrc format or as plain lines. plain lines are spaced evenly across the audio. hush reads embedded front covers, titles, artists and tempo tags locally. if a file has no image, you can add a jpeg, png or webp cover up to 12 mb. use note → edit to change the art, tap the part of the preview you want to keep on screen and save. to look up additional editions, enable “find portrait art for all imports” in profile on this device or opt in individually when adding or editing a song. lookup uses the artist and album or song title. the files themselves stay on the device. the player recognizes ok computer, graduation, in rainbows and currents by their tags even without a search. apple receives your network address when the browser loads remote artwork or audio. the automatic font choice uses a local palette analysis, tempo and available genre tags, with a manual override. the speech bubble opens the lyrics and timing menu. lyrics appear in the upper right. tracks without lyrics show the animated title in the same position, with a small live clock and date below. the four featured previews each have a distinct typeface. the app includes 30 locally hosted fonts. six are reserved for named tracks, including yellow and get lucky. other tracks use the remaining 24 families, favoring unused ones and varying weight and spacing per song. imported songs keep their assignment on this device. preview selections stay in memory during the session. use note → edit → song lettering to override the font on an import.

fullscreen covers move with the selected tempo, anchored at the subject. the player uses a custom portrait adaptation for the radiohead preview and for imported radiohead tracks tagged with the album “ok computer” or a title starting with “exit music”. a cover you choose manually takes priority. tall artwork can also be supplied directly for other tracks. the browser shares playback metadata with supported operating systems. the full-screen composition runs inside hush, and ios chooses the lock screen layout. cover photo sources are listed in public/covers/credits.txt. word highlights are distributed across each line. imported tracks use the chosen tempo and lyric timing. reduced-motion preferences disable the moving artwork and word effects.

## data and hosting

profiles and hashed sessions live in ~/.hush/accounts.sqlite3 by default. use HUSH_DB for an alternative private, persistent path outside public/. keep backups private. the default port is 3000 and can be changed with PORT. use https when serving outside localhost. the sign-in endpoint has in-process rate limits and uses salted scrypt hashes. use an appropriate upstream body size limit and rate limiting on hosted deployments.

sharing is off by default. email preferences are stored, but no outbound mail service is configured. opting out removes the email address. local imports stay in indexeddb. deleting a profile clears its imports in the current browser. guest files are visible to other guests using that browser.

the terms and privacy text describe this preview. before a public launch, review the policies for your jurisdiction, add operator contact details, and review hosting, abuse reporting and account recovery.

## development

the ready-to-run public directory includes avatar svgs. use python avatars.py to regenerate them. font licenses are in public/fonts/. the metadata worker uses music-metadata and focus detection uses smartcrop. both are bundled locally. see public/vendor/licenses.txt for credits and run sh tooling/build.sh if you need to rebuild the browser bundles.

run python -m unittest discover -s tests with httpx installed for the server tests and node tests/display.mjs for the artwork tests. the browser test uses playwright and chromium. run python tests/browser.py from this directory after installing playwright and chromium. the test starts its own temporary server and account database.

## note text

use add text on home or note to write up to 120 characters. save text alone or add a song alongside it. edit text lets you remove the text or the song independently. guest text stays on this device. on the server, the same private-by-default sharing switch controls both parts of the note.

## mobile builds

the app bundles the interface, fonts, featured artwork and file importer. notes are device-local. catalog searches and previews use apple directly and lyrics use lrclib. open profile → open hush online for the separate hosted account service. signing in on the website does not transfer a device note. the hosted version uses chatgpt sign-in and its own database. the python server here is a separate self-hosted alternative.

run builds from this folder. install esbuild 0.28.2, imagemagick, python 3 and the platform tools. output is written to dist.

- android requires jdk 21 and android build tools 35 on PATH. set ANDROID_JAR to the platform 35 android.jar, KEYSTORE to a private release keystore, and STORE_PASS to its password in the environment. run bash packaging/android/build.sh. keep the same key for future updates and keep it outside version control.
- iphone requires xcode or clang and lld 19 with cross-compilation support. run python3 packaging/ios/build.py. the arm64 archive requires an apple signing identity and matching provisioning profile for installation. the minimum version is ios 16. on macos, bash packaging/ios/test-launch.sh runs a separate simulator check.
