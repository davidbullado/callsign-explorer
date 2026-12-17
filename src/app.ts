import express = require("express");
import fs = require("fs");
import path = require("path");
import crypto = require("crypto");
import { parseItuTable, shortName } from "./data/itu";
import { parseCty } from "./data/cty";
import { SOURCES, SourceName, dataDate, dataFile, refreshData } from "./data/sources";
import { isPrefix } from "./data/alphabet";
import { CallsignDB, NONE, MIXED } from "./model";
import { toMorse } from "./morse";
import { CONTINENT_COLORS, CONTINENT_NAMES, MODES, Mode, cellAt, indexColor, renderTile } from "./tiles";

const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT) || 3001;
const DAY = 24 * 3600 * 1000;

let db: CallsignDB;
let version = "";
const tileCache = new Map<string, string>();
// tiles with flags weigh up to ~200 KB: the cache is bounded in bytes, well
// below the app's heap (--max-old-space-size=256 on the droplet)
const TILE_CACHE_BYTES = 48 * 1024 * 1024;
let tileCacheBytes = 0;

function load(): void {
    const series = parseItuTable(fs.readFileSync(dataFile("itu"), "utf8"));
    const cty = parseCty(fs.readFileSync(dataFile("cty"), "latin1"));
    db = new CallsignDB(series, cty);
    const hash = crypto.createHash("sha1");
    for (const name of Object.keys(SOURCES) as SourceName[]) {
        hash.update(fs.readFileSync(dataFile(name)));
    }
    // the drawing code, and the page's script and style (loaded with ?v=version)
    for (const file of [path.join(__dirname, "tiles.js"), path.join(ROOT, "public", "js", "app.js"),
                        path.join(ROOT, "public", "js", "exportImage.js"),
                        path.join(ROOT, "public", "js", "morse.js"),
                        path.join(ROOT, "public", "css", "main.css")]) {
        if (fs.existsSync(file)) {
            hash.update(fs.readFileSync(file));
        }
    }
    version = hash.digest("hex").slice(0, 12);
    tileCache.clear();
    tileCacheBytes = 0;
    console.log(`data: ${series.length} ITU series, ${db.holders.length} holders, ${cty.entities.length} DXCC entities`);
}

function localTime(utc: number): string {
    const d = new Date(Date.now() + utc * 3600 * 1000);
    return d.toISOString().slice(11, 16);
}

function utcLabel(utc: number): string {
    const sign = utc < 0 ? "−" : "+";
    const a = Math.abs(utc);
    const h = Math.floor(a), m = Math.round((a - h) * 60);
    return `UTC${sign}${h}${m ? ":" + String(m).padStart(2, "0") : ""}`;
}

const app = express();
app.disable("x-powered-by");
app.set("views", path.join(ROOT, "views"));
app.set("view engine", "pug");
app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
    res.set("X-Frame-Options", "SAMEORIGIN");
    next();
});
app.use("/vendor/leaflet", express.static(path.join(ROOT, "node_modules", "leaflet", "dist"), { maxAge: "7d" }));
app.use("/vendor/flags", express.static(path.join(ROOT, "node_modules", "flag-icons", "flags", "4x3"), { maxAge: "7d" }));
app.use(express.static(path.join(ROOT, "public"), {
    maxAge: "1h",
    // the page's modules import each other without a version: always checked
    setHeaders: (res, file) => {
        if (file.endsWith(".js")) {
            res.setHeader("Cache-Control", "no-cache");
        }
    },
}));

app.locals.shortName = shortName;
app.locals.indexColor = indexColor;
app.locals.continentNames = CONTINENT_NAMES;
app.locals.continentColors = CONTINENT_COLORS;
app.locals.localTime = localTime;
app.locals.utcLabel = utcLabel;
app.locals.toMorse = toMorse;

function sources() {
    return (Object.keys(SOURCES) as SourceName[]).map((name) => ({
        title: SOURCES[name].title,
        url: SOURCES[name].url,
        date: dataDate(name)?.toISOString().slice(0, 10) || "?",
    }));
}

app.get("/", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 40) : "";
    res.render("index", { version, q, sources: sources() });
});

