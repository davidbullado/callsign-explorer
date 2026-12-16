/**
 * cty.dat, the country file by Jim Reisert AD1C (https://www.country-files.com):
 * the DXCC entities, their zones, and the prefixes and callsigns of each.
 *
 * Format of an entity:
 *   Name: CQ zone: ITU zone: continent: lat: lon: UTC offset: primary prefix:
 *       prefix,prefix(cq)[itu],=CALL;
 * Longitudes are positive to the WEST and the time offset is the opposite
 * of the usual one (-1.0 means UTC+1): both are converted here.
 */

export interface IDxccEntity {
    name: string;
    cq: number;
    itu: number;
    continent: string;
    lat: number;
    /** positive to the east */
    lon: number;
    /** hours from UTC, positive to the east */
    utc: number;
    primary: string;
    /** false for the entities that only count for the WAE award (marked with *) */
    dxcc: boolean;
}

export interface ICtyEntry {
    /** prefix, or full callsign when exact is true */
    prefix: string;
    exact: boolean;
    entity: number;
    cq: number;
    itu: number;
    continent: string;
}

export interface ICtyData {
    entities: IDxccEntity[];
    entries: ICtyEntry[];
}

export function parseCty(text: string): ICtyData {
    const entities: IDxccEntity[] = [];
    const entries: ICtyEntry[] = [];
    for (const record of text.split(";")) {
        const fields = record.split(":");
        if (fields.length < 9) {
            continue;
        }
        let primary = fields[7].trim();
        const dxcc = !primary.startsWith("*");
        primary = primary.replace(/^\*/, "");
        const entity: IDxccEntity = {
            name: fields[0].trim(),
            cq: Number(fields[1]),
            itu: Number(fields[2]),
            continent: fields[3].trim(),
            lat: Number(fields[4]),
            lon: -Number(fields[5]),
            utc: -Number(fields[6]),
            primary,
            dxcc,
        };
        const index = entities.push(entity) - 1;
        for (let item of fields.slice(8).join(":").split(",")) {
            item = item.trim();
            if (!item) {
                continue;
            }
            const cq = /\((\d+)\)/.exec(item);
            const itu = /\[(\d+)\]/.exec(item);
            const cont = /\{(\w+)\}/.exec(item);
            const exact = item.startsWith("=");
            const prefix = item.replace(/^=/, "").replace(/[(\[<{~].*$/, "");
            entries.push({
                prefix,
                exact,
                entity: index,
                cq: cq ? Number(cq[1]) : entity.cq,
                itu: itu ? Number(itu[1]) : entity.itu,
                continent: cont ? cont[1] : entity.continent,
            });
        }
    }
    if (entities.length < 300) {
        throw new Error(`cty.dat: only ${entities.length} entities found`);
    }
    return { entities, entries };
}
