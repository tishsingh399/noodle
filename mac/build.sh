#!/bin/sh
# Builds mac/build/Noodle.app with the Command Line Tools only (no Xcode needed).
set -e
cd "$(dirname "$0")"
(cd .. && NATIVE=1 npx next build)
APP="build/Noodle.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp Info.plist "$APP/Contents/Info.plist"
cp -R ../out-native "$APP/Contents/Resources/web"

# App icon from the web app's 512px icon.
SET="build/AppIcon.iconset"
rm -rf "$SET" && mkdir -p "$SET"
for s in 16 32 128 256 512; do
  sips -z $s $s ../public/icon-512.png --out "$SET/icon_${s}x${s}.png" >/dev/null
  [ $s -le 256 ] && sips -z $((s*2)) $((s*2)) ../public/icon-512.png --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$SET" -o "$APP/Contents/Resources/AppIcon.icns"
rm -rf "$SET"

swiftc -O -swift-version 5 -parse-as-library \
  -target "$(uname -m)-apple-macos14.0" \
  Sources/*.swift -o "$APP/Contents/MacOS/Noodle"
codesign --force --sign - "$APP"
"$APP/Contents/MacOS/Noodle" --selftest
echo "Built $APP"
