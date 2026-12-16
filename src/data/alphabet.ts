/**
 * The characters of a callsign, in map order: digits first, then letters.
 * Each character is one cell of a 6x6 grid; each level of the map adds one
 * character, so a prefix of length L is a cell 6^L times smaller than the map.
 */
export const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const GRID = 6;
/** deepest level drawn on the map (4 characters) */
export const MAX_LEVEL = 4;

export function charIndex(c: string): number {
    return ALPHABET.indexOf(c);
}

export function isPrefix(s: string): boolean {
    return /^[0-9A-Z]{1,4}$/.test(s);
}

/** position of a prefix on a map of size 1x1: top-left corner and side */
export function cellRect(prefix: string): { x: number; y: number; size: number } {
    let x = 0, y = 0, size = 1;
    for (const c of prefix) {
        size /= GRID;
        const i = charIndex(c);
        x += (i % GRID) * size;
        y += Math.floor(i / GRID) * size;
    }
    return { x, y, size };
}

/** the prefix of the given length found at the point (x, y) of a 1x1 map */
export function prefixAt(x: number, y: number, level: number): string {
    let prefix = "";
    for (let l = 0; l < level; l++) {
        x *= GRID;
        y *= GRID;
        const col = Math.min(GRID - 1, Math.floor(x));
        const row = Math.min(GRID - 1, Math.floor(y));
        prefix += ALPHABET[row * GRID + col];
        x -= col;
        y -= row;
    }
    return prefix;
}
