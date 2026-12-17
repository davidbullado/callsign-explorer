#!/bin/sh
# Posters of the whole map (ITU and amateur views): SVG, PDF, 8k PNG in
# poster/, and the PDF and a 3000 px PNG served by the site in public/poster/.
# Needs rsvg-convert (librsvg) and the Adwaita fonts.
set -e
mkdir -p poster public/poster
for view in itu amateur; do
  mode=$view; [ "$view" = amateur ] && mode=dxcc
  name=callsign-explorer-poster; [ "$view" = amateur ] && name=callsign-explorer-poster-amateur
  node dist/poster.js "$mode" > "poster/$name.svg"
  rsvg-convert -f pdf -o "poster/$name.pdf" "poster/$name.svg"
  rsvg-convert -z 3 -o "poster/$name-8k.png" "poster/$name.svg"
  cp "poster/$name.pdf" public/poster/
  rsvg-convert -w 3000 -o "public/poster/$name.png" "poster/$name.svg"
done
ls -la public/poster
