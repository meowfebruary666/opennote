#!/bin/bash
# Build the same source with the simulator SDK and check for early termination.
set -euo pipefail
python3 packaging/ios/build.py
app=build/ios/simulator/Opennote.app
mkdir -p build/ios/simulator
ditto build/ios/Payload/Opennote.app "$app"
plutil -replace CFBundleSupportedPlatforms.0 -string iPhoneSimulator "$app/Info.plist"
xcrun --sdk iphonesimulator clang -target "$(uname -m)-apple-ios16.0-simulator" \
    -Os -fobjc-arc packaging/ios/main.m -framework UIKit -framework Foundation \
    -framework WebKit -o "$app/Opennote"
codesign --force --sign - "$app"
device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
devices=json.load(sys.stdin)["devices"]
for runtime in sorted(devices,reverse=True):
    for device in devices[runtime]:
        if "iOS" in runtime and device["name"].startswith("iPhone"):
            print(device["udid"])
            sys.exit(0)
sys.exit("No iPhone simulator found")')
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
started=$(xcrun simctl launch "$device" app.opennote.notes)
echo "$started"
pid=${started##* }
sleep 15
kill -0 "$pid"
xcrun simctl io "$device" screenshot build/ios/launch.png
