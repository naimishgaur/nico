#!/usr/bin/env bash
# Install JARVIS.app as a macOS login item (auto-open at login/boot).
# Usage: ./scripts/install_login_item.sh [path-to-JARVIS.app]
# Default app path: ~/Applications/JARVIS.app (fallback: ./dist/JARVIS.app)
set -euo pipefail

APP="${1:-$HOME/Applications/JARVIS.app}"
if [ ! -d "$APP" ]; then
  APP="$(cd "$(dirname "$0")/.." && pwd)/dist/JARVIS.app"
fi
if [ ! -d "$APP" ]; then
  echo "ERROR: JARVIS.app not found at $APP — build it first: .venv/bin/pyinstaller jarvis.spec" >&2
  exit 1
fi

LABEL="com.jarvis.assistant"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Application Support/JARVIS/jarvis-autostart.log"
mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"

cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>$LABEL</string>
    <!-- Launch via `open` so LaunchServices coalesces with an already-running
         instance instead of spawning a second HUD. -->
    <key>ProgramArguments</key>
    <array>
        <string>/usr/bin/open</string>
        <string>$APP</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>StandardOutPath</key>
    <string>$LOG</string>
    <key>StandardErrorPath</key>
    <string>$LOG</string>
</dict>
</plist>
PLIST_EOF

UID_NUM=$(id -u)
# Boot out old copy if present, then bootstrap (RunAtLoad fires immediately).
launchctl bootout "gui/$UID_NUM/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$UID_NUM" "$PLIST"
echo "Installed login item: $LABEL -> $APP"
echo "Verify:  launchctl print gui/$UID_NUM/$LABEL | head -20"
echo "Remove:  launchctl bootout gui/$UID_NUM/$LABEL && rm $PLIST"
