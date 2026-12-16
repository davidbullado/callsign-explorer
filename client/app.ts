import type * as Leaflet from "leaflet";
declare const L: typeof Leaflet;

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GRID = 6;
const MAX_LEVEL = 4;
const MIN_LABEL = 26;
const MODE_KEY = "callsign-explorer.mode";

interface ISearchResult {
    kind: string;
    label: string;
    info: string;
    prefixes: string[];
    target?: string;
}

const $ = (id: string) => document.getElementById(id)!;
const version = $("tileversion").textContent!.trim();
const panel = $("panel");
const info = $("info");
const resultsBox = $("results");
const input = $("q") as HTMLInputElement;
const modeSelect = $("mode") as HTMLSelectElement;

function cellRect(prefix: string) {
    let x = 0, y = 0, size = 1;
    for (const c of prefix) {
        size /= GRID;
        const i = ALPHABET.indexOf(c);
        x += (i % GRID) * size;
        y += Math.floor(i / GRID) * size;
    }
    return { x, y, size };
}

function cellBounds(prefix: string): Leaflet.LatLngBounds {
    const r = cellRect(prefix);
    return L.latLngBounds([-r.y * 256, r.x * 256], [-(r.y + r.size) * 256, (r.x + r.size) * 256]);
}

function prefixAt(x: number, y: number, level: number): string {
    let prefix = "";
    for (let l = 0; l < level; l++) {
        x *= GRID;
        y *= GRID;
        const col = Math.min(GRID - 1, Math.max(0, Math.floor(x)));
        const row = Math.min(GRID - 1, Math.max(0, Math.floor(y)));
        prefix += ALPHABET[row * GRID + col];
        x -= col;
        y -= row;
    }
    return prefix;
}

function readMode(): string {
    try {
        const m = window.localStorage.getItem(MODE_KEY);
        return m === "dxcc" || m === "continent" ? m : "itu";
    } catch {
        return "itu";
    }
}

let mode = readMode();
modeSelect.value = mode;

const map = L.map("mapid", {
    crs: L.CRS.Simple,
    minZoom: 0,
    maxZoom: 11,
    zoomSnap: 1,
    maxBounds: [[64, -64], [-320, 320]],
    attributionControl: true,
});
const tileUrl = () => `/tiles/${mode}/{z}/{x}/{y}.svg?v=${encodeURIComponent(version)}`;
const tiles = L.tileLayer(tileUrl(), {
    minZoom: 0,
    maxZoom: 11,
    noWrap: true,
    bounds: [[0, 0], [-256, 256]],
    attribution: 'Data: <a href="https://www.itu.int/gladapp/Allocation/CallSigns" target="_blank" rel="noopener">ITU</a>, '
        + '<a href="https://www.country-files.com" target="_blank" rel="noopener">cty.dat AD1C</a>',
}).addTo(map);
map.fitBounds([[0, 0], [-256, 256]]);

const highlight = L.layerGroup().addTo(map);
const selection = L.layerGroup().addTo(map);

modeSelect.addEventListener("change", () => {
    mode = modeSelect.value;
    try {
        window.localStorage.setItem(MODE_KEY, mode);
    } catch { /* private window */ }
    tiles.setUrl(tileUrl());
});

function setQuery(q: string) {
    input.value = q;
    const url = q ? "?q=" + encodeURIComponent(q) : window.location.pathname;
    window.history.replaceState(null, "", url);
}

async function showInfo(url: string) {
    panel.classList.add("open");
    info.innerHTML = "<p class=\"muted\">Loading…</p>";
    try {
        const res = await fetch(url);
        info.innerHTML = res.ok ? await res.text() : `<p>${res.status === 404 ? "Nothing found." : "Error " + res.status}</p>`;
    } catch {
        info.innerHTML = "<p>Network error.</p>";
    }
    panel.scrollTop = 0;
}

/** room around a zoomed cell; on phones the panel covers the bottom of the map */
function fitOptions(pad: number, maxZoom: number): Leaflet.FitBoundsOptions {
    const sheet = window.innerWidth <= 760 ? map.getSize().y * 0.55 : 0;
    return { paddingTopLeft: [pad, pad], paddingBottomRight: [pad, pad + sheet], maxZoom, duration: 0.8 } as Leaflet.FitBoundsOptions;
}

