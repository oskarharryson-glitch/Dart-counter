// Testar kast närmast bull. Kör med: node --test

import test from "node:test";
import assert from "node:assert/strict";
import { nyttBullkast, raknaBull } from "./bull.js";
import { Match } from "./match.js";
import { falt } from "./poang.js";

const ny = (...spelare) => {
    const match = new Match(nyttBullkast({ typ: "501", spelare })), vakt = { pilar: [] };
    match.vakt = vakt;
    match.uppdatera();
    return {
        match, vakt,
        kasta(...pilar) {
            vakt.pilar.push(...pilar);
            return match.hantera({ typ: "pilar", pilar });
        },
        draUt() {
            vakt.pilar = [];
            match.hantera({ typ: "tomt" });
        },
        get lage() { return raknaBull(match.spel); },
    };
};
const pil = (x, y = 0) => ({ x, y, sakerhet: 1 });

test("närmast börjar, och resten kommer i ordning", () => {
    const s = ny("A", "B", "C");
    s.kasta(pil(50));
    assert.equal(s.lage.aktiv, 1);
    s.kasta(pil(0, 90));
    assert.equal(s.lage.ordning, null);
    s.kasta(pil(12));
    assert.deepEqual(s.lage.ordning, [2, 0, 1]);
});

test("det går lika bra att dra ut pilen mellan kasten", () => {
    const s = ny("A", "B");
    s.kasta(pil(30));
    s.draUt();
    s.kasta(pil(30.5, 12));
    assert.deepEqual(s.lage.ordning, null);                 // 32,8 mot 30: för lika
    s.draUt();
    s.kasta(pil(40));
    s.draUt();
    s.kasta(pil(20));
    assert.deepEqual(s.lage.ordning, [1, 0]);
});

test("lika: bara de som var lika kastar om", () => {
    const s = ny("A", "B", "C");
    s.kasta(pil(3), pil(100), pil(-5));                     // två i bullseye
    assert.deepEqual([s.lage.grupp, s.lage.aktiv, s.lage.omkast], [[0, 2], 0, true]);
    s.draUt();
    s.kasta(pil(60));
    assert.equal(s.lage.aktiv, 2);
    s.kasta(pil(20));
    assert.deepEqual(s.lage.ordning, [2, 0, 1]);
});

test("alla missar: alla kastar om", () => {
    const s = ny("A", "B");
    s.kasta({ ...pil(200), utanfor: true }, { ...pil(0, 210), utanfor: true });
    assert.deepEqual([s.lage.grupp, s.lage.omkast], [[0, 1], true]);
});

test("en pil som matas in på tangentbordet räknas", () => {
    const s = ny("A", "B");
    s.match.pilar.push({ satt: falt(0), rattad: true });
    s.match.uppdatera();
    s.kasta(pil(80));
    assert.deepEqual(s.lage.ordning, [1, 0]);
});

test("pilen räknas inte två gånger när man siktar själv, men nästa spelares nära pil gör det", () => {
    const s = ny("A", "B");
    s.match.pilar.push({ x: 30, y: 0, rattad: true });
    assert.equal(s.kasta(pil(32)).length, 0);
    assert.equal(s.lage.aktiv, 1);
    s.draUt();
    s.kasta(pil(29));
    assert.equal(s.lage.omkast, true);
});

test("en pil som just har siktats in har ingen träff än", () => {
    const s = ny("A", "B");
    s.kasta(pil(80));
    s.match.pilar.push({ x: 20, y: 0, rattad: true });
    assert.equal(s.match.synliga.length, 2);
    assert.deepEqual(s.lage.ordning, [1, 0]);
});

test("tar man bort en pil får den spelaren kasta igen, och de andras pilar ligger kvar", () => {
    const s = ny("A", "B"), fel = pil(70);
    s.kasta(fel);
    s.kasta(pil(10));
    s.match.taBort(fel);
    assert.deepEqual([s.lage.aktiv, s.lage.ordning], [0, null]);
    s.kasta(pil(40));
    assert.deepEqual(s.lage.ordning, [1, 0]);
});

test("extra pilar räknas inte när allt är klart", () => {
    const s = ny("A", "B");
    s.kasta(pil(70), pil(10));
    assert.equal(s.kasta(pil(1)).length, 0);
    assert.deepEqual(s.lage.ordning, [1, 0]);
});

test("menyn: kast räknas inte medan den är öppen, men en pil som sitter kvar gör det sedan", () => {
    const s = ny("A", "B");
    s.match.paus = true;
    s.kasta(pil(10));
    s.draUt();
    s.kasta(pil(70));
    assert.equal(s.lage.aktiv, 0);
    s.match.fortsatt();
    assert.equal(s.lage.aktiv, 1);
});
