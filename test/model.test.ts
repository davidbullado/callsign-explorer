import assert = require("assert");
import { parseItuTable, shortName } from "../src/data/itu";
import { parseCty } from "../src/data/cty";
import { cellRect, prefixAt } from "../src/data/alphabet";
import { CallsignDB, MIXED, NONE } from "../src/model";

// a small ITU table: the page has more than 100 series, so pad it
const rows = [
    ["FAA - FZZ", "France"],
    ["3DA - 3DM", "Eswatini (Kingdom of)"],
    ["3DN - 3DZ", "Fiji (Republic of)"],
    ["KAA - KZZ", "United States of America"],
    ["E2A - E2Z", "Thailand"],
];
for (let i = 0; i < 100; i++) {
    rows.push(["ZAA - ZAZ", "Albania (Republic of)"]);
}
const html = "<table><tr><th>Series</th><th>Allocated to</th></tr>"
    + rows.map(([s, h]) => `<tr><td>${s}</td><td>${h}</td></tr>`).join("") + "</table>";

let cty = "";
for (let i = 0; i < 300; i++) {
    cty += `Filler ${i}: 1: 1: EU: 0.0: 0.0: 0.0: X${i}:\n    QQ${i};\n`;
}
cty += "France: 14: 27: EU: 46.0: -2.0: -1.0: F:\n    F,HW,TM,=TM1XYZ(15);\n";
cty += "Fiji: 32: 56: OC: -17.78: -177.92: -12.0: 3D2:\n    3D2;\n";
cty += "United States: 5: 8: NA: 37.5: 91.0: 5.0: K:\n    K,W,K6(3)[6];\n";
cty += "Hawaii: 31: 61: OC: 21.1: 157.48: 10.0: KH6:\n    KH6;\n";

describe("alphabet", () => {
    it("places a prefix and finds it back", () => {
        for (const p of ["F", "F4", "3D2", "VK9X", "0", "ZZZZ"]) {
            const r = cellRect(p);
            assert.strictEqual(prefixAt(r.x + r.size / 2, r.y + r.size / 2, p.length), p);
        }
    });
});

describe("ITU table", () => {
    it("reads the series and shortens names", () => {
        const s = parseItuTable(html);
        assert.deepStrictEqual(s[1], { from: "3DA", to: "3DM", holder: "Eswatini (Kingdom of)" });
        assert.strictEqual(shortName("Fiji (Republic of)"), "Fiji");
        assert.strictEqual(shortName("China (People's Republic of) - Macao"), "China - Macao");
    });
});

describe("CallsignDB", () => {
    const db = new CallsignDB(parseItuTable(html), parseCty(cty));
    const name = (p: string) => db.holders[db.owner(p)];

    it("gives digits the holder of the whole block", () => {
        assert.strictEqual(name("F"), "France");
        assert.strictEqual(name("F4"), "France");
        assert.strictEqual(name("K6"), "United States of America");
        assert.strictEqual(name("E2"), "Thailand");
    });

    it("leaves shared blocks mixed and free ones empty", () => {
        assert.strictEqual(db.owner("3D"), MIXED);
        assert.strictEqual(db.owner("3D2"), NONE);
        assert.strictEqual(db.owner("E"), MIXED);
        assert.strictEqual(db.owner("0"), NONE);
    });

    it("finds the DXCC entity of a callsign", () => {
        const ent = (c: string) => db.entities[db.resolveCall(c).entry!.entity].name;
        assert.strictEqual(ent("F4ABC"), "France");
        assert.strictEqual(ent("KH6ABC"), "Hawaii");
        assert.strictEqual(ent("3D2AB"), "Fiji");
        assert.strictEqual(ent("KH6/F4ABC/P"), "Hawaii");
        assert.strictEqual(db.resolveCall("K6ABC").entry!.cq, 3);
        assert.strictEqual(db.resolveCall("TM1XYZ").exact, true);
        assert.strictEqual(db.resolveCall("TM1XYZ").entry!.cq, 15);
    });

    it("searches countries and callsigns", () => {
        const fr = db.search("fran");
        assert.deepStrictEqual(fr[0].prefixes, ["F"]);
        assert.strictEqual(db.search("f4abc")[0].kind, "callsign");
        assert.strictEqual(db.search("3d2")[0].target, "3D2");
    });
});
