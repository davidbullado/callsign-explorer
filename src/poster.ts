/**
 * A poster of the whole map, as one SVG: every block held by one country is
 * a single card with its name and flag, shared blocks show the name of each
 * square. Convert it with rsvg-convert (PDF for printing, PNG):
 *
 *   node dist/poster.js [itu|dxcc] > poster.svg
 */
import fs = require("fs");
import { parseItuTable } from "./data/itu";
import { parseCty } from "./data/cty";
import { dataDate, dataFile } from "./data/sources";
import { CallsignDB } from "./model";
import { LABEL_STYLE, Mode, indexColor, renderArea } from "./tiles";

/** side of the map: 36 x 72 px, so that each two-character square shows its name */
const MAP = 2592;
const MARGIN = 110;
const HEADER = 330;
const FOOTER = 170;
const SANS = "'Adwaita Sans', 'Liberation Sans', sans-serif";
const MONO = "'Adwaita Mono', 'Liberation Mono', monospace";

const TITLES: { [m: string]: [string, string] } = {
    itu: ["Every amateur radio callsign prefix",
        "The country each series of callsigns is allocated to by the ITU (Appendix 42 to the Radio Regulations)"],
    dxcc: ["Every amateur radio callsign prefix, by DXCC entity",
        "The entity an amateur contact counts for in the DXCC award, from cty.dat by AD1C"],
};

function esc(s: string): string {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function renderPoster(db: CallsignDB, mode: Mode, date: string): string {
    const width = MAP + 2 * MARGIN;
    const height = HEADER + MAP + FOOTER;
    const area = renderArea(db, mode, { world: MAP, ox: 0, oy: 0, width: MAP, height: MAP, poster: true, k: 3 });
    const [title, subtitle] = TITLES[mode] || TITLES.itu;
    const sample = (x: number, fill: string, text: string) =>
        `<rect x="${x}" y="246" width="34" height="34" rx="5" fill="${fill}"/>`
        + `<text x="${x + 48}" y="272" class="legend">${esc(text)}</text>`;
    const hatch = `<pattern id="legend-hatch" width="16" height="16" patternUnits="userSpaceOnUse">`
        + `<rect width="16" height="16" fill="#e6e6e6"/><path d="M-2,2 L2,-2 M0,16 L16,0 M14,18 L18,14" stroke="${indexColor(3)}" stroke-width="5"/></pattern>`;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>${area.defs}${hatch}</defs>
<style>${LABEL_STYLE.replace(/font-family:[^;]*;/, `font-family:${MONO};`)}
.title{font-family:${SANS};font-weight:700;font-size:92px;fill:#fff;text-anchor:start;stroke:none}
.subtitle{font-family:${SANS};font-size:36px;fill:#c9ced6;text-anchor:start;stroke:none}
.legend{font-family:${SANS};font-size:28px;fill:#c9ced6;text-anchor:start;stroke:none}
.foot{font-family:${SANS};font-size:28px;fill:#9aa3ae;text-anchor:start;stroke:none}
.site{font-family:${SANS};font-size:40px;font-weight:600;fill:#fff;text-anchor:start;stroke:none}</style>
<rect width="${width}" height="${height}" fill="#10141b"/>
<text x="${MARGIN}" y="150" class="title">${esc(title)}</text>
<text x="${MARGIN}" y="210" class="subtitle">${esc(subtitle)}</text>
${mode === "itu"
        ? sample(MARGIN, "#e6e6e6", "not allocated (0, 1, Q codes)")
            + sample(MARGIN + 560, "url(#legend-hatch)", "used without an ITU series (U0, 3D2, 1A…)")
        : sample(MARGIN, "#e6e6e6", "no DXCC entity")
            + `<text x="${MARGIN + 340}" y="272" class="legend">One color per entity: Hawaii (KH6) is not the United States</text>`}
<text x="${MARGIN + 1340}" y="272" class="legend">Each square splits into 6 × 6 for the next character: 0–9, then A–Z</text>
<g transform="translate(${MARGIN} ${HEADER})">
${area.body}
</g>
<text x="${MARGIN}" y="${HEADER + MAP + 90}" class="site">callsign.dev.sarl</text>
<text x="${MARGIN + 400}" y="${HEADER + MAP + 88}" class="foot">Data: © ITU, Table of allocation of international call sign series · cty.dat © Jim Reisert AD1C, country-files.com (MIT) · ${esc(date)}</text>
<text x="${MARGIN + 400}" y="${HEADER + MAP + 128}" class="foot">Flags: flag-icons © Panayiotis Lipiridis (MIT) · Map: Callsign Explorer, free software (GNU AGPL v3) · Licenses: callsign.dev.sarl/licenses.txt</text>
</svg>`;
}

if (require.main === module) {
    const mode = (process.argv[2] || "itu") as Mode;
    const db = new CallsignDB(parseItuTable(fs.readFileSync(dataFile("itu"), "utf8")),
        parseCty(fs.readFileSync(dataFile("cty"), "latin1")));
    const date = (dataDate("itu") || new Date()).toISOString().slice(0, 10);
    process.stdout.write(renderPoster(db, mode, date));
}