function select(prefix: string, infoUrl?: string, zoom: boolean = true) {
    selection.clearLayers();
    L.rectangle(cellBounds(prefix), { color: "#d9480f", weight: 3, fill: false, interactive: false }).addTo(selection);
    if (zoom) {
        map.flyToBounds(cellBounds(prefix), fitOptions(40, Math.min(11, 2 * prefix.length + 1)));
    }
    showInfo(infoUrl || `/info/${prefix}`);
}

function showHighlight(r: ISearchResult) {
    highlight.clearLayers();
    if (!r.prefixes.length) {
        return;
    }
    let bounds: Leaflet.LatLngBounds | null = null;
    for (const p of r.prefixes.slice(0, 2000)) {
        const b = cellBounds(p);
        L.rectangle(b, { color: "#d9480f", weight: 2, fillColor: "#ff922b", fillOpacity: 0.35, interactive: false }).addTo(highlight);
        bounds = bounds ? bounds.extend(b) : L.latLngBounds(b.getSouthWest(), b.getNorthEast());
    }
    if (bounds) {
        map.flyToBounds(bounds, fitOptions(30, 9));
    }
}

function choose(r: ISearchResult) {
    if (r.target) {
        highlight.clearLayers();
        select(r.target, r.info);
    } else {
        selection.clearLayers();
        showHighlight(r);
        showInfo(r.info);
    }
}

async function search(q: string) {
    q = q.trim();
    setQuery(q);
    resultsBox.innerHTML = "";
    if (!q) {
        return;
    }
    const res = await fetch("/search?q=" + encodeURIComponent(q));
    const data: { results: ISearchResult[] } = await res.json();
    if (!data.results.length) {
        panel.classList.add("open");
        highlight.clearLayers();
        info.innerHTML = "";
        resultsBox.innerHTML = "<p>No callsign, prefix, country or entity matches.</p>";
        return;
    }
    if (data.results.length > 1) {
        const ul = document.createElement("ul");
        ul.className = "choices";
        data.results.forEach((r, i) => {
            const li = document.createElement("li");
            const a = document.createElement("a");
            a.href = "#";
            a.textContent = r.label;
            a.className = i === 0 ? "current" : "";
            a.addEventListener("click", (ev) => {
                ev.preventDefault();
                ul.querySelectorAll("a").forEach((x) => x.classList.remove("current"));
                a.classList.add("current");
                choose(r);
            });
            const kind = document.createElement("span");
            kind.className = "kind";
            kind.textContent = r.kind === "holder" ? "ITU" : r.kind === "entity" ? "DXCC" : r.kind;
            li.append(kind, a);
            ul.append(li);
        });
        resultsBox.append(ul);
    }
    choose(data.results[0]);
}

$("search").addEventListener("submit", (ev) => {
    ev.preventDefault();
    search(input.value);
});

$("close").addEventListener("click", () => panel.classList.remove("open"));

map.on("click", (ev: Leaflet.LeafletMouseEvent) => {
    const x = ev.latlng.lng / 256, y = -ev.latlng.lat / 256;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) {
        return;
    }
    const world = 256 * Math.pow(2, map.getZoom());
    let level = 1;
    while (level < MAX_LEVEL && world / Math.pow(GRID, level + 1) >= MIN_LABEL) {
        level++;
    }
    const prefix = prefixAt(x, y, level);
    resultsBox.innerHTML = "";
    highlight.clearLayers();
    setQuery(prefix);
    select(prefix, undefined, false);
});

// links inside the panel
panel.addEventListener("click", async (ev) => {
    const a = (ev.target as HTMLElement).closest("a") as HTMLAnchorElement | null;
    if (!a) {
        return;
    }
    if (a.dataset.prefix) {
        ev.preventDefault();
        resultsBox.innerHTML = "";
        highlight.clearLayers();
        setQuery(a.dataset.prefix);
        select(a.dataset.prefix);
    } else if (a.dataset.info) {
        ev.preventDefault();
        resultsBox.innerHTML = "";
        selection.clearLayers();
        setQuery(a.dataset.search || "");
        showInfo(a.dataset.info);
        if (a.dataset.search) {
            const res = await fetch("/search?q=" + encodeURIComponent(a.dataset.search));
            const data: { results: ISearchResult[] } = await res.json();
            const r = data.results.find((x) => x.info === a.dataset.info);
            if (r) {
                showHighlight(r);
            }
        }
    }
});

if (input.value) {
    search(input.value);
}
