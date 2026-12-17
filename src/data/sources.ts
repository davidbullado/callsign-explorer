/**
 * Downloads the two data files into data/, and keeps the previous copy when
 * a download fails. Run on its own (npm run fetch-data) or by the server.
 */
import fs = require("fs");
import path = require("path");
import { parseItuTable } from "./itu";
import { parseCty } from "./cty";

export const DATA_DIR = path.join(__dirname, "..", "..", "data");

export const SOURCES = {
    itu: {
        url: "https://www.itu.int/gladapp/Allocation/CallSigns",
        file: "itu-callsigns.html",
        title: "© ITU, Table of allocation of international call sign series (Appendix 42 to the Radio Regulations)",
        check: (s: string) => parseItuTable(s),
    },
    cty: {
        url: "https://www.country-files.com/cty/cty.dat",
        file: "cty.dat",
        title: "cty.dat by Jim Reisert AD1C, country-files.com (MIT license)",
        check: (s: string) => parseCty(s),
    },
};

export type SourceName = keyof typeof SOURCES;

export function dataFile(name: SourceName): string {
    return path.join(DATA_DIR, SOURCES[name].file);
}

/** date of the local copy, or null */
export function dataDate(name: SourceName): Date | null {
    try {
        return fs.statSync(dataFile(name)).mtime;
    } catch {
        return null;
    }
}

async function fetchOne(name: SourceName): Promise<void> {
    const src = SOURCES[name];
    const res = await fetch(src.url, {
        headers: { "User-Agent": "callsign-explorer/0.1" },
        signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
        throw new Error(`${src.url}: HTTP ${res.status}`);
    }
    const text = await res.text();
    src.check(text); // refuse a page that does not hold the data
    const tmp = dataFile(name) + ".tmp";
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, dataFile(name));
}

/** downloads every source older than maxAgeMs; returns true if one changed */
export async function refreshData(maxAgeMs: number = 0): Promise<boolean> {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    let changed = false;
    for (const name of Object.keys(SOURCES) as SourceName[]) {
        const date = dataDate(name);
        if (date && Date.now() - date.getTime() < maxAgeMs) {
            continue;
        }
        try {
            await fetchOne(name);
            changed = true;
            console.log(`data: ${name} downloaded`);
        } catch (e) {
            console.error(`data: ${name} not downloaded (${(e as Error).message})`);
        }
    }
    return changed;
}

if (require.main === module) {
    refreshData().then(() => {
        for (const name of Object.keys(SOURCES) as SourceName[]) {
            if (!dataDate(name)) {
                process.exitCode = 1;
            }
        }
    });
}
