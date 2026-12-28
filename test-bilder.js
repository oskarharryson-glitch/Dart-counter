// Testar pildetekteringen på riktiga foton. Kör med: node --test
//
// Bilderna ligger i testbilder/ tillsammans med facit.json. Mappen följer inte med
// till GitHub, så testerna hoppas över om den saknas.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import { traff } from "./poang.js";
import { beraknaHomografi } from "./homografi.js";
import { kalibreringspunkter } from "./tavla.js";
import { Pilvakt } from "./pilvakt.js";

const mapp = new URL("./testbilder/", import.meta.url);
const finns = fs.existsSync(new URL("facit.json", mapp));
const serier = finns ? JSON.parse(fs.readFileSync(new URL("facit.json", mapp))) : [];

// Låtsas vara kameran: samma bild kommer fem gånger i rad, som när tavlan är stilla.
function spela(serie, ordning) {
    const bilder = serie.bilder.map(namn => lasPng(new URL(namn, mapp)));
    const H = beraknaHomografi(kalibreringspunkter, serie.kalibrering.map(([x, y]) => ({ x, y })));
    const vakt = new Pilvakt(H, bilder[0]);
    const svar = [];
    ordning.forEach((nr, i) => {
        for (let k = 0; k < 5; k++) {
            const s = vakt.steg(forminska(bilder[nr]), () => bilder[nr], (i * 5 + k) * 120);
            if (s && s.typ !== "rorelse") svar.push(s);
        }
    });
    return svar;
}
const namn = svar => svar.map(s => (s.typ === "pilar" ? s.pilar.map(p => traff(p.x, p.y).namn).join("+") : s.typ));

for (const serie of serier) {
    test(`${serie.namn}: varje pil får rätt fält, sedan ny runda`, () => {
        const svar = spela(serie, [0, 1, 2, 3, 0, 1]);
        assert.deepEqual(namn(svar), ["redo", ...serie.pilar, "tomt", serie.pilar[0]]);
        for (const s of svar) assert.ok(s.typ === "redo" || s.tid <= 500);
    });
    test(`${serie.namn}: pilarna dras ut en i taget`, () => {
        assert.deepEqual(namn(spela(serie, [0, 1, 2, 3, 2, 1, 0])),
            ["redo", ...serie.pilar, "drarUt", "drarUt", "tomt"]);
    });
    test(`${serie.namn}: två pilar på en gång`, () => {
        const svar = namn(spela(serie, [0, 2]));
        assert.deepEqual(svar[1].split("+").sort(), serie.pilar.slice(0, 2).sort());
    });
}
test("testbilder saknas", { skip: finns }, () => {});

function forminska({ width, height, data }, k = 4) {
    const b = Math.floor(width / k), h = Math.floor(height / k), ut = new Uint8ClampedArray(b * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) for (let c = 0; c < 4; c++) {
        ut[(y * b + x) * 4 + c] = data[(y * k * width + x * k) * 4 + c];
    }
    return { width: b, height: h, data: ut };
}

// Minsta möjliga PNG-läsare: klarar bilderna som appen sparar (8 bitar, RGB eller RGBA).
function lasPng(fil) {
    const b = fs.readFileSync(fil), delar = [];
    let bredd, hojd, k;
    for (let p = 8; p < b.length;) {
        const n = b.readUInt32BE(p), typ = b.toString("latin1", p + 4, p + 8);
        if (typ === "IHDR") {
            bredd = b.readUInt32BE(p + 8);
            hojd = b.readUInt32BE(p + 12);
            k = { 2: 3, 6: 4 }[b[p + 17]];
            assert.ok(b[p + 16] === 8 && k, "okänt PNG-format");
        }
        if (typ === "IDAT") delar.push(b.subarray(p + 8, p + 8 + n));
        p += n + 12;
    }
    const ra = zlib.inflateSync(Buffer.concat(delar)), rad = bredd * k, ut = Buffer.alloc(rad * hojd);
    for (let y = 0; y < hojd; y++) {
        const filter = ra[y * (rad + 1)];
        for (let i = 0; i < rad; i++) {
            const o = y * rad + i;
            const v = i >= k ? ut[o - k] : 0, u = y ? ut[o - rad] : 0, vu = i >= k && y ? ut[o - rad - k] : 0;
            const e = v + u - vu, av = Math.abs(e - v), au = Math.abs(e - u), avu = Math.abs(e - vu);
            const gissning = [0, v, u, (v + u) >> 1, av <= au && av <= avu ? v : au <= avu ? u : vu][filter];
            ut[o] = ra[y * (rad + 1) + 1 + i] + gissning;
        }
    }
    const data = new Uint8ClampedArray(bredd * hojd * 4).fill(255);
    for (let i = 0; i < bredd * hojd; i++) for (let c = 0; c < 3; c++) data[i * 4 + c] = ut[i * k + c];
    return { width: bredd, height: hojd, data };
}
