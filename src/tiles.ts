/**
 * SVG tiles of the map. The whole space is one 256-pixel tile at zoom 0;
 * each cell is split into 6x6 cells, one per next character.
 */
import { ALPHABET, MAX_LEVEL, cellRect } from "./data/alphabet";
import { displayName } from "./data/itu";
import { flagDataUri } from "./data/flags";
import { CallsignDB, MIXED, NONE } from "./model";

export type Mode = "itu" | "dxcc" | "continent";
export const MODES: Mode[] = ["itu", "dxcc", "continent"];

const EMPTY = "#e6e6e6";
export const CONTINENT_COLORS: { [k: string]: string } = {
    EU: "#5b8def", AS: "#e8a33d", AF: "#c0624a", NA: "#4caf7a", SA: "#a46fd1", OC: "#3bb5c4", AN: "#9aa5b1",
};
export const CONTINENT_NAMES: { [k: string]: string } = {
    EU: "Europe", AS: "Asia", AF: "Africa", NA: "North America", SA: "South America", OC: "Oceania", AN: "Antarctica",
};

/** distinct colors for neighbouring indices (golden angle on the hue) */
export function indexColor(i: number): string {
    const hue = (i * 137.508) % 360;
    const light = 62 + (i % 3) * 7;
    return `hsl(${hue.toFixed(1)},55%,${light}%)`;
}

interface ICellLook {
    color: string;
    uniform: boolean;
    name: string;
    flag: string | null;
    /** diagonal stripes of this color over the cell */
    hatch?: string;
}

function look(db: CallsignDB, prefix: string, mode: Mode): ICellLook {
    if (mode === "itu") {
        const o = db.owner(prefix);
        if (o === NONE) {
            // not in the ITU table, but used by a DXCC entity (U0 by Russia,
            // 3D2 by Fiji, 1A by the Order of Malta): hatched in its color
            const e = db.dxcc(prefix);
            if (e) {
                const h = db.entityHolder(e.entity);
                return {
                    flag: db.entityFlag(e.entity),
                    color: EMPTY,
                    hatch: h >= 0 ? indexColor(h) : "#8a8f98",
                    uniform: !db.hasDeeper(prefix),
                    // the hatching says it is not from the ITU (legend, panel)
                    name: db.entities[e.entity].name,
                };
            }
        }
        return {
            flag: db.holderFlag(o),
            color: o >= 0 ? indexColor(o) : o === NONE ? EMPTY : "#bbb",
            // an empty block may hold prefixes used without the ITU (1A)
            uniform: o !== MIXED && !(o === NONE && db.hasDeeper(prefix)),
            // the table lists letters in third position: 3D2 is not in it,
            // while 0, 1 and Q are not allocated at all
            name: o >= 0 ? displayName(db.holders[o])
                : o === NONE ? (/[0-9]/.test(prefix.slice(1)) && db.owner(prefix[0]) !== NONE ? "not in ITU table" : "not allocated") : "",
        };
    }
    const e = db.dxcc(prefix);
    const uniform = !db.hasDeeper(prefix);
    if (!e) {
        return { color: EMPTY, uniform, name: "", flag: null };
    }
    if (mode === "dxcc") {
        return { color: indexColor(e.entity), uniform, name: db.entities[e.entity].name, flag: db.entityFlag(e.entity) };
    }
    return { color: CONTINENT_COLORS[e.continent] || EMPTY, uniform, name: CONTINENT_NAMES[e.continent] || "", flag: null };
}

/** one card for a mixed square: its main holder or entity, then the others */
function mixedLook(db: CallsignDB, prefix: string, mode: Mode, l: ICellLook): ICellLook {
    const names: string[] = [];
    let main = "";
    if (mode === "itu") {
        for (const g of db.ituSeriesIn(prefix)) {
            names.push(displayName(db.holders[g.holder]));
        }
    } else {
        const e = db.dxcc(prefix);
        if (e) {
            main = db.entities[e.entity].name;
            names.push(main);
        }
        for (const u of db.entriesUnder(prefix)) {
            names.push(db.entities[u.entity].name);
        }
    }
    const distinct = [...new Set(names)];
    if (!distinct.length) {
        return { ...l, uniform: true };
    }
    const name = main && distinct.length > 1 ? `${main}, also ${distinct.slice(1).join(", ")}` : distinct.join(", ");
    const e = mode !== "itu" ? db.dxcc(prefix) : undefined;
    return {
        color: mode === "itu" ? "#cfd6de" : l.color,
        uniform: true,
        name,
        flag: e && mode === "dxcc" ? db.entityFlag(e.entity) : null,
    };
}

