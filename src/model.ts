/**
 * The callsign space: who holds each prefix at the ITU, and which DXCC entity
 * it counts for.
 */
import { ALPHABET, LETTERS, GRID } from "./data/alphabet";
import { IItuSeries, shortName } from "./data/itu";
import { ICtyData, ICtyEntry, IDxccEntity } from "./data/cty";
import { entityFlag, holderFlag } from "./data/flags";

export const NONE = -1;
export const MIXED = -2;

const N = ALPHABET.length; // 36

function idx3(code: string): number {
    return ALPHABET.indexOf(code[0]) * N * N + ALPHABET.indexOf(code[1]) * N + ALPHABET.indexOf(code[2]);
}

/** the three-character codes of a series, letters only in third position */
export function seriesCodes(s: IItuSeries): string[] {
    const codes: string[] = [];
    for (let i = idx3(s.from); i <= idx3(s.to); i++) {
        const code = ALPHABET[Math.floor(i / (N * N))] + ALPHABET[Math.floor(i / N) % N] + ALPHABET[i % N];
        if (LETTERS.includes(code[2])) {
            codes.push(code);
        }
    }
    return codes;
}

function fold(s: string): string {
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export interface IItuInfo {
    holder: number;
    /** the series are written for letters only: true when the holder is
     *  deduced from the series around (F4 from FAA-FZZ, 3D2 is not) */
    extended: boolean;
}

export interface ISearchResult {
    kind: "prefix" | "callsign" | "holder" | "entity" | "zone";
    label: string;
    info: string;
    /** cells to highlight */
    prefixes: string[];
    /** cell to zoom to, when there is a single one */
    target?: string;
    /** one line about it, under the title of an exported image */
    detail?: string;
}

const CONTINENTS: { [k: string]: string } = {
    EU: "Europe", AS: "Asia", AF: "Africa", NA: "North America", SA: "South America", OC: "Oceania", AN: "Antarctica",
};

export class CallsignDB {
    readonly holders: string[] = [];
    readonly holderSeries: IItuSeries[][] = [];
    private readonly owner3 = new Int16Array(N * N * N).fill(NONE);
    private readonly extended3 = new Uint8Array(N * N * N);
    private readonly owner2 = new Int16Array(N * N).fill(NONE);
    private readonly owner1 = new Int16Array(N).fill(NONE);

    readonly entities: IDxccEntity[];
    private readonly byPrefix = new Map<string, ICtyEntry>();
    private readonly byCall = new Map<string, ICtyEntry>();
    /** strict prefixes of the cty.dat prefixes: cells holding a more specific entity */
    private readonly deeper = new Set<string>();
    readonly exactCount: number[];

    constructor(readonly series: IItuSeries[], cty: ICtyData) {
        // ITU: one holder per three-character series
        const holderIndex = new Map<string, number>();
        for (const s of series) {
            let h = holderIndex.get(s.holder);
            if (h === undefined) {
                h = this.holders.push(s.holder) - 1;
                holderIndex.set(s.holder, h);
                this.holderSeries.push([]);
            }
            this.holderSeries[h].push(s);
            for (const code of seriesCodes(s)) {
                this.owner3[idx3(code)] = h;
            }
        }
        // a digit in third position (3D2, VP2...) belongs to the holder of the
        // whole two-character block, when there is a single one
        for (let a = 0; a < N; a++) {
            for (let b = 0; b < N; b++) {
                this.extendDigits(a * N * N + b * N, 1, 10, 26);
            }
        }
        // a digit in second position (F4, K6, 20...) belongs to the holder of
        // the whole first character, when there is a single one
        for (let a = 0; a < N; a++) {
            this.extendDigits(a * N * N, N, 10 * N, 26 * N);
        }
        for (let i = 0; i < N * N; i++) {
            this.owner2[i] = this.common(this.owner3, i * N, N);
        }
        for (let i = 0; i < N; i++) {
            this.owner1[i] = this.common(this.owner2, i * N, N);
        }

        // DXCC
        this.entities = cty.entities;
        this.exactCount = cty.entities.map(() => 0);
        for (const e of cty.entries) {
            if (e.exact) {
                this.byCall.set(e.prefix, e);
                this.exactCount[e.entity]++;
            } else if (/^[0-9A-Z]+$/.test(e.prefix) && !this.byPrefix.has(e.prefix)) {
                this.byPrefix.set(e.prefix, e);
                for (let k = 1; k < e.prefix.length; k++) {
                    this.deeper.add(e.prefix.slice(0, k));
                }
            }
        }
    }

    /** cells start..start+10*step are digits, the next 26*step letters (each one
     *  holding `step` level-3 cells): give the digits the letters' single holder */
    private extendDigits(start: number, step: number, digits: number, letters: number): void {
        const h = this.common(this.owner3, start + digits, letters);
        if (h < 0) {
            return;
        }
        for (let i = start; i < start + digits; i++) {
            if (this.owner3[i] !== NONE) {
                return; // the digits have their own allocation
            }
        }
        for (let i = start; i < start + digits; i++) {
            this.owner3[i] = h;
            this.extended3[i] = 1;
        }
    }

    private common(arr: Int16Array, start: number, count: number): number {
        const h = arr[start];
        for (let i = start + 1; i < start + count; i++) {
            if (arr[i] !== h) {
                return MIXED;
            }
        }
        return h;
    }

    /** ISO code of the holder's flag, or null */
    holderFlag(h: number): string | null {
        return h >= 0 ? holderFlag(shortName(this.holders[h])) : null;
    }

    /** the ITU holder of the entity's primary prefix, or NONE */
    entityHolder(i: number): number {
        const p = this.entities[i].primary.replace(/\/.*$/, "");
        const h = /^[0-9A-Z]{1,}$/.test(p) ? this.owner((p + "AA").slice(0, 3)) : NONE;
        return h >= 0 ? h : NONE;
    }

    /** ISO code of the entity's flag (its own, or its holder's), or null */
    entityFlag(i: number): string | null {
        return entityFlag(this.entities[i].name, this.holderFlag(this.entityHolder(i)));
    }

    /** holder of a prefix: an index in holders, NONE or MIXED */
    owner(prefix: string): number {
        if (prefix.length === 0) {
            return MIXED;
        }
        if (prefix.length === 1) {
            return this.owner1[ALPHABET.indexOf(prefix)];
        }
        if (prefix.length === 2) {
            return this.owner2[ALPHABET.indexOf(prefix[0]) * N + ALPHABET.indexOf(prefix[1])];
        }
        return this.owner3[idx3(prefix)];
    }

    ituInfo(prefix: string): IItuInfo {
        const holder = this.owner(prefix);
        const extended = prefix.length >= 3 ? this.extended3[idx3(prefix)] === 1
            : holder >= 0 && /[0-9]/.test(prefix.slice(1));
        return { holder, extended };
    }

    /** the ITU series lying in a prefix, grouped by holder */
    ituSeriesIn(prefix: string): { holder: number; series: IItuSeries[] }[] {
        const groups = new Map<number, IItuSeries[]>();
        const head = prefix.slice(0, 3);
        for (let h = 0; h < this.holders.length; h++) {
            for (const s of this.holderSeries[h]) {
                if (seriesCodes(s).some((c) => c.startsWith(head))) {
                    if (!groups.has(h)) {
                        groups.set(h, []);
                    }
                    groups.get(h)!.push(s);
                }
            }
        }
        return [...groups].map(([holder, series]) => ({ holder, series }));
    }

    /** the cty.dat prefix entry covering a prefix or callsign (longest match) */
    dxcc(prefix: string): ICtyEntry | undefined {
        for (let k = prefix.length; k > 0; k--) {
            const e = this.byPrefix.get(prefix.slice(0, k));
            if (e) {
                return e;
            }
        }
        return undefined;
    }

    /** true when some cty.dat prefix is longer than this one and starts with it */
    hasDeeper(prefix: string): boolean {
        return this.deeper.has(prefix);
    }

    /** cty.dat prefixes longer than `prefix` and starting with it */
    entriesUnder(prefix: string): ICtyEntry[] {
        const res: ICtyEntry[] = [];
        for (const [p, e] of this.byPrefix) {
            if (p.length > prefix.length && p.startsWith(prefix)) {
                res.push(e);
            }
        }
        return res.sort((a, b) => a.prefix < b.prefix ? -1 : 1);
    }

    prefixesOf(entity: number): string[] {
        const res: string[] = [];
        for (const [p, e] of this.byPrefix) {
            if (e.entity === entity) {
                res.push(p);
            }
        }
        return res.sort();
    }

    /** the DXCC entities whose primary prefix lies in the holder's series */
    entitiesOfHolder(holder: number): number[] {
        const res: number[] = [];
        this.entities.forEach((e, i) => {
            const p = e.primary.replace(/\/.*$/, "");
            if (/^[0-9A-Z]{2,}/.test(p) && this.owner((p + "A").slice(0, 3)) === holder) {
                res.push(i);
            }
        });
        return res;
    }

    /** the smallest set of cells covering exactly the holder's series */
    cellsOfHolder(holder: number): string[] {
        const cells: string[] = [];
        const walk = (prefix: string) => {
            const o = this.owner(prefix);
            if (o === holder) {
                cells.push(prefix);
            } else if (o === MIXED && prefix.length < 3) {
                for (const c of ALPHABET) {
                    walk(prefix + c);
                }
            }
        };
        for (const c of ALPHABET) {
            walk(c);
        }
        return cells;
    }

    /** number of three-character series allocated to any holder */
    allocatedCount(): number {
        let n = 0;
        for (let h = 0; h < this.holders.length; h++) {
            n += this.seriesCount(h);
        }
        return n || 1;
    }

    /** "Ethiopia · DXCC Ethiopia" */
    prefixDetail(prefix: string): string {
        const o = this.owner(prefix);
        const itu = o >= 0 ? shortName(this.holders[o]) : o === MIXED ? "Several ITU holders" : "No ITU holder";
        const e = this.dxcc(prefix);
        return e ? `ITU: ${itu} · DXCC: ${this.entities[e.entity].name}` : `ITU: ${itu}`;
    }

    /** number of three-character series held (letters in third position only) */
    seriesCount(holder: number): number {
        let n = 0;
        for (const s of this.holderSeries[holder]) {
            n += seriesCodes(s).length;
        }
        return n;
    }

    /**
     * The part of a callsign that tells where it is from:
     * "F/DL1ABC/P" -> "F", "DL1ABC/P" -> "DL1ABC".
     */
    static baseCall(call: string): string {
        const parts = call.split("/").filter((p) => p && !/^(P|M|MM|AM|QRP|QRPP|A|R|LH|B|[0-9])$/.test(p));
        if (parts.length === 0) {
            return call.replace(/\//g, "");
        }
        if (parts.length === 1) {
            return parts[0];
        }
        return parts.reduce((a, b) => (b.length < a.length ? b : a));
    }

    resolveCall(call: string): { base: string; entry?: ICtyEntry; exact: boolean } {
        const exact = this.byCall.get(call);
        const base = CallsignDB.baseCall(call);
        if (exact) {
            return { base, entry: exact, exact: true };
        }
        const exactBase = this.byCall.get(base);
        if (exactBase) {
            return { base, entry: exactBase, exact: true };
        }
        return { base, entry: this.dxcc(base), exact: false };
    }

    search(query: string): ISearchResult[] {
        const q = query.trim();
        if (!q) {
            return [];
        }
        const up = q.toUpperCase().replace(/\s+/g, "");
        const zone = /^CQ(?:ZONE)?([0-9]{1,2})$/.exec(up);
        if (zone) {
            const cq = Number(zone[1]);
            const prefixes = [...this.byPrefix.values()]
                .filter((e) => e.cq === cq && e.prefix.length <= 4).map((e) => e.prefix);
            return prefixes.length ? [{ kind: "zone", label: `CQ zone ${cq}`, info: `/info/zone/${cq}`, prefixes,
                detail: `${prefixes.length} prefixes of the DXCC entities in this zone` }] : [];
        }
        const asPrefix: ISearchResult[] = /^[0-9A-Z]{1,4}$/.test(up)
            ? [{ kind: "prefix", label: up, info: `/info/${up}`, prefixes: [up], target: up, detail: this.prefixDetail(up) }] : [];
        // a short query with a digit, or of one or two characters, is a prefix;
        // "Fiji", "Peru", "Iran" may be names too: both are offered
        if (asPrefix.length && (/[0-9]/.test(up) || up.length <= 2)) {
            return asPrefix;
        }
        if (/^[0-9A-Z/]{3,20}$/.test(up) && /[0-9]/.test(up)) {
            const r = this.resolveCall(up);
            const cell = r.entry && !r.exact && r.entry.prefix.length <= 4 ? r.entry.prefix
                : r.base.slice(0, Math.min(3, r.base.length));
            const en = r.entry ? this.entities[r.entry.entity] : null;
            return [{ kind: "callsign", label: up, info: `/info/call/${encodeURIComponent(up)}`, prefixes: [cell], target: cell,
                detail: en && r.entry ? `${en.name} · CQ zone ${r.entry.cq} · ITU zone ${r.entry.itu} · ${CONTINENTS[r.entry.continent] || r.entry.continent}`
                    : "No DXCC entity found" }];
        }
        const f = fold(q);
        const results: ISearchResult[] = [];
        this.holders.forEach((name, h) => {
            if (fold(name).includes(f)) {
                const n = this.seriesCount(h);
                const share = n / this.allocatedCount() * 100;
                results.push({ kind: "holder", label: shortName(name), info: `/info/holder/${h}`, prefixes: this.cellsOfHolder(h),
                    detail: `${n} ITU series of three characters, ${share >= 1 ? share.toFixed(1) : share.toPrecision(2)}% of the allocated series` });
            }
        });
        this.entities.forEach((e, i) => {
            if (fold(e.name).includes(f)) {
                const prefixes = this.prefixesOf(i).filter((p) => p.length <= 4);
                results.push({ kind: "entity", label: `${e.name} (DXCC ${e.primary})`, info: `/info/entity/${i}`, prefixes,
                    detail: `${prefixes.length} prefixes · CQ zone ${e.cq} · ITU zone ${e.itu} · ${CONTINENTS[e.continent] || e.continent}` });
            }
        });
        // names starting with the query first
        const starts = (r: ISearchResult) => (fold(r.label).startsWith(f) ? 0 : 1);
        results.sort((a, b) => starts(a) - starts(b));
        return results.length ? [...results.slice(0, 11), ...asPrefix] : asPrefix;
    }
}

export { GRID };
