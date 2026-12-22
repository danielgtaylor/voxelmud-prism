#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
dir=build/Prism.app/Contents
mkdir -p "$dir/MacOS" "$dir/Resources" build/ModuleCache
if [ ! -e build/Prism.icns ] || [ mac/art/icon.swift -nt build/Prism.icns ] || [ media/prism.png -nt build/Prism.icns ]; then
  mkdir -p build/Prism.iconset
  swift -module-cache-path "$PWD/build/ModuleCache" mac/art/icon.swift
  iconutil --convert icns build/Prism.iconset --output build/Prism.icns
fi
cp build/Prism.icns "$dir/Resources/"
cp mac/Info.plist "$dir/"
cp build/Prism.html build/Notices.txt "$dir/Resources"
swiftc -O -target "$(uname -m)-apple-macosx15.0" -module-cache-path "$PWD/build/ModuleCache" mac/*.swift -o "$dir/MacOS/Prism"
codesign --force --sign - build/Prism.app
codesign --verify --strict build/Prism.app
