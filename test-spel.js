// Testar spelreglerna. Kör med: node --test

import test from "node:test";
import assert from "node:assert/strict";
import { falt, traff } from "./poang.js";
import { backa, klockmal, nastaTur, nyttSpel, rakna, utgang } from "./spel.js";

// "T20 5 Miss" -> tre pilar
const pilar = text => text.split(" ").filter(Boolean).map(namn => {
    if (namn === "Miss") return { traff: falt(0) };
    if (namn === "Bull") return { traff: falt(25, 2) };
    const multipel = { D: 2, T: 3 }[namn[0]] ?? 1;
    return { traff: falt(Number(namn.replace(/^[DT]/, "")), multipel) };
});
const spela = (val, ...turer) => ({ ...nyttSpel({ spelare: ["A", "B"], ...val }), turer: turer.map(pilar) });
const kvar = spel => rakna(spel).spelare.map(s => s.kvar);

test("falt ger samma svar som traff", () => {
    assert.deepEqual(falt(20, 3), traff(0, 103));
    assert.deepEqual(falt(20, 2), traff(0, 166));
    assert.deepEqual(falt(20), traff(0, 50));
    assert.deepEqual(falt(25), traff(0, 10));
    assert.deepEqual(falt(25, 2), traff(0, 0));
    assert.deepEqual(falt(0), traff(0, 200));
});

test("501 räknar ner och spelarna turas om", () => {
    const s = spela({ typ: 501 }, "T20 T20 T20", "5 1 Miss", "20");
    assert.deepEqual(kvar(s), [301, 495]);
    assert.equal(rakna(s).aktiv, 0);
    assert.equal(rakna(s).tur.slut, false);
});

test("dubbel-out: sista pilen måste vara en dubbel", () => {
    const start = ["T20 T20 T20", "", "T20 T1 Miss", ""];               // 301 - 180 - 63 = 58
    assert.deepEqual(kvar(spela({ typ: 301 }, ...start, "18 D20")), [0, 301]);
    assert.equal(rakna(spela({ typ: 301 }, ...start, "18 D20")).vinnare, 0);
    for (const tur of ["18 20 20", "T20", "19 19 19"]) {                 // enkel ut, för mycket, 1 kvar
        const r = rakna(spela({ typ: 301 }, ...start, tur));
        assert.ok(r.tur.bust, tur);
        assert.equal(r.spelare[0].kvar, 58);
        assert.equal(r.vinnare, null);
    }
    assert.equal(rakna(spela({ typ: 301 }, ...start, "8 Bull")).vinnare, 0);        // bull är en dubbel
});

test("enkel-out: vilket fält som helst avslutar", () => {
    const start = ["T20 T20 T20", "", "T20 T1 Miss", ""];
    assert.equal(rakna(spela({ typ: 301, ut: "enkel" }, ...start, "18 20 20")).vinnare, 0);
    assert.equal(rakna(spela({ typ: 301, ut: "enkel" }, ...start, "19 19 19")).tur.bust, false);     // 1 kvar går bra
    assert.ok(rakna(spela({ typ: 301, ut: "enkel" }, ...start, "T20")).tur.bust);
});

test("pilar efter en bust räknas inte", () => {
    const r = rakna(spela({ typ: 301 }, "T20 T20 T20", "", "T20 T1 Miss", "", "T20 18 D20"));
    assert.equal(r.spelare[0].kvar, 58);
    assert.equal(r.tur.vannLeg, false);
});

test("flera leg: nästa spelare börjar, och matchen vinns på rätt leg", () => {
    const vinst = ["T20 T20 T20", "", "T20 T1 D20", "", "18"];          // 301 - 180 - 103 - 18 = 0, men enkel
    const s = spela({ typ: 301, ut: "enkel", leg: 2 }, ...vinst, "");
    let r = rakna(s);
    assert.deepEqual(r.spelare.map(p => p.leg), [1, 0]);
    assert.equal(r.aktiv, 1);
    assert.deepEqual(kvar(s), [301, 301]);
    assert.equal(r.vinnare, null);
    s.turer.push(...["T20 T20 T20", "", "T20 T1 D20", "", "18"].map(pilar));    // A igen, från andra platsen
    r = rakna(s);
    assert.equal(r.vinnare, 0);
    const antal = s.turer.length;
    nastaTur(s);
    assert.equal(s.turer.length, antal);                                // matchen är slut
});

test("rättar man en gammal pil räknas allt om", () => {
    const s = spela({ typ: 501 }, "T20 20 20", "1 1 1", "");
    s.turer[0][1].traff = falt(20, 3);
    assert.deepEqual(kvar(s), [361, 498]);
    backa(s);
    assert.equal(rakna(s).aktiv, 1);
});

test("cricket: stänga fält, poäng och vinst", () => {
    const s = spela({ typ: "cricket" }, "T20 20 5", "T20 19 Miss", "20 T19 19", "Bull 25 25");
    const [a, b] = rakna(s).spelare;
    assert.equal(a.poang, 20 + 19);                                     // 20 ger inget när B har stängt
    assert.equal(b.poang, 25);
    assert.equal(b.falt[25], 3);
    const v = spela({ typ: "cricket" }, "T20 T19 T18", "", "T17 T16 T15", "", "Bull 25");
    assert.equal(rakna(v).vinnare, 0);
});

