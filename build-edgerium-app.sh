#!/bin/bash
# Build Edgerium.app (native macOS app: Swift + WKWebView + embedded proxy)
set -euo pipefail
cd "$(dirname "$0")"
APP="Edgerium.app"
BIN_SRC="native/EdgeriumApp.swift"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

echo "◆ Compiling Swift (arm64)…"
swiftc -O -target arm64-apple-macosx14.0 -framework Cocoa -framework WebKit -framework Network \
  -o "$APP/Contents/MacOS/Edgerium" "$BIN_SRC"

echo "◆ Copying web shell into Resources…"
cp edgerium.html edgerium-styles.css edgerium-data.js edgerium-pages.js edgerium-extras.js edgerium-app.js \
   "$APP/Contents/Resources/"

echo "◆ Icon…"
if [ -f edgerium-screenshot.png ]; then
  ICONSET=$(mktemp -d)/Edgerium.iconset; mkdir -p "$ICONSET"
  # Center-crop screenshot to square, then resize to each icon size.
  sips -c 900 900 edgerium-screenshot.png --out "$ICONSET/_sq.png" >/dev/null 2>&1 || cp edgerium-screenshot.png "$ICONSET/_sq.png"
  for s in 16 32 64 128 256 512; do
    case $s in
      16)  n="icon_16x16.png";;
      32)  n="icon_16x16@2x.png";;
      64)  n="icon_32x32@2x.png";;
      128) n="icon_128x128.png";;
      256) n="icon_128x128@2x.png";;
      512) n="icon_512x512.png";;
    esac
    sips -z $s $s "$ICONSET/_sq.png" --out "$ICONSET/$n" >/dev/null 2>&1 || true
  done
  sips -z 1024 1024 "$ICONSET/_sq.png" --out "$ICONSET/icon_512x512@2x.png" >/dev/null 2>&1 || true
  iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/Edgerium.icns" 2>/dev/null || true
fi

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Edgerium</string>
  <key>CFBundleDisplayName</key><string>Edgerium</string>
  <key>CFBundleIdentifier</key><string>com.naimishgaur.edgerium</string>
  <key>CFBundleExecutable</key><string>Edgerium</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleIconFile</key><string>Edgerium</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>CFBundleURLTypes</key>
  <array><dict>
    <key>CFBundleURLName</key><string>Edgerium</string>
    <key>CFBundleURLSchemes</key><array><string>edgerium</string></array>
  </dict></array>
</dict>
</plist>
PLIST

echo "◆ Codesigning (ad-hoc)…"
codesign --force --deep -s - --identifier com.naimishgaur.edgerium "$APP" >/dev/null 2>&1 || true

echo "◆ Installing to ~/Applications…"
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/Edgerium.app"
cp -R "$APP" "$HOME/Applications/Edgerium.app"

echo "✅ Built: ./Edgerium.app and ~/Applications/Edgerium.app"
echo "   Launch: open ~/Applications/Edgerium.app   (or double-click in Finder / Spotlight)"
