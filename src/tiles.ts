/**
 * SVG tiles of the map. The whole space is one 256-pixel tile at zoom 0;
 * each cell is split into 6x6 cells, one per next character.
 */
import { ALPHABET, MAX_LEVEL, cellRect } from "./data/alphabet";
import { shortName } from "./data/itu";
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
}

function look(db: CallsignDB, prefix: string, mode: Mode): ICellLook {
    if (mode === "itu") {
        const o = db.owner(prefix);
        return {
            color: o >= 0 ? indexColor(o) : o === NONE ? EMPTY : "#bbb",
            uniform: o !== MIXED,
            // the table lists letters in third position: 3D2 is not in it,
            // while 0, 1 and Q are not allocated at all
            name: o >= 0 ? shortName(db.holders[o])
                : o === NONE ? (/[0-9]/.test(prefix.slice(1)) && db.owner(prefix[0]) !== NONE ? "not in ITU table" : "not allocated") : "",
        };
    }
    const e = db.dxcc(prefix);
    const uniform = !db.hasDeeper(prefix);
    if (!e) {
        return { color: EMPTY, uniform, name: "" };
    }
    if (mode === "dxcc") {
        return { color: indexColor(e.entity), uniform, name: db.entities[e.entity].name };
    }
    return { color: CONTINENT_COLORS[e.continent] || EMPTY, uniform, name: CONTINENT_NAMES[e.continent] || "" };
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

/** smallest cell drawn, in pixels */
const MIN_CELL = 2;
/** smallest cell labelled */
const MIN_LABEL = 26;

export function renderTile(db: CallsignDB, z: number, tx: number, ty: number, mode: Mode): string {
    const world = 256 * Math.pow(2, z);
    const ox = tx * 256, oy = ty * 256;
    const rects: string[] = [];
    const labels: string[] = [];

    const draw = (prefix: string) => {
        const r = cellRect(prefix);
        const x = r.x * world - ox, y = r.y * world - oy, size = r.size * world;
        if (x >= 256 || y >= 256 || x + size <= 0 || y + size <= 0) {
            return;
        }
        const l = look(db, prefix, mode);
        const split = prefix.length < MAX_LEVEL && size / 6 >= MIN_CELL && (!l.uniform || size / 6 >= MIN_LABEL);
        if (split) {
            for (const c of ALPHABET) {
                draw(prefix + c);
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
                rects.push(`<rect x="${left.toFixed(2)}" y="${top.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"${rx ? ` rx="${Math.min(rx, w / 2, h / 2).toFixed(2)}"` : ""} fill="${l.color}"/>`);
            }
        }
        // label the cells big enough, unless their children are labelled
        if (size >= MIN_LABEL && !(split && size / 6 >= MIN_LABEL)) {
            const fs = Math.min(64, size * 0.3);
            const cx = x + size / 2;
            let text = `<text x="${cx.toFixed(1)}" y="${(y + size / 2).toFixed(1)}" font-size="${fs.toFixed(1)}" font-weight="bold">${esc(prefix)}</text>`;
            if (size >= 80 && l.name) {
                const nfs = Math.max(9, Math.min(18, size / 10));
                const maxChars = Math.floor(size / (nfs * 0.55));
                const name = l.name.length > maxChars ? l.name.slice(0, Math.max(1, maxChars - 1)) + "…" : l.name;
                text += `<text x="${cx.toFixed(1)}" y="${(y + size / 2 + fs * 0.55 + nfs).toFixed(1)}" font-size="${nfs.toFixed(1)}">${esc(name)}</text>`;
            }
            labels.push(text);
        }
    };
    for (const c of ALPHABET) {
        draw(c);
    }
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" shape-rendering="geometricPrecision">
<style>text{font-family:"Roboto Mono",Menlo,Consolas,monospace;text-anchor:middle;fill:#1d2733;paint-order:stroke;stroke:rgba(255,255,255,.75);stroke-width:2px}</style>
${rects.join("")}
${labels.join("")}
</svg>`;
}
