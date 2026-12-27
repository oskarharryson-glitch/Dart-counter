// Kör med: node --test

import test from "node:test";
import assert from "node:assert/strict";
import { poang, traff, sektorer } from "./poang.js";
import { arGiltigFyrhorning, beraknaHomografi, transformera } from "./homografi.js";
import { kalibreringspunkter } from "./tavla.js";

test("bull, trippel, dubbel och miss", () => {
    assert.equal(poang(0, 0), 50);
    assert.equal(poang(10, 0), 25);
    assert.equal(traff(0, 103).namn, "T20");
    assert.equal(traff(166, 0).namn, "D6");
    assert.equal(traff(0, -50).namn, "3");
    assert.equal(traff(-166, 0).namn, "D11");
    assert.equal(poang(0, 171), 0);
});

test("varje sektor träffas i mitten och nära båda trådarna", () => {
    sektorer.forEach((sektor, i) => {
        for (const avvikelse of [-8.9, 0, 8.9]) {
            const v = (i * 18 + avvikelse) * Math.PI / 180;
            assert.equal(traff(130 * Math.sin(v), 130 * Math.cos(v)).sektor, sektor);
        }
    });
});

// En låtsaskamera 45° från sidan och lite underifrån, 450 mm från tavlan.
function kamera({ x, y }) {
    const s = Math.SQRT1_2;
    const z = 450 + x * s;                      // höger sida är längre bort
    return { x: 960 + 1100 * x * s / z, y: 540 - 1100 * (y + 30) / z };
}

test("homografin hittar tillbaka till rätt mm i 45 graders vinkel", () => {
    const bild = kalibreringspunkter.map(kamera);
    assert.ok(arGiltigFyrhorning(bild));
    const H = beraknaHomografi(bild, kalibreringspunkter);

    for (const p of [{ x: 0, y: 0 }, { x: 0, y: 103 }, { x: -120, y: 80 }, { x: 90, y: -100 }]) {
        const svar = transformera(H, kamera(p));
        assert.ok(Math.hypot(svar.x - p.x, svar.y - p.y) < 1e-6);
    }
});

test("fel ordning och punkter på linje underkänns", () => {
    const [a, b, c, d] = kalibreringspunkter.map(kamera);
    assert.equal(arGiltigFyrhorning([a, c, b, d]), false);
    assert.equal(arGiltigFyrhorning([d, c, b, a]), false);
    assert.equal(arGiltigFyrhorning([0, 1, 2, 3].map(i => ({ x: i, y: i }))), false);
    assert.equal(arGiltigFyrhorning([a, a, b, c]), false);
});
