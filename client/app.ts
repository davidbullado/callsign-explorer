import type * as Leaflet from "leaflet";
declare const L: typeof Leaflet;
import type { IView } from "./exportImage.js";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GRID = 6;
const MAX_LEVEL = 4;
const MODE_KEY = "callsign-explorer.mode";

interface ISearchResult {
    kind: string;
    label: string;
    info: string;
    prefixes: string[];
    target?: string;
    detail?: string;
}

const $ = (id: string) => document.getElementById(id)!;
const version = $("tileversion").textContent!.trim();
const panel = $("panel");
const info = $("info");
const resultsBox = $("results");
const input = $("q") as HTMLInputElement;
const modeSelect = $("mode") as HTMLSelectElement;
const COLORINGS: { [mode: string]: string } = { itu: "ITU holder", dxcc: "Amateur use (DXCC)", continent: "Continent" };

/** what the map shows: a search highlighted, or a selected prefix */
let highlighted: ISearchResult | null = null;
let selectedPrefix: string | null = null;
let exporting = false;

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

// the view in the page address: ?view=amateur (or itu, continent)
const VIEW_NAMES: { [mode: string]: string } = { itu: "itu", dxcc: "amateur", continent: "continent" };

function readMode(): string {
    const view = new URLSearchParams(window.location.search).get("view");
    for (const m of Object.keys(VIEW_NAMES)) {
        if (view === VIEW_NAMES[m] || view === m) {
            return m;
        }
    }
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
    // whole levels: each one is a clean view, the squares at their own size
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
    attribution: 'Data: <a href="https://www.itu.int/gladapp/Allocation/CallSigns" target="_blank" rel="noopener">© ITU</a>, '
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
    setQuery(input.value.trim());
});

/** the page address keeps the search and the view, so it can be shared */
function setQuery(q: string) {
    input.value = q;
    const params: string[] = [];
    if (q) {
        params.push("q=" + encodeURIComponent(q));
    }
    if (mode !== "itu") {
        params.push("view=" + VIEW_NAMES[mode]);
    }
    window.history.replaceState(null, "", params.length ? "?" + params.join("&") : window.location.pathname);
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
    return { paddingTopLeft: [pad, pad], paddingBottomRight: [pad, pad + sheet], maxZoom, duration: 1.2 } as Leaflet.FitBoundsOptions;
}

function select(prefix: string, infoUrl?: string, zoom: boolean = true) {
    selection.clearLayers();
    selectedPrefix = prefix;
    L.rectangle(cellBounds(prefix), { color: "#d9480f", weight: 3, fill: false, interactive: false }).addTo(selection);
    if (zoom) {
        map.flyToBounds(cellBounds(prefix), fitOptions(40, Math.min(11, 2 * prefix.length + 1)));
    }
    showInfo(infoUrl || `/info/${prefix}`);
}

function clearHighlight() {
    highlight.clearLayers();
    highlighted = null;
    document.getElementById("exportAll")?.remove();
}

function showHighlight(r: ISearchResult) {
    clearHighlight();
    if (!r.prefixes.length) {
        return;
    }
    highlighted = r;
    // the whole map with this search, as an image
    const button = document.createElement("button");
    button.id = "exportAll";
    button.type = "button";
    button.className = "export";
    button.textContent = "Save the whole map as an image";
    button.addEventListener("click", () => runExport(r.label, r.detail || "", r.prefixes, undefined));
    resultsBox.append(button);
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
        clearHighlight();
        select(r.target, r.info);
    } else {
        selection.clearLayers();
        selectedPrefix = null;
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
        clearHighlight();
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

map.on("click", async (ev: Leaflet.LeafletMouseEvent) => {
    const x = ev.latlng.lng / 256, y = -ev.latlng.lat / 256;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) {
        return;
    }
    // the square drawn there: the tiles of the nearest zoom decide (a block
    // held by one country stays one card longer than a shared one)
    let prefix = "";
    try {
        const res = await fetch(`/at?x=${x}&y=${y}&z=${Math.round(map.getZoom())}&mode=${mode}`);
        prefix = (await res.json()).prefix || "";
    } catch { /* offline: the point's prefix at the first level */ }
    prefix = prefix || prefixAt(x, y, 1);
    resultsBox.innerHTML = "";
    clearHighlight();
    setQuery(prefix);
    select(prefix, undefined, false);
});

