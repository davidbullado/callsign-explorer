# Callsign Explorer

Every amateur radio callsign starts with a prefix that tells which country
issued it. Callsign Explorer shows the whole prefix space on one zoomable map,
in the spirit of [IPv4 Explorer](https://ipv4.dev.sarl).

## Reading the map

A callsign is written with 36 characters, `0–9` then `A–Z`. The map is a 6×6
grid of the first character; each square is split into 6×6 squares for the
second character, and so on down to four-character prefixes (`VK9X`, `VP2E`).

Three colorings:

- **ITU holder**: the country or organisation the ITU allocated the series to
  (Appendix 42 of the Radio Regulations). The table lists series with a letter
  in third position (`3DA–3DM` Eswatini, `3DN–3DZ` Fiji). A digit belongs to
  the same holder when it holds the whole block around it (`F4` is French
  because France holds `FAA–FZZ`); otherwise the square is "not in ITU table"
  (`3D2`). Grey squares (`0`, `1`, `Q`) are not allocated.
- **DXCC entity**: the entity a contact counts for (`KH6` Hawaii, `3D2` Fiji).
- **Continent** of that entity.

## Features

- **Search** a callsign (`F4ABC`, `F/DL1ABC/P`), a prefix (`3D2`), an ITU
  holder or DXCC entity by name (`France`, `Hawaii`), or a CQ zone (`CQ14`).
- **Click a square** to see its ITU series and holder, its DXCC entity, CQ and
  ITU zones, continent, local time, and the more specific prefixes inside it.
- Holder and entity sheets list every series and prefix, and light them up.
- The page address keeps the search and the view (`/?q=ZL&view=amateur`, or
  `itu`, `continent`), so it can be shared.
- **Images**: the camera button saves the part of the map on screen as a PNG,
  and a search can be saved as an image of the whole map, the rest grayed
  out, with a title and the credits (drawn in the browser from the tiles).

## Data

Downloaded on first start into `data/`, then refreshed daily by the server:

- [ITU, Table of allocation of international call sign series](https://www.itu.int/gladapp/Allocation/CallSigns)
  (Appendix 42 to the Radio Regulations);
- [cty.dat](https://www.country-files.com/cty/cty.dat) by Jim Reisert AD1C,
  [country-files.com](https://www.country-files.com): DXCC entities, zones,
  prefixes and individual callsigns.

## Running it locally

Node.js 22:

```bash
npm install
npm run build
npm start
```

Then open http://localhost:3001 (`PORT` changes the port). `npm test` runs the
tests; `npm run fetch-data` downloads the data again.

## How it works

The server (Express, TypeScript) draws the map as SVG tiles shown with
[Leaflet](https://leafletjs.com) (`CRS.Simple`): the whole space is one
256-pixel tile at zoom 0. Tile URLs carry a version computed from the data and
the code, so browsers can keep them. The info panels are pug fragments.

## Deployment

`deploy/deploy.sh` runs `deploy/setup-droplet.sh` of the `production` branch on
the droplet (SSH alias `ipv4explorer`, or `DEPLOY_HOST=user@host`). The site
lives next to IPv4 Explorer without touching it: its own user
(`/opt/callsign-explorer`), systemd instances `callsign@3100` and
`callsign@3101` (a new version starts next to the running one, then nginx
switches to it), a watchdog, and an nginx site for `callsign.dev.sarl` that
only answers Cloudflare, with the Cloudflare Origin Certificate
(`*.dev.sarl`). In Cloudflare, `callsign.dev.sarl` is a proxied DNS record
pointing to the droplet.

## License

Copyright (C) 2026 David Bullado

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU Affero General Public License as published by the Free
Software Foundation, either version 3 of the License, or (at your option) any
later version. See [LICENSE](LICENSE).

The license covers this code, not the data and the works it uses, which keep
their own terms (full texts in [public/licenses.txt](public/licenses.txt),
served at /licenses.txt):

- ITU table of call sign series: © ITU, used for non-commercial purposes with
  the source acknowledged, as the ITU website terms of use allow;
- cty.dat: © Jim Reisert AD1C, MIT license;
- flag-icons: © Panayiotis Lipiridis, MIT license;
- Leaflet: © Volodymyr Agafonkin, CloudMade, BSD 2-Clause license;
- Adwaita Sans and Mono (posters): SIL Open Font License 1.1.
