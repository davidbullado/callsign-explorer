/**
 * Flags: the ISO 3166 code (flag-icons, MIT) of each ITU holder and DXCC
 * entity, and the flags as data URIs to embed in the SVG tiles (a tile is
 * displayed as an image, so it cannot load external files).
 */
import fs = require("fs");
import path = require("path");

/** ITU holders, by short name (without "(Republic of)"...) */
const HOLDERS: { [name: string]: string } = {
    "Afghanistan": "af", "Albania": "al", "Algeria": "dz", "Andorra": "ad", "Angola": "ao",
    "Antigua and Barbuda": "ag", "Argentine Republic": "ar", "Armenia": "am", "Australia": "au",
    "Austria": "at", "Azerbaijan": "az", "Bahamas": "bs", "Bahrain": "bh", "Bangladesh": "bd",
    "Barbados": "bb", "Belarus": "by", "Belgium": "be", "Belize": "bz", "Benin": "bj", "Bhutan": "bt",
    "Bolivia": "bo", "Bosnia and Herzegovina": "ba", "Botswana": "bw", "Brazil": "br",
    "Brunei Darussalam": "bn", "Bulgaria": "bg", "Burkina Faso": "bf", "Burundi": "bi",
    "Cabo Verde": "cv", "Cambodia": "kh", "Cameroon": "cm", "Canada": "ca",
    "Central African Republic": "cf", "Chad": "td", "Chile": "cl", "China": "cn",
    "China - Hong Kong": "hk", "China - Macao": "mo", "Colombia": "co", "Comoros": "km",
    "Congo": "cg", "Costa Rica": "cr", "Côte d'Ivoire": "ci", "Croatia": "hr", "Cuba": "cu",
    "Cyprus": "cy", "Czech Republic": "cz", "Democratic People's Republic of Korea": "kp",
    "Democratic Republic of the Congo": "cd", "Denmark": "dk", "Djibouti": "dj", "Dominica": "dm",
    "Dominican Republic": "do", "Ecuador": "ec", "Egypt": "eg", "El Salvador": "sv",
    "Equatorial Guinea": "gq", "Eritrea": "er", "Estonia": "ee", "Eswatini": "sz", "Ethiopia": "et",
    "Fiji": "fj", "Finland": "fi", "France": "fr", "Gabonese Republic": "ga", "Gambia": "gm",
    "Georgia": "ge", "Germany": "de", "Ghana": "gh", "Greece": "gr", "Grenada": "gd",
    "Guatemala": "gt", "Guinea": "gn", "Guinea-Bissau": "gw", "Guyana": "gy", "Haiti": "ht",
    "Honduras": "hn", "Hungary": "hu", "Iceland": "is", "India": "in", "Indonesia": "id", "Iran": "ir",
    "Iraq": "iq", "Ireland": "ie", "Israel": "il", "Italy": "it", "Jamaica": "jm", "Japan": "jp",
    "Jordan": "jo", "Kazakhstan": "kz", "Kenya": "ke", "Kiribati": "ki", "Korea": "kr", "Kuwait": "kw",
    "Kyrgyz Republic": "kg", "Lao People's Democratic Republic": "la", "Latvia": "lv", "Lebanon": "lb",
    "Lesotho": "ls", "Liberia": "lr", "Libya": "ly", "Lithuania": "lt", "Luxembourg": "lu",
    "Madagascar": "mg", "Malawi": "mw", "Malaysia": "my", "Maldives": "mv", "Mali": "ml", "Malta": "mt",
    "Marshall Islands": "mh", "Mauritania": "mr", "Mauritius": "mu", "Mexico": "mx", "Micronesia": "fm",
    "Moldova": "md", "Monaco": "mc", "Mongolia": "mn", "Montenegro": "me", "Morocco": "ma",
    "Mozambique": "mz", "Myanmar": "mm", "Namibia": "na", "Nepal": "np", "Netherlands": "nl",
    "Netherlands - Aruba": "aw", "Netherlands - Bonaire, Sint Eustatius and Saba": "bq",
    "Netherlands - Curaçao": "cw", "Netherlands - Sint Maarten": "sx", "New Zealand": "nz",
    "New Zealand - Cook Islands": "ck", "New Zealand - Niue": "nu", "Nicaragua": "ni", "Niger": "ne",
    "Nigeria": "ng", "North Macedonia": "mk", "Norway": "no", "Oman": "om", "Pakistan": "pk",
    "Palau": "pw", "Panama": "pa", "Papua New Guinea": "pg", "Paraguay": "py", "Peru": "pe",
    "Philippines": "ph", "Poland": "pl", "Portugal": "pt", "Qatar": "qa", "Republic of Naoero": "nr",
    "Republic of Türkiye": "tr", "Romania": "ro", "Russian Federation": "ru", "Rwanda": "rw",
    "Saint Kitts and Nevis": "kn", "Saint Lucia": "lc", "Saint Vincent and the Grenadines": "vc",
    "Samoa": "ws", "San Marino": "sm", "Sao Tome and Principe": "st", "Saudi Arabia": "sa",
    "Senegal": "sn", "Serbia": "rs", "Seychelles": "sc", "Sierra Leone": "sl", "Singapore": "sg",
    "Slovak Republic": "sk", "Slovenia": "si", "Solomon Islands": "sb", "Somalia": "so",
    "South Africa": "za", "South Sudan": "ss", "Spain": "es", "Sri Lanka": "lk", "State of Palestine": "ps",
    "Sudan": "sd", "Suriname": "sr", "Sweden": "se", "Switzerland": "ch", "Syrian Arab Republic": "sy",
    "Tajikistan": "tj", "Tanzania": "tz", "Thailand": "th", "Timor-Leste": "tl", "Togolese Republic": "tg",
    "Tonga": "to", "Trinidad and Tobago": "tt", "Tunisia": "tn", "Turkmenistan": "tm", "Tuvalu": "tv",
    "Uganda": "ug", "Ukraine": "ua", "United Arab Emirates": "ae",
    "United Kingdom of Great Britain and Northern Ireland": "gb", "United Nations": "un",
    "United States of America": "us", "Uruguay": "uy", "Uzbekistan": "uz", "Vanuatu": "vu",
    "Vatican City State": "va", "Venezuela": "ve", "Viet Nam": "vn", "Yemen": "ye", "Zambia": "zm",
    "Zimbabwe": "zw",
};