// the Morse code of a callsign or prefix, played in the browser
let morseTimer = 0;

function morseDone() {
    window.clearTimeout(morseTimer);
    document.querySelectorAll<HTMLButtonElement>("button.listen.playing").forEach((b) => {
        b.classList.remove("playing");
        b.textContent = "▶ Listen";
    });
}

async function listen(button: HTMLButtonElement) {
    const { playMorse, stopMorse } = await import(`./morse.js?v=${encodeURIComponent(version)}`);
    const wasPlaying = button.classList.contains("playing");
    stopMorse();
    morseDone();
    if (wasPlaying) {
        return;
    }
    const seconds: number = playMorse(button.dataset.morse || "");
    if (seconds > 0) {
        button.classList.add("playing");
        button.textContent = "■ Stop";
        morseTimer = window.setTimeout(morseDone, seconds * 1000 + 100);
    }
}

// links inside the panel
panel.addEventListener("click", async (ev) => {
    const button = (ev.target as HTMLElement).closest("button.listen") as HTMLButtonElement | null;
    if (button) {
        listen(button);
        return;
    }
    const a = (ev.target as HTMLElement).closest("a") as HTMLAnchorElement | null;
    if (!a) {
        return;
    }
    if (a.dataset.prefix) {
        ev.preventDefault();
        resultsBox.innerHTML = "";
        clearHighlight();
        setQuery(a.dataset.prefix);
        select(a.dataset.prefix);
    } else if (a.dataset.info) {
        ev.preventDefault();
        resultsBox.innerHTML = "";
        selection.clearLayers();
        selectedPrefix = null;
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

// ---------------------------------------------------------------------------
// Welcome card: on the first visit, and with the ? button
// ---------------------------------------------------------------------------

const WELCOME_KEY = "callsign-explorer.welcomed";
const welcome = $("welcome");

function openWelcome() {
    welcome.hidden = false;
    (welcome.querySelector(".welcome-start") as HTMLElement).focus();
}

function closeWelcome() {
    welcome.hidden = true;
    try {
        window.localStorage.setItem(WELCOME_KEY, "1");
    } catch { /* private window: shown again next time */ }
}

welcome.addEventListener("click", (ev) => {
    const target = ev.target as HTMLElement;
    const example = target.closest<HTMLElement>("[data-example]");
    if (example) {
        closeWelcome();
        search(example.dataset.example || "");
    } else if (target.closest("[data-welcome=close]") || target === welcome) {
        closeWelcome();
    }
});
document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !welcome.hidden) {
        closeWelcome();
    }
});
$("help").addEventListener("click", openWelcome);

if (input.value) {
    search(input.value);
} else {
    // a shared link goes straight to its search; a first visit gets the card
    let seen = false;
    try {
        seen = window.localStorage.getItem(WELCOME_KEY) === "1";
    } catch { /* no storage: show it */ }
    if (!seen) {
        openWelcome();
    }
}

// ---------------------------------------------------------------------------
// Images of the map
// ---------------------------------------------------------------------------

async function lookup(prefix: string): Promise<ISearchResult | null> {
    try {
        const res = await fetch("/search?q=" + encodeURIComponent(prefix));
        const data: { results: ISearchResult[] } = await res.json();
        return data.results.find((r) => r.kind === "prefix") || null;
    } catch {
        return null;
    }
}

