#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
swift build --product MMIStudio -c release -j 4
bin=$(swift build --show-bin-path -c release)
mkdir -p build
temp=$(mktemp -d build/preview.XXXXXX)
dest="$temp/MMI Studio.app"
mkdir -p "$dest/Contents/MacOS" "$dest/Contents/Resources"
cp "$bin/MMIStudio" "$dest/Contents/MacOS/"
cp Sources/MMIStudio/Studio.html "$dest/Contents/Resources/"
python3 - "$dest" <<'PY'
import plistlib,sys,pathlib
p=pathlib.Path
d=plistlib.loads(p('Resources/macOS-Info.plist').read_bytes())
d.update(CFBundleExecutable='MMIStudio',CFBundleIdentifier='org.example.studio.mac',CFBundleShortVersionString='1.0',CFBundleVersion='1')
(p(sys.argv[1])/'Contents/Info.plist').write_bytes(plistlib.dumps(d))
PY
printf 'Unsigned offline preview in %s\n' "$dest"