function esc(s: string): string {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** half the width of the gap around a square of this size, in pixels */
function borderHalf(size: number): number {
    return size >= 8 ? Math.max(0.4, Math.min(3, size / 80)) : 0;
}

/**
 * Extra room on each side of a cell lying on the border of a larger square
 * (one of its ancestors): the wider gap between larger squares.
 */
function borderInsets(prefix: string, world: number) {
    const e = { left: 0, right: 0, top: 0, bottom: 0 };
    let l = true, r = true, t = true, b = true;
    // from the cell up to its parent, its grandparent...: the cell touches a
    // side of an ancestor while every step below it lies on that side
    for (let k = prefix.length - 1; k >= 1; k--) {
        const i = ALPHABET.indexOf(prefix[k]);
        const col = i % 6, row = Math.floor(i / 6);
        l = l && col === 0; r = r && col === 5; t = t && row === 0; b = b && row === 5;
        if (!(l || r || t || b)) {
            break;
        }
        const half = borderHalf(world / Math.pow(6, k));
        if (l) e.left = Math.max(e.left, half);
        if (r) e.right = Math.max(e.right, half);
        if (t) e.top = Math.max(e.top, half);
        if (b) e.bottom = Math.max(e.bottom, half);
    }
    return e;
}

/** width of a character of the monospace font, in em */
const CHAR_WIDTH_TILES = 0.6;
const FLAG_RATIO = 4 / 3;

/**
 * Words in lines of at most maxChars characters, at most maxLines lines
 * ("…" when cut); a longer word is cut too.
 */
export function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
    const lines: string[] = [];
    let line = "";
    for (let word of text.split(/\s+/).filter((w) => w)) {
        if (word.length > maxChars) {
            word = word.slice(0, Math.max(1, maxChars - 1)) + "…";
        }
        if (line && (line + " " + word).length > maxChars) {
            lines.push(line);
            line = word;
        } else {
            line = line ? line + " " + word : word;
        }
    }
    if (line) {
        lines.push(line);
    }
    if (lines.length > maxLines) {
        lines.length = maxLines;
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = (last.length >= maxChars ? last.slice(0, maxChars - 1) : last).replace(/\s+$/, "") + "…";
    }
    return lines;
}

/**
 * Gray with diagonal stripes of the color: they repeat every 16 px, which
 * divides the 256 px tile, so they join across tiles.
 */
function hatchPattern(id: string, color: string): string {
    return `<pattern id="${id}" width="16" height="16" patternUnits="userSpaceOnUse">`
        + `<rect width="16" height="16" fill="${EMPTY}"/>`
        + `<path d="M-2,2 L2,-2 M0,16 L16,0 M14,18 L18,14" stroke="${color}" stroke-width="5"/></pattern>`;
}

function flagSymbol(code: string): string {
    return `<symbol id="flag-${code}" viewBox="0 0 640 480" preserveAspectRatio="none">`
        + `<rect width="640" height="480" fill="#fff"/>`
        + `<image href="${flagDataUri(code)}" width="640" height="480" preserveAspectRatio="none"/></symbol>`;
}

/**
 * The prefix, and below it the name on as many lines as the cell allows,
 * with the flag after the last line; the whole block centered in the cell.
 */
