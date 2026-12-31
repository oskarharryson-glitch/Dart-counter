// Testar att spelet följer med tavlan. Kör med: node --test

import test from "node:test";
import assert from "node:assert/strict";
import { Match } from "./match.js";
import { nyttSpel } from "./spel.js";

// En låtsad vakt: vi bestämmer själva vilka pilar som sitter i tavlan.
const ny = () => {
    const match = new Match(nyttSpel({ typ: "fritt", spelare: ["A"] })), vakt = { pilar: [] };
    match.vakt = vakt;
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
        turer: () => match.spel.turer.map(t => t.map(p => p.traff.namn).join(" ")),
    };
};
const t20 = () => ({ x: 0, y: 103, sakerhet: 1 }), bull = () => ({ x: 0, y: 0, sakerhet: 1 });
const miss = () => ({ x: 200, y: 0, sakerhet: 1 });

test("tom tavla betyder nästa tur, men bara om något har kastats", () => {
    const s = ny();
    s.draUt();
    s.kasta(t20());
    s.kasta(bull());
    s.draUt();
    s.draUt();
    s.kasta(bull());
    assert.deepEqual(s.turer(), ["T20 Bull", "Bull"]);
});

test("Nästa medan pilarna sitter kvar: de räknas inte igen, men nya gör det", () => {
    const s = ny();
    s.kasta(t20());
    s.match.nasta();
    s.kasta(bull());
    assert.deepEqual(s.turer(), ["T20", "Bull"]);
});

test("en felaktig miss tar aldrig en riktig pils plats", () => {
    const s = ny();
    s.kasta(miss());
    s.kasta(t20());
    s.kasta(t20());
    s.kasta(bull());
    assert.deepEqual(s.turer(), ["T20 T20 Bull"]);
});

test("flera felaktiga missar ger plats åt pilarna som sitter i tavlan", () => {
    const s = ny();
    s.kasta(miss());
    s.kasta(miss());
    s.vakt.pilar = [];                                      // skuggorna försvann
    s.kasta(t20());
    s.kasta(bull(), t20());
    assert.deepEqual(s.turer(), ["T20 Bull T20"]);
});

test("missen som inte syns längre byts ut före den som sitter i tavlan", () => {
    const s = ny(), sitter = miss(), borta = miss();
    s.kasta(sitter, borta);
    s.vakt.pilar = [sitter];
    s.kasta(t20());
    s.kasta(bull());
    assert.ok(s.match.pilar.includes(sitter));
    assert.deepEqual(s.turer(), ["Miss T20 Bull"]);
});

test("en miss som användaren har matat in byts aldrig ut", () => {
    const s = ny();
    s.match.pilar.push({ satt: { namn: "Miss", poang: 0 }, rattad: true });
    s.kasta(t20());
    s.kasta(t20());
    s.kasta(bull());
    assert.deepEqual(s.turer(), ["Miss T20 T20"]);
});

test("tar man bort en pil får en som väntar plats", () => {
    const s = ny(), fel = t20();
    s.kasta(fel, t20(), t20());
    assert.equal(s.kasta(bull()).length, 0);
    s.match.taBort(fel);
    assert.deepEqual(s.turer(), ["T20 T20 Bull"]);
});

test("full tur utan pilar i tavlan: nästa pil hör till nästa tur", () => {
    const s = ny();
    for (let i = 0; i < 3; i++) s.match.pilar.push({ satt: { namn: "Miss", poang: 0 }, rattad: true });
    s.kasta(bull());
    assert.deepEqual(s.turer(), ["Miss Miss Miss", "Bull"]);
});

test("en pil som användaren redan har siktat in räknas en gång", () => {
    const s = ny();
    s.match.pilar.push({ x: 2, y: 101, rattad: true });
    assert.equal(s.kasta(t20()).length, 0);
    s.draUt();
    assert.deepEqual(s.turer(), ["T20", ""]);
});
