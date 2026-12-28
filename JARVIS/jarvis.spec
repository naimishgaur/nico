# PyInstaller spec: pyinstaller jarvis.spec  ->  dist/JARVIS.app (macOS)
# Note: camera/mic permissions attach to the bundled app identity; grant them
# in System Settings > Privacy & Security after first launch.
from PyInstaller.utils.hooks import collect_all, collect_submodules

datas = []
binaries = []
hidden = []

for pkg in ("PySide6", "google.genai", "cv2", "sounddevice"):
    try:
        d, b, h = collect_all(pkg)
        datas += d
        binaries += b
        hidden += h
    except Exception:
        hidden += collect_submodules(pkg)

hidden += collect_submodules("ui") + collect_submodules("core") + collect_submodules("tools") + collect_submodules("voice")

a = Analysis(
    ["main.py"],
    pathex=["."],
    binaries=binaries,
    datas=datas + [("ui/styles.qss", "ui")],
    hiddenimports=hidden,
    excludes=["tkinter"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz, a.scripts, a.binaries, a.datas, [],
    name="JARVIS",
    console=False,
    disable_windowed_traceback=False,
)
app = BUNDLE(
    exe,
    name="JARVIS.app",
    icon=None,
    bundle_identifier="com.jarvis.assistant",
    info_plist={
        "NSMicrophoneUsageDescription": "JARVIS uses the microphone for voice commands when you press the mic button.",
        "NSCameraUsageDescription": "JARVIS uses the camera only when you ask it to look at something.",
    },
)
