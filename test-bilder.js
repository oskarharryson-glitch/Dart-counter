// Testar pildetekteringen på riktiga foton. Kör med: node --test
//
// Bilderna ligger i testbilder/ tillsammans med facit.json. Mappen följer inte med
// till GitHub, så testerna hoppas över om den saknas.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import { sattRingar, traff } from "./poang.js";
import { beraknaHomografi, transformera } from "./homografi.js";
import { finjusteraKalibrering, matRingar } from "./kalibrering.js";
import { kalibreringspunkter } from "./tavla.js";
import { Pilvakt } from "./pilvakt.js";
import { larLjus } from "./detektering.js";

const mapp = new URL("./testbilder/", import.meta.url);
const finns = fs.existsSync(new URL("facit.json", mapp));
const serier = finns ? JSON.parse(fs.readFileSync(new URL("facit.json", mapp))) : [];

const homografi = serie => beraknaHomografi(kalibreringspunkter, serie.kalibrering.map(([x, y]) => ({ x, y })));

// Låtsas vara kameran: samma bild kommer femton gånger i rad, som när tavlan är stilla.
// Som i appen räknas lampans läge ut från noll efter de första kasten.
// ljus är lampan från förra gången, om den finns sparad.
// Med gunga = true flyttar sig tavlan ett par pixlar från bild till bild.
// [3, 2] betyder att den nya pilen i bild 3 studsar: den faller och syns bara i två bilder.
// "hand" är förra bilden med en arm som sträcks in över tavlan och dras tillbaka.
function spela(serie, { bilder: ordning, lar = 3, gunga, ljus = null }) {
    const bilder = {};
    for (const nr of ordning.flatMap(o => Array.isArray(o) ? o[0] : o)) {
        if (nr !== "hand") bilder[nr] ??= lasPng(new URL(serie.bilder[nr], mapp));
    }
    const vakt = new Pilvakt(homografi(serie), bilder[ordning[0]], ljus);
    sattRingar(matRingar(bilder[ordning[0]], vakt.H));
    const svar = [];
    let tid = 0;
    ordning.forEach((post, i) => {
        const [nr, ganger] = Array.isArray(post) ? post : [post, 15];
        for (let k = 0; k < ganger; k++) {
            const fore = bilder[[ordning[i - 1]].flat()[0]];
            const bild = nr === "hand" ? medArm(fore, Math.sin((k + 1) / (ganger + 1) * Math.PI))
                : ganger < 15 ? fallande(fore, bilder[nr], k) : gunga ? flytta(bilder[nr], [0, 2, 4, 5, 4, 2][k % 6], [0, 1, 1, 2, 1, 1][k % 6]) : bilder[nr];
            const s = vakt.steg(forminska(bild), () => bild, tid += 60);
            // "skymd" och "oklart" betyder bara att vakten inte vet än, eller att det var en skugga.
            if (!s || ["rorelse", "skymd", "oklart", "tillbaka"].includes(s.typ)) continue;
            let nya = s;
            if (s.typ === "lar" || (s.typ === "pilar" && lar > 0 && vakt.minnen.length)) {
                lar--;
                const u = vakt.underlag(), efter = vakt.sattLjus(larLjus(u.minnen, u.H, u.bredd, u.hojd, u.start));
                if (s.typ === "lar") nya = efter;
            }
            if (nya?.typ === "pilar") svar.push(nya.pilar.map(p => traff(p.x, p.y).namn).sort().join("+"));
            else if (nya && nya.typ !== "oklart") svar.push(nya.typ);
        }
    });
    return svar;
}

for (const serie of serier) for (const foljd of serie.foljder) {
    // kandBrist: ett fel vi vet om. Testet körs och visas, men räknas som "todo".
    test(`${serie.namn}: ${foljd.namn}`, { todo: foljd.kandBrist }, () => {
        assert.deepEqual(spela(serie, foljd), foljd.svar);
    });
}
// Punkter som är satta en bit fel ska hamna på samma ställe som punkter som är satta rätt.
for (const serie of serier) test(`${serie.namn}: kalibreringen rättar sneda punkter`, () => {
    const bild = lasPng(new URL(serie.bilder[0], mapp));
    const ratt = finjusteraKalibrering(bild, homografi(serie));
    assert.ok(ratt.fel < 0.8 && ratt.antal > 0.85, `fel ${ratt.fel} mm, ${ratt.antal} av kanterna`);
    const sneda = serie.kalibrering.map(([x, y], i) => [x + [9, -8, 7, -9][i], y + [-7, 8, 9, -8][i]]);
    const svar = finjusteraKalibrering(bild, homografi({ kalibrering: sneda }));
    for (const p of kalibreringspunkter) {
        const a = transformera(ratt.H, p), b = transformera(svar.H, p);
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1);
    }
});
test("testbilder saknas", { skip: finns }, () => {});

// En hudfärgad arm från höger. hur = 0-1: så långt in den når.
function medArm({ width: b, height: h, data }, hur) {
    const ut = new Uint8ClampedArray(data), spets = b * (1 - 0.75 * hur), mitt = h * 0.6;
    for (let y = mitt - 70 | 0; y < mitt + 70; y++) for (let x = spets | 0; x < b; x++) {
        if (Math.hypot(Math.min(0, x - spets - 70), y - mitt) < 70) ut.set([205, 150, 120], (y * b + x) * 4);
    }
    return { width: b, height: h, data: ut };
}

// Det som skiljer bilderna åt (pilen) ritas en bit längre ner för varje bild.
function fallande(fore, efter, k) {
    const { width: b, height: h, data } = fore, ut = new Uint8ClampedArray(data);
    const dx = -12 * k, dy = 30 * k + 25 * k * k;
    const skiljer = i => Math.abs(efter.data[i * 4] - data[i * 4]) + Math.abs(efter.data[i * 4 + 1] - data[i * 4 + 1]) > 60;
    for (let i = 0; i < b * h; i++) {
        // Trådarna kan också skilja lite, men de är tunna. Då skiljer inte pixlarna runt om.
        const x = i % b + dx, y = (i / b | 0) + dy;
        if ([0, 4, -4, 4 * b, -4 * b].every(d => skiljer(i + d)) && x >= 0 && y < h) ut.set(efter.data.subarray(i * 4, i * 4 + 4), (y * b + x) * 4);
    }
    return { width: b, height: h, data: ut };
}

function flytta({ width, height, data }, dx, dy) {
    const ut = new Uint8ClampedArray(data.length);
    for (let y = dy; y < height; y++) {
        const fran = (y - dy) * width * 4;
        ut.set(data.subarray(fran, fran + (width - dx) * 4), (y * width + dx) * 4);
    }
    return { width, height, data: ut };
}

function forminska({ width, height, data }, k = 4) {
    const b = Math.floor(width / k), h = Math.floor(height / k), ut = new Uint8ClampedArray(b * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) for (let c = 0; c < 4; c++) {
        let summa = 0;                              // medelvärdet av k x k pixlar, som i webbläsaren
        for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) summa += data[((y * k + dy) * width + x * k + dx) * 4 + c];
        ut[(y * b + x) * 4 + c] = summa / (k * k);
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
