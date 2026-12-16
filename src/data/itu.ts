/**
 * Table of allocation of international call sign series
 * (Appendix 42 to the ITU Radio Regulations), as published by the ITU at
 * https://www.itu.int/gladapp/Allocation/CallSigns
 */

export interface IItuSeries {
    /** first three characters of the first call sign, e.g. "3DA" */
    from: string;
    /** first three characters of the last call sign, e.g. "3DM" */
    to: string;
    /** member state or international organisation holding the series */
    holder: string;
}

const ENTITIES: { [k: string]: string } = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };

export function decodeHtml(s: string): string {
    return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e: string) => {
        if (e[0] === "#") {
            return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
        }
        return ENTITIES[e.toLowerCase()] ?? m;
    });
}

function cellText(html: string): string {
    return decodeHtml(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** reads the series of the ITU table page; throws if the page has no table */
export function parseItuTable(html: string): IItuSeries[] {
    const series: IItuSeries[] = [];
    for (const row of html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || []) {
        const cells = (row.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map(cellText);
        if (cells.length !== 2 || !cells[1]) {
            continue;
        }
        const re = /([0-9A-Z]{3})\s*-\s*([0-9A-Z]{3})/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(cells[0])) !== null) {
            if (m[1][0] === m[2][0] && m[1] <= m[2]) {
                series.push({ from: m[1], to: m[2], holder: cells[1] });
            }
        }
    }
    if (series.length < 100) {
        throw new Error(`ITU table: only ${series.length} series found`);
    }
    return series;
}

/** "Fiji (Republic of)" -> "Fiji" */
export function shortName(holder: string): string {
    if (holder === "United Kingdom of Great Britain and Northern Ireland") {
        return "United Kingdom";
    }
    return holder.replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, "").replace(/\s+/g, " ").trim() || holder;
}

/** common names, for the map, when the short ITU name is long or unusual */
const COMMON: { [shortName: string]: string } = {
    "United States of America": "United States",
    "Russian Federation": "Russia",
    "Korea": "South Korea",
    "Democratic People's Republic of Korea": "North Korea",
    "Republic of Naoero": "Nauru",
    "Republic of Türkiye": "Türkiye",
    "Argentine Republic": "Argentina",
    "Togolese Republic": "Togo",
    "Gabonese Republic": "Gabon",
    "Kyrgyz Republic": "Kyrgyzstan",
    "Slovak Republic": "Slovakia",
    "Lao People's Democratic Republic": "Laos",
    "Syrian Arab Republic": "Syria",
    "Viet Nam": "Vietnam",
    "Vatican City State": "Vatican",
    "State of Palestine": "Palestine",
    "China - Hong Kong": "Hong Kong",
    "China - Macao": "Macao",
    "Netherlands - Aruba": "Aruba",
    "Netherlands - Curaçao": "Curaçao",
    "Netherlands - Sint Maarten": "Sint Maarten",
    "Netherlands - Bonaire, Sint Eustatius and Saba": "Caribbean Netherlands",
    "New Zealand - Cook Islands": "Cook Islands",
    "New Zealand - Niue": "Niue",
    "Democratic Republic of the Congo": "DR Congo",
    "Saint Vincent and the Grenadines": "St Vincent & Grenadines",
    "Saint Kitts and Nevis": "St Kitts & Nevis",
    "Antigua and Barbuda": "Antigua & Barbuda",
    "Trinidad and Tobago": "Trinidad & Tobago",
    "Sao Tome and Principe": "São Tomé & Príncipe",
    "Bosnia and Herzegovina": "Bosnia & Herzegovina",
    "World Meteorological Organization": "WMO",
    "International Civil Aviation Organization": "ICAO",
    "Brunei Darussalam": "Brunei",
};

/** the name shown on the map: "Russia" for "Russian Federation" */
export function displayName(holder: string): string {
    const short = shortName(holder);
    return COMMON[short] || short;
}