test("fri träning räknar poäng och snitt", () => {
    const { spelare: [a] } = rakna(spela({ typ: "fritt", spelare: ["A"] }, "20 20 20", "T20 Miss Miss"));
    assert.equal(a.poang, 120);
    assert.equal(a.snitt, 60);
});

test("förslag på utgång", () => {
    assert.deepEqual(utgang(170, 3, "dubbel"), ["T20", "T20", "Bull"]);
    assert.deepEqual(utgang(40, 3, "dubbel"), ["D20"]);
    assert.deepEqual(utgang(100, 3, "dubbel"), ["T20", "D20"]);
    assert.deepEqual(utgang(20, 1, "enkel"), ["20"]);
    assert.equal(utgang(169, 3, "dubbel"), null);
    assert.equal(utgang(100, 1, "dubbel"), null);
    assert.equal(utgang(3, 1, "dubbel"), null);
    // Varje förslag ska gå jämnt ut, och bara 159, 162, 163, 165, 166, 168 och 169 saknar utgång.
    const varde = namn => pilar(namn)[0].traff;
    const saknas = [];
    for (let kvar = 2; kvar <= 170; kvar++) {
        const vag = utgang(kvar, 3, "dubbel");
        if (!vag) { saknas.push(kvar); continue; }
        assert.equal(vag.reduce((s, n) => s + varde(n).poang, 0), kvar);
        assert.equal(varde(vag.at(-1)).multipel, 2);
    }
    assert.deepEqual(saknas, [159, 162, 163, 165, 166, 168, 169]);
});

test("Around the Clock: rätt ordning, och dubbel eller trippel är ett steg", () => {
    const s = spela({ typ: "klockan" }, "1 D2 T3", "2 3 1", "5 4 Miss");
    const [a, b] = rakna(s).spelare;
    assert.equal(klockmal[a.steg], "5");                    // femman kom före fyran
    assert.equal(klockmal[b.steg], "2");
    assert.equal(rakna(s).tur.summa, 1);
});

test("Around the Clock: efter 20 kommer 25, och sist gäller bara bullseye", () => {
    const till20 = [];
    for (let i = 1; i <= 18; i += 3) till20.push(`${i} ${i + 1} ${i + 2}`, "");
    const s = (...slut) => rakna(spela({ typ: "klockan" }, ...till20, "19 20 25", "", ...slut));
    assert.equal(klockmal[s("25 25 Miss").spelare[0].steg], "Bull");
    assert.equal(s("25 25 Miss").vinnare, null);
    assert.equal(s("25 Bull").vinnare, 0);
    assert.equal(s("25 Bull").spelare[0].pilar, 23);
    // Mitten av bullen duger också som 25, men tar bara ett steg.
    const t = rakna(spela({ typ: "klockan" }, ...till20, "19 20 Bull", ""));
    assert.equal(klockmal[t.spelare[0].steg], "Bull");
    assert.equal(t.vinnare, null);
});

const killer = (liv, spelare, ...turer) => rakna(spela({ typ: "killer", liv, spelare }, ...turer));
const liv = r => r.spelare.map(s => s.liv);

test("Killer: över 21, sedan över spelaren före", () => {
    let r = killer(3, ["A", "B"], "20 1 1", "20 3 Miss", "");
    assert.deepEqual(liv(r), [3, 3]);
    assert.equal(r.tur.grans, 23);
    r = killer(3, ["A", "B"], "20 1 Miss", "");             // 21 räcker inte
    assert.deepEqual(liv(r), [2, 3]);
    assert.equal(r.tur.grans, 21);
    r = killer(3, ["A", "B"], "20 20 Miss", "20 20 Miss", "");  // lika räcker inte, och det börjar om
    assert.deepEqual(liv(r), [3, 2]);
    assert.equal(r.tur.grans, 21);
});

test("Killer: turen avgörs när tre pilar är kastade, eller när det är omöjligt", () => {
    const start = "T20 T20 T1";                             // 123
    assert.equal(killer(3, ["A", "B"], start, "").tur.slut, false);
    assert.equal(killer(3, ["A", "B"], start, "20").tur.slut, false);      // 20 + 120 = 140
    assert.ok(killer(3, ["A", "B"], start, "3").tur.forlorat);             // 3 + 120 = 123
    // Den som har klarat det kastar klart, för nästa ska slå hela summan.
    const r = killer(3, ["A", "B"], "20 20");
    assert.equal(r.tur.slut, false);
    // En pil som studsade ut: turen räknas när nästa tar över.
    assert.deepEqual(liv(killer(3, ["A", "B"], "20", "")), [2, 3]);
});

test("Killer: den som är ute hoppas över, och sist kvar vinner", () => {
    let r = killer(1, ["A", "B", "C"], "20 20 20", "1 1 1", "20 20 Miss", "20 20 20", "");
    assert.deepEqual(liv(r), [1, 0, 1]);
    assert.equal(r.aktiv, 2);                               // A, B (ute), C, A, C
    assert.equal(r.vinnare, null);
    r = killer(1, ["A", "B", "C"], "20 20 20", "1 1 1", "1 1 1");
    assert.equal(r.vinnare, 0);
    const s = spela({ typ: "killer", liv: 1 }, "20", "");   // avgörs av att turen lämnas över
    assert.equal(rakna(s).vinnare, 1);
    nastaTur(s);
    assert.equal(s.turer.length, 2);
    backa(s);
    assert.equal(rakna(s).vinnare, null);
});
