#!/bin/bash
# Builds the 3D campus, refreshes pictures from flow/成图, and copies the website to the Desktop.
set -e
cd "$(dirname "$0")/.."
python scripts/site_images.py
python scripts/photo_depth.py
python scripts/pack_photos.py
npm run build
out="$HOME/Desktop/太和中学网站"
mkdir -p "$out/3d"
cp -r site/. "$out/"
cp -r dist/. "$out/3d/"
diff -rq dist "$out/3d" && diff -rq site "$out" | grep -v "3d" || true