function label(prefix: string, l: ICellLook, x: number, y: number, size: number, usedFlags: Set<string>, k: number = 1): string {
    // the same metric for the poster: rsvg ignores textLength
    const CHAR_WIDTH = CHAR_WIDTH_TILES;
    const cx = x + size / 2;
    const width = size * 0.86;
    const flag = l.flag && flagDataUri(l.flag) ? l.flag : null;
    let lines: string[] = [];
    // the poster (k > 1) is read from a distance: larger names
    const ratio = k > 1 ? 7 : 9;
    let nfs = Math.max(7, Math.min(18 * k, size / ratio));
    if (size < MIN_NAME && flag) {
        // too small for the name: the flag under the prefix
        nfs = size * 0.24;
        lines = [""];
    } else if (size >= MIN_NAME && (l.name || flag)) {
        const maxLines = size >= 110 || k > 1 ? 3 : 2;
        // the longest word decides the font size, down to 7 px
        const longest = Math.max(...(l.name || " ").split(/\s+/).map((w) => w.length));
        nfs = Math.max(7, Math.min(nfs, width / (Math.max(longest, 4) * CHAR_WIDTH)));
        lines = l.name ? wrapLines(l.name, Math.max(3, Math.floor(width / (nfs * CHAR_WIDTH) + 0.01)), maxLines) : [""];
        if (flag) {
            // the flag follows the last line: on a line of its own when there
            // is room for one more, otherwise a smaller font
            const flagW = nfs * 0.95 * FLAG_RATIO + (lines[lines.length - 1] ? nfs * 0.4 : 0);
            const need = lines[lines.length - 1].length * CHAR_WIDTH * nfs + flagW;
            if (need > width && lines.length < maxLines) {
                lines.push("");
            } else if (need > width) {
                nfs = nfs * width / need;
            }
        }
        // too small to read: the flag alone
        if (nfs < 7) {
            nfs = Math.max(7, Math.min(18 * k, size / ratio));
            lines = flag ? [""] : [];
        }
    }
    // small squares: the prefix as large as the square allows (its width
    // too: four characters must fit); large ones leave room for the name
    const small = size < MIN_NAME;
    const fs = Math.min(
        lines.length ? (small ? size * 0.38 : Math.min(48 * k, size * 0.22)) : Math.min(64 * k, size * (small ? 0.46 : 0.3)),
        width / (prefix.length * CHAR_WIDTH));
    const lineH = nfs * 1.2;
    const blockH = fs * 0.8 + (lines.length ? fs * 0.35 + lines.length * lineH : 0);
    let base = y + (size - blockH) / 2 + fs * 0.8;
    let svg = `<text x="${cx.toFixed(1)}" y="${base.toFixed(1)}" font-size="${fs.toFixed(1)}" font-weight="bold">${esc(prefix)}</text>`;
    base += fs * 0.35;
    lines.forEach((line, i) => {
        base += lineH;
        const ty = base - nfs * 0.2;
        if (flag && i === lines.length - 1) {
            const fh = nfs * 0.95, fw = fh * FLAG_RATIO, gap = line ? nfs * 0.4 : 0;
            const tw = line.length * CHAR_WIDTH * nfs;
            const sx = cx - (tw + gap + fw) / 2;
            usedFlags.add(flag);
            if (line) {
                svg += `<text x="${sx.toFixed(1)}" y="${ty.toFixed(1)}" class="n s" font-size="${nfs.toFixed(1)}" textLength="${tw.toFixed(1)}" lengthAdjust="spacingAndGlyphs">${esc(line)}</text>`;
            }
            svg += `<use href="#flag-${flag}" x="${(sx + tw + gap).toFixed(1)}" y="${(ty - fh * 0.82).toFixed(1)}" width="${fw.toFixed(1)}" height="${fh.toFixed(1)}"/>`;
        } else {
            svg += `<text class="n" x="${cx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="${nfs.toFixed(1)}">${esc(line)}</text>`;
        }
    });
    return svg;
}

/** smallest cell drawn, in pixels */
const MIN_CELL = 2;
/** smallest cell showing a name */
const MIN_NAME = 56;
/** smallest cell labelled */
const MIN_LABEL = 26;

/** a block held by one holder splits when its squares reach this size */
const MIN_SPLIT = 2 * MIN_NAME;

/**
 * Whether a cell of this size is drawn as its 36 squares. A block held by
 * one holder stays one card, with its name, until its squares are large
 * (MIN_SPLIT); a shared block splits as soon as its squares can be seen.
 */
function splits(prefix: string, l: ICellLook, size: number, poster: boolean = false): boolean {
    return prefix.length < MAX_LEVEL && size / 6 >= MIN_CELL && (!l.uniform || (!poster && size / 6 >= MIN_SPLIT));
}

/** the prefix drawn at the point (x, y) of the map (0 to 1) at zoom z */
export function cellAt(db: CallsignDB, x: number, y: number, z: number, mode: Mode): string {
    const world = 256 * Math.pow(2, z);
    let prefix = "";
    let size = world;
    do {
        size /= 6;
        const col = Math.min(5, Math.floor(x * 6)), row = Math.min(5, Math.floor(y * 6));
        prefix += ALPHABET[row * 6 + col];
        x = x * 6 - col;
        y = y * 6 - row;
    } while (splits(prefix, look(db, prefix, mode), size) && size / 6 >= MIN_LABEL);
    return prefix;
}