/**
 * DXCC entities (cty.dat names) with a flag of their own, or no ITU holder
 * for their prefix; the others take the flag of the holder of their prefix.
 */
const ENTITIES: { [name: string]: string } = {
    "Fiji": "fj", "Conway Reef": "fj", "Rotuma Island": "fj", "Taiwan": "tw", "Pratas Island": "tw",
    "Western Sahara": "eh", "Republic of Kosovo": "xk", "Antarctica": "aq", "Spratly Islands": "",
    "Sov Mil Order of Malta": "", "Scarborough Reef": "",
    "England": "gb-eng", "Scotland": "gb-sct", "Shetland Islands": "gb-sct", "Wales": "gb-wls",
    "Northern Ireland": "gb-nir", "Isle of Man": "im", "Jersey": "je", "Guernsey": "gg",
    "Gibraltar": "gi", "Anguilla": "ai", "Montserrat": "ms", "British Virgin Islands": "vg",
    "Turks & Caicos Islands": "tc", "Pitcairn Island": "pn", "Ducie Island": "pn",
    "Falkland Islands": "fk", "South Georgia Island": "gs", "South Sandwich Islands": "gs",
    "Bermuda": "bm", "Chagos Islands": "io", "St. Helena": "sh", "Ascension Island": "sh-ac",
    "Tristan da Cunha & Gough": "sh-ta", "Cayman Islands": "ky",
    "Guadeloupe": "gp", "Mayotte": "yt", "St. Barthelemy": "bl", "New Caledonia": "nc",
    "Chesterfield Islands": "nc", "Martinique": "mq", "French Polynesia": "pf", "Austral Islands": "pf",
    "Marquesas Islands": "pf", "Clipperton Island": "cp", "St. Pierre & Miquelon": "pm",
    "Reunion Island": "re", "St. Martin": "mf", "Glorioso Islands": "tf", "Juan de Nova, Europa": "tf",
    "Tromelin Island": "tf", "Crozet Island": "tf", "Kerguelen Islands": "tf",
    "Amsterdam & St. Paul Is.": "tf", "Wallis & Futuna Islands": "wf", "French Guiana": "gf",
    "Greenland": "gl", "Faroe Islands": "fo", "Aland Islands": "ax", "Svalbard": "sj",
    "Bear Island": "sj", "Jan Mayen": "sj", "Bouvet": "bv", "Liechtenstein": "li",
    "Canary Islands": "ic", "Aruba": "aw", "Curacao": "cw", "Bonaire": "bq",
    "Saba & St. Eustatius": "bq", "Sint Maarten": "sx",
    "Mariana Islands": "mp", "Guam": "gu", "American Samoa": "as", "Swains Island": "as",
    "US Virgin Islands": "vi", "Puerto Rico": "pr", "Desecheo Island": "pr",
    "Baker & Howland Islands": "um", "Johnston Island": "um", "Midway Island": "um",
    "Palmyra & Jarvis Islands": "um", "Wake Island": "um", "Navassa Island": "um",
    "Heard Island": "hm", "Cocos (Keeling) Islands": "cc", "Norfolk Island": "nf",
    "Christmas Island": "cx", "Tokelau Islands": "tk", "Hong Kong": "hk", "Macao": "mo",
};

export function holderFlag(shortHolderName: string): string | null {
    return HOLDERS[shortHolderName] || null;
}

/** flag of an entity: its own, or the holder's (given) */
export function entityFlag(entityName: string, holderCode: string | null): string | null {
    return entityName in ENTITIES ? ENTITIES[entityName] || null : holderCode;
}

const FLAGS_DIR = path.join(path.dirname(require.resolve("flag-icons/package.json")), "flags", "4x3");
const cache = new Map<string, string | null>();

/** quotes, <, >, &, # and % encoded: safe inside an XML attribute */
function toDataUri(svg: string): string {
    return "data:image/svg+xml," + svg
        .replace(/"/g, "'").replace(/\s+/g, " ").replace(/%/g, "%25").replace(/#/g, "%23")
        .replace(/</g, "%3C").replace(/>/g, "%3E").replace(/&/g, "%26");
}

/** data URI of a flag, or null when flag-icons has none */
export function flagDataUri(code: string): string | null {
    if (!/^[a-z]{2}(-[a-z]{2,3})?$/.test(code)) {
        return null;
    }
    if (!cache.has(code)) {
        const file = path.join(FLAGS_DIR, code + ".svg");
        cache.set(code, fs.existsSync(file) ? toDataUri(fs.readFileSync(file, "utf8")) : null);
    }
    return cache.get(code)!;
}
