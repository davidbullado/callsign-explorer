/**
 * Export the map as an image, as on IPv4 Explorer: the whole map (a search)
 * or the part on screen (the camera button). What is highlighted keeps its
 * colors and the rest is grayed out, under a title and above the credits.
 * Everything is drawn in the browser from the same SVG tiles as the map,
 * drawn larger than on screen so that they stay sharp.
 */

/** the part of the map to draw: tiles of zoom z, from the world pixel (x, y) */
export interface IView {
    zoom: number;
    x: number;
    y: number;
    width: number;
    height: number;
}

/** a cell of the map, its sides from 0 to 1 */
export interface ICell {
    x: number;
    y: number;
    size: number;
}

export interface IExport {
    title: string;
    subtitle: string;
    /** what the colors show: "ITU holder", "DXCC entity", "Continent" */
    coloring: string;
    mode: string;
    tileVersion: string;
    /** cells to highlight (none: the map as it is) */
    cells: ICell[];
    /** the part on screen; the whole map when missing */
    view?: IView;
}

const BG = "#10141b";
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const SITE = "callsign.dev.sarl";
const CREDITS = "Data: ITU (Appendix 42 to the Radio Regulations), cty.dat by AD1C";
// the largest side of an image of the screen, in pixels
const MAX_SIDE = 4096;
// the narrowest map in an image of the screen, in pixels
const MIN_WIDTH = 800;

function font(weight: number, size: number, unit: number): string {
    return `${weight} ${Math.round(size * unit)}px ${FONT}`;
}

/** shorten the text with "…" until it fits */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
    if (ctx.measureText(text).width <= width) {
        return text;
    }
    while (text.length > 1 && ctx.measureText(text + "…").width > width) {
        text = text.slice(0, -1);
    }
    return text + "…";
}

function fileName(title: string): string {
    const slug = title.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
    return `callsign-explorer-${slug || "map"}.png`;
}

function download(canvas: HTMLCanvasElement, name: string, done: (error?: string) => void) {
    try {
        canvas.toBlob((blob) => {
            if (!blob) {
                done("The browser could not create the image.");
                return;
            }
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
            done();
        }, "image/png");
    } catch {
        // a browser that refuses to export a canvas where SVG images were drawn
        done("This browser does not allow exporting the map as an image.");
    }
}

/** draw the image and download it; done() gets an error message, if any */
export function exportImage(e: IExport, done: (error?: string) => void) {
    // the whole map: zoom 3, 8 x 8 tiles, 2048 x 2048 pixels, large text;
    // the screen: twice as sharp as on screen (less for a very large screen)
    const view: IView = e.view || { zoom: 3, x: 0, y: 0, width: 2048, height: 2048 };
    const scale = e.view ? Math.min(Math.max(2, MIN_WIDTH / view.width), MAX_SIDE / Math.max(view.width, view.height)) : 1;
    const unit = e.view ? Math.min(scale, 2) : 2;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        done("This browser cannot draw images.");
        return;
    }
    const margin = 24 * unit;
    const width = Math.round(view.width * scale + 2 * margin);
    const inner = width - 2 * margin;
    const mapTop = 96 * unit;
    const height = Math.round(mapTop + view.height * scale + 48 * unit);
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, width, height);

    const world = 256 * Math.pow(2, view.zoom);
    const mapW = view.width * scale, mapH = view.height * scale;
    // map coordinates (0 to 1) -> canvas pixels
    const X = (v: number) => margin + (v * world - view.x) * scale;
    const Y = (v: number) => mapTop + (v * world - view.y) * scale;

    const tiles: [number, number][] = [];
    const n = Math.pow(2, view.zoom);
    for (let tx = Math.max(0, Math.floor(view.x / 256)); tx <= Math.min(n - 1, Math.floor((view.x + view.width - 1) / 256)); tx++) {
        for (let ty = Math.max(0, Math.floor(view.y / 256)); ty <= Math.min(n - 1, Math.floor((view.y + view.height - 1) / 256)); ty++) {
            tiles.push([tx, ty]);
        }
    }

    const drawHighlight = () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(margin, mapTop, mapW, mapH);
        ctx.clip();
        // the rest of the map, grayed and dimmed: the whole map minus the cells
        ctx.beginPath();
        ctx.rect(X(0), Y(0), world * scale, world * scale);
        for (const c of e.cells) {
            ctx.rect(X(c.x), Y(c.y), c.size * world * scale, c.size * world * scale);
        }
        ctx.globalCompositeOperation = "saturation";
        ctx.fillStyle = "#808080";
        ctx.fill("evenodd");
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "rgba(16, 20, 27, 0.55)";
        ctx.fill("evenodd");
        // an outline around each cell, a dot on the tiniest ones
        ctx.strokeStyle = "#ff922b";
        ctx.fillStyle = "#ff922b";
        for (const c of e.cells) {
            const side = c.size * world * scale;
            if (side < 6) {
                ctx.beginPath();
                ctx.arc(X(c.x) + side / 2, Y(c.y) + side / 2, 3 * unit, 0, 2 * Math.PI);
                ctx.fill();
            } else {
                ctx.lineWidth = Math.min(3, Math.max(1.5, side / 60)) * unit;
                ctx.strokeRect(X(c.x), Y(c.y), side, side);
            }
        }
        ctx.restore();
    };

    const drawText = () => {
        ctx.textBaseline = "alphabetic";
        ctx.textAlign = "left";
        ctx.fillStyle = "#ffffff";
        ctx.font = font(700, 30, unit);
        ctx.fillText(fit(ctx, e.title, inner), margin, 46 * unit);
        ctx.font = font(400, 17, unit);
        ctx.fillStyle = "#c9ced6";
        ctx.fillText(fit(ctx, e.subtitle, inner), margin, 76 * unit);
        // footer: the site and the coloring, and the credits
        const bottom = height - 19 * unit;
        ctx.font = font(600, 14, unit);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(SITE, margin, bottom);
        const site = ctx.measureText(SITE).width;
        ctx.font = font(400, 12, unit);
        ctx.fillStyle = "#9aa3ae";
        const coloring = `  ·  Colors: ${e.coloring}`;
        ctx.fillText(coloring, margin + site, bottom);
        const used = site + ctx.measureText(coloring).width + 24 * unit;
        ctx.textAlign = "right";
        ctx.fillText(fit(ctx, CREDITS, Math.max(0, inner - used)), width - margin, bottom);
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(margin, mapTop, mapW, mapH);
    ctx.clip();
    let left = tiles.length + 1;
    let failed = false;
    const finish = () => {
        if (--left > 0) {
            return;
        }
        ctx.restore();
        if (failed) {
            done("Some tiles of the map could not be loaded. Please try again.");
            return;
        }
        if (e.cells.length) {
            drawHighlight();
        }
        drawText();
        download(canvas, fileName(e.title), done);
    };
    for (const [tx, ty] of tiles) {
        const img = new Image();
        img.onload = () => {
            ctx.drawImage(img, margin + (tx * 256 - view.x) * scale, mapTop + (ty * 256 - view.y) * scale, 256 * scale, 256 * scale);
            finish();
        };
        img.onerror = () => {
            failed = true;
            finish();
        };
        img.src = `/tiles/${e.mode}/${view.zoom}/${tx}/${ty}.svg?v=${encodeURIComponent(e.tileVersion)}`;
    }
    // counted once more, so that an empty view finishes too
    finish();
}