/** draw and download the image; the buttons wait meanwhile */
function runExport(title: string, subtitle: string, prefixes: string[], view?: IView) {
    if (exporting) {
        return;
    }
    exporting = true;
    const buttons = document.querySelectorAll<HTMLElement>("#exportAll, .camera-control a");
    buttons.forEach((b) => { b.setAttribute("aria-disabled", "true"); b.classList.add("busy"); });
    // loaded with the version of the page: Cloudflare keeps scripts for hours
    import(`./exportImage.js?v=${encodeURIComponent(version)}`).then(({ exportImage }) => exportImage({
        title, subtitle, view,
        coloring: COLORINGS[mode] || mode,
        mode,
        tileVersion: version,
        cells: prefixes.slice(0, 5000).map(cellRect),
    }, (error?: string) => {
        exporting = false;
        buttons.forEach((b) => { b.removeAttribute("aria-disabled"); b.classList.remove("busy"); });
        if (error) {
            window.alert(error);
        }
    })).catch(() => {
        exporting = false;
        buttons.forEach((b) => { b.removeAttribute("aria-disabled"); b.classList.remove("busy"); });
        window.alert("The image could not be prepared. Please try again.");
    });
}

/**
 * The part of the map on screen (camera button). Its title is the search,
 * the selected prefix or, without either, the prefix around the center of
 * the screen that is about the size of the screen.
 */
async function exportView() {
    if (exporting) {
        return;
    }
    const zoom = map.getZoom();
    const tileZoom = Math.round(zoom);
    const ratio = Math.pow(2, tileZoom - zoom);
    const size = map.getSize();
    const origin = map.project(map.containerPointToLatLng([0, 0]), tileZoom);
    // only the map: the black around it is left out
    const world = 256 * Math.pow(2, tileZoom);
    const x0 = Math.max(0, Math.round(origin.x)), y0 = Math.max(0, Math.round(origin.y));
    const x1 = Math.min(world, Math.round(origin.x + size.x * ratio));
    const y1 = Math.min(world, Math.round(origin.y + size.y * ratio));
    if (x1 <= x0 || y1 <= y0) {
        return;
    }
    const view: IView = { zoom: tileZoom, x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    if (highlighted) {
        runExport(highlighted.label, highlighted.detail || "", highlighted.prefixes, view);
        return;
    }
    if (selectedPrefix) {
        const r = await lookup(selectedPrefix);
        runExport(input.value.trim() || selectedPrefix, r?.detail || "", [selectedPrefix], view);
        return;
    }
    // the prefix at the center, about as large as the screen
    const center = map.project(map.getCenter(), tileZoom);
    const side = Math.max(view.width, view.height);
    let level = 1;
    while (level < MAX_LEVEL && world / Math.pow(GRID, level + 1) >= side / 2) {
        level++;
    }
    const cx = Math.min(0.999999, Math.max(0, center.x / world)), cy = Math.min(0.999999, Math.max(0, center.y / world));
    const prefix = world / GRID >= side ? prefixAt(cx, cy, level) : "";
    const r = prefix ? await lookup(prefix) : null;
    runExport(prefix ? `Prefix ${prefix}` : "Every callsign prefix", r?.detail || "The ITU series of each country, and the DXCC entities", [], view);
}

// camera: the part of the map on screen as an image
const CameraControl = L.Control.extend({
    onAdd() {
        const container = L.DomUtil.create("div", "leaflet-bar camera-control");
        const button = L.DomUtil.create("a", "", container) as HTMLAnchorElement;
        button.href = "#";
        button.title = "Save this view as an image";
        button.setAttribute("role", "button");
        button.setAttribute("aria-label", "Save this view as an image");
        button.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>';
        L.DomEvent.disableClickPropagation(container);
        L.DomEvent.on(button, "click", (e: Event) => {
            L.DomEvent.preventDefault(e);
            exportView();
        });
        return container;
    },
});
new CameraControl({ position: "topleft" }).addTo(map);