app.get("/tiles/:mode/:z/:x/:y.svg", (req, res) => {
    const mode = req.params.mode as Mode;
    const z = Number(req.params.z), x = Number(req.params.x), y = Number(req.params.y);
    if (!MODES.includes(mode) || !/^\d{1,2}$/.test(req.params.z) || z > 12
        || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
        res.status(404).send("no such tile");
        return;
    }
    const key = `${mode}/${z}/${x}/${y}`;
    let svg = tileCache.get(key);
    if (!svg) {
        svg = renderTile(db, z, x, y, mode);
        // oldest first (a Map keeps the order of insertion)
        while (tileCache.size && tileCacheBytes + svg.length > TILE_CACHE_BYTES) {
            const oldest = tileCache.keys().next().value!;
            tileCacheBytes -= tileCache.get(oldest)!.length;
            tileCache.delete(oldest);
        }
        tileCache.set(key, svg);
        tileCacheBytes += svg.length;
    }
    res.set("Cache-Control", req.query.v === version ? "public, max-age=31536000, immutable" : "public, max-age=300");
    res.type("image/svg+xml").send(svg);
});

// the prefix drawn where the map was clicked
app.get("/at", (req, res) => {
    const x = Number(req.query.x), y = Number(req.query.y), z = Number(req.query.z);
    const mode = String(req.query.mode) as Mode;
    if (!MODES.includes(mode) || !(x >= 0 && x < 1) || !(y >= 0 && y < 1) || !(z >= 0 && z <= 12)) {
        res.status(400).json({ error: "bad point" });
        return;
    }
    res.json({ prefix: cellAt(db, x, y, z, mode) });
});

app.get("/search", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 60) : "";
    res.json({ query: q, results: db.search(q) });
});

// info panels: HTML fragments shown beside the map
app.get("/info/call/:call", (req, res) => {
    const call = req.params.call.toUpperCase();
    if (!/^[0-9A-Z/]{2,20}$/.test(call)) {
        res.status(404).send("Not a callsign");
        return;
    }
    const r = db.resolveCall(call);
    const ituPrefix = r.base.slice(0, 3);
    const itu = ituPrefix.length === 3 ? db.ituInfo(ituPrefix) : { holder: db.owner(ituPrefix), extended: false };
    res.render("info/call", { db, call, r, ituPrefix, itu, NONE, MIXED });
});

app.get("/info/holder/:h", (req, res) => {
    const h = Number(req.params.h);
    if (!Number.isInteger(h) || h < 0 || h >= db.holders.length) {
        res.status(404).send("No such holder");
        return;
    }
    res.render("info/holder", { db, h, cells: db.cellsOfHolder(h), entities: db.entitiesOfHolder(h) });
});

app.get("/info/entity/:e", (req, res) => {
    const e = Number(req.params.e);
    if (!Number.isInteger(e) || e < 0 || e >= db.entities.length) {
        res.status(404).send("No such entity");
        return;
    }
    res.render("info/entity", { db, e, entity: db.entities[e], prefixes: db.prefixesOf(e) });
});

app.get("/info/zone/:cq", (req, res) => {
    const cq = Number(req.params.cq);
    const entities = db.entities.map((e, i) => ({ e, i })).filter((x) => x.e.cq === cq);
    res.render("info/zone", { db, cq, entities });
});

app.get("/info/:prefix", (req, res) => {
    const prefix = req.params.prefix.toUpperCase();
    if (!isPrefix(prefix)) {
        res.status(404).send("Not a prefix");
        return;
    }
    const itu = db.ituInfo(prefix);
    const groups = db.ituSeriesIn(prefix);
    const entry = db.dxcc(prefix);
    const under = db.entriesUnder(prefix);
    res.render("info/prefix", { db, prefix, itu, groups, entry, under, NONE, MIXED });
});

app.use((req, res) => {
    // not kept by Cloudflare: a file published later must not stay "not found"
    res.set("Cache-Control", "no-store");
    res.status(404).send("Not found");
});

async function main() {
    const missing = (Object.keys(SOURCES) as SourceName[]).some((n) => !dataDate(n));
    if (missing) {
        await refreshData();
    }
    load();
    setInterval(async () => {
        if (await refreshData(DAY - 3600 * 1000)) {
            try {
                load();
            } catch (e) {
                console.error("data: reload failed", e);
            }
        }
    }, 3600 * 1000).unref();
    // HOST=127.0.0.1 behind nginx; every interface by default
    const host = process.env.HOST;
    const ready = () => console.log(`Callsign Explorer on http://${host || "localhost"}:${PORT}`);
    if (host) {
        app.listen(PORT, host, ready);
    } else {
        app.listen(PORT, ready);
    }
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
