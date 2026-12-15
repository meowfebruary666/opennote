#!/bin/bash
set -euo pipefail
: "${ANDROID_JAR:?set the path to platform 35 android.jar}"
: "${KEYSTORE:?set the path to a private signing keystore}"
: "${STORE_PASS:?provide the signing password in the environment}"
python3 packaging/bundle.py
out=build/android
mkdir -p dist "$out"/{classes,res/drawable-nodpi}
convert public/opennote-512.png -resize 192x192 "$out/res/drawable-nodpi/icon.png"
aapt package -f -M packaging/android/AndroidManifest.xml -I "$ANDROID_JAR" -S "$out/res" -A build/web -F "$out/base.apk"
java com.sun.tools.javac.Main -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d "$out/classes" packaging/android/MainActivity.java
d8 --min-api 26 --lib "$ANDROID_JAR" --output "$out" "$out"/classes/app/opennote/notes/*.class
(cd "$out" && aapt add base.apk classes.dex)
zipalign -f 4 "$out/base.apk" "$out/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:STORE_PASS --out dist/opennote.apk "$out/aligned.apk"
apksigner verify --verbose dist/opennote.apk
aapt dump permissions dist/opennote.apk
