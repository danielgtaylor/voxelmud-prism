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
cp build/Prism.html build/Notices.txt "$dir/Resources"
sh vmkit/native/package.sh Prism 15.0 build/Prism.icns mac/*.swift