export interface IArea {
    /** side of the whole map, in pixels */
    world: number;
    /** the part drawn: from (ox, oy), width x height */
    ox: number;
    oy: number;
    width: number;
    height: number;
    /** poster: a block held by one holder is never split, and the text of
     *  the large cards grows with them (k times the tile maximums) */
    poster?: boolean;
    k?: number;
}

/** the cards and labels of a part of the map: SVG content, and its defs */
export function renderArea(db: CallsignDB, mode: Mode, a: IArea): { body: string; defs: string } {
    const { world, ox, oy } = a;
    const rects: string[] = [];
    const labels: string[] = [];
    const watermarks: string[] = [];
    const usedFlags = new Set<string>();
    const hatches = new Map<string, string>();
    const hatchId = (color: string) => {
        if (!hatches.has(color)) {
            hatches.set(color, `h${hatches.size}`);
        }
        return hatches.get(color)!;
    };

    const draw = (prefix: string) => {
        const r = cellRect(prefix);
        const x = r.x * world - ox, y = r.y * world - oy, size = r.size * world;
        if (x >= a.width || y >= a.height || x + size <= 0 || y + size <= 0) {
            return;
        }
        let l = look(db, prefix, mode);
        // poster: a mixed square whose squares would be too small to read is
        // one card, "Spain, also Balearic Is., Canary Is."
        if (a.poster && !l.uniform && size / 6 < MIN_NAME && prefix.length >= 2) {
            l = mixedLook(db, prefix, mode, l);
        }
        // a block held by one holder stays one card, with its name, until its
        // squares are big enough to show the name too
        const split = splits(prefix, l, size, a.poster);
        if (split) {
            for (const c of ALPHABET) {
                draw(prefix + c);
            }
            // poster: the first character of a split block, large and faint,
            // as large as on the cards of the blocks kept whole (Q, 0)
            if (a.poster && prefix.length === 1) {
                const fs = size * 0.3;
                watermarks.push(`<text class="w" x="${(x + size / 2).toFixed(1)}" y="${(y + size / 2 + fs * 0.36).toFixed(1)}" font-size="${fs.toFixed(1)}">${esc(prefix)}</text>`);
            }
        } else {
            // rounded cards with a small gap, as on IPv4 Explorer; the larger
            // squares are set apart by wider gaps, left transparent
            const gap = size >= 4 ? Math.min(3, Math.max(0.4, size * 0.025)) : 0;
            const rx = size >= 6 ? Math.min(14, size * 0.1) : 0;
            const e = borderInsets(prefix, world);
            const left = x + gap + e.left, top = y + gap + e.top;
            const w = size - 2 * gap - e.left - e.right, h = size - 2 * gap - e.top - e.bottom;
            if (w > 0 && h > 0) {
                rects.push(`<rect x="${left.toFixed(2)}" y="${top.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"${rx ? ` rx="${Math.min(rx, w / 2, h / 2).toFixed(2)}"` : ""} fill="${l.hatch ? `url(#${hatchId(l.hatch)})` : l.color}"/>`);
            }
        }
        // label the cells big enough, unless their children are labelled
        if (size >= MIN_LABEL && !(split && size / 6 >= MIN_LABEL)) {
            labels.push(label(prefix, l, x, y, size, usedFlags, a.k || 1));
        }
    };
    for (const c of ALPHABET) {
        draw(c);
    }
    return {
        body: rects.join("") + "\n" + watermarks.join("") + "\n" + labels.join(""),
        defs: [...usedFlags].map(flagSymbol).join("") + [...hatches].map(([c, id]) => hatchPattern(id, c)).join(""),
    };
}

export const LABEL_STYLE = `text{font-family:"Roboto Mono",Menlo,Consolas,monospace;text-anchor:middle;fill:#1d2733;paint-order:stroke;stroke:rgba(255,255,255,.75);stroke-width:2px}.n{stroke-width:1px;stroke:rgba(255,255,255,.6)}.s{text-anchor:start}.w{font-weight:bold;fill:rgba(20,28,40,.3);stroke:rgba(255,255,255,.55);stroke-width:3px}`;

export function renderTile(db: CallsignDB, z: number, tx: number, ty: number, mode: Mode): string {
    const area = renderArea(db, mode, { world: 256 * Math.pow(2, z), ox: tx * 256, oy: ty * 256, width: 256, height: 256 });
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" shape-rendering="geometricPrecision">
<defs>${area.defs}</defs>
<style>${LABEL_STYLE}</style>
${area.body}
</svg>`;
}
