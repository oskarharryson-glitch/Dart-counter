// Kopplar ihop kamera, kalibrering och poäng med det som syns på skärmen.
//
// Alla punkter sparas i videons pixlar, inte skärmens. Då stämmer de även
// när skärmen vrids eller panelen ändrar storlek.

import { falt, naraTrad, sattRingar, traff } from "./poang.js";
import { visaStallning } from "./stallning.js";
import { arX01, backa, nastaTur, nyttSpel, rakna, speltyper, utgang } from "./spel.js";
import { arGiltigFyrhorning, beraknaHomografi, transformera } from "./homografi.js";
import { finjusteraKalibrering, matRingar } from "./kalibrering.js";
import { kalibreringspunkter, ritaTavla } from "./tavla.js";
import { Kamera } from "./kamera.js";
import { Pilvakt } from "./pilvakt.js";

const $ = id => document.getElementById(id);
const video = $("video");
const overlagg = $("overlagg");
const lupp = $("lupp");
const kamera = new Kamera(video);

// --- Appens tillstånd ---

let lage = "kalibrera";      // "kalibrera" eller "poang"
let punkter = [];            // kalibreringspunkterna i bilden, högst fyra
let spel = lasSpel();        // allt som har kastats (se spel.js)
let vantaTomt = false;       // turen är bytt, men de gamla pilarna sitter kvar i tavlan
let rattas = null;           // pilen som tangentbordet är öppet för
let vald = null;             // pilen som användaren rättar
let status = "";
let vakt = null;             // letar efter pilar (se pilvakt.js)
let larare = null;           // tråden som räknar ut var lampan sitter (se ljus.js)
let inlast = false;          // kommer kalibreringen från en tidigare gång?
let inpassad = false;        // har appen själv hittat trådarna?
let bildTillTavla = null;    // homografi: pixlar -> mm
let tavlaTillBild = null;    // homografi: mm -> pixlar
let drag = null;             // den punkt som fingret håller i just nu

// Turens pilar, högst tre. En pil har sin plats i mm (x, y) och en träff. Har användaren
// eller appen bestämt träffen utan att veta platsen ligger den i pil.satt.
const pilar = () => spel.turer.at(-1);

function lasSpel() {
    try {
        const sparat = JSON.parse(localStorage.getItem("dart.spel"));
        if (sparat?.turer?.length) return sparat;
    } catch (fel) {
        console.warn("Kunde inte läsa det sparade spelet:", fel);
    }
    return null;
}

function raknaOmHomografi() {
    const giltig = punkter.length === 4 && arGiltigFyrhorning(punkter);
    bildTillTavla = giltig ? beraknaHomografi(punkter, kalibreringspunkter) : null;
    tavlaTillBild = giltig ? beraknaHomografi(kalibreringspunkter, punkter) : null;
}

// Lampan sitter still i förhållande till tavlan. Därför sparas den till nästa gång.
const ljusnyckel = () => kamera.nyckel + " ljus 2";

function sparaKalibrering() {
    if (bildTillTavla) localStorage.setItem(kamera.nyckel, JSON.stringify(punkter));
}

// Körs när kamera, zoom eller upplösning har ändrats: den gamla kalibreringen
// gäller inte längre, men det kan finnas en sparad för det nya läget.
function lasKalibrering() {
    punkter = JSON.parse(localStorage.getItem(kamera.nyckel)) ?? [];
    inlast = punkter.length === 4;
    inpassad = false;
    lage = "kalibrera";
    vakt = null;
    vald = null;
    drag = null;
    lupp.hidden = true;
    raknaOmHomografi();
    passaIn();
    uppdatera();
}

// Letar upp trådarna i bilden och flyttar punkterna så att linjerna följer dem exakt.
function passaIn() {
    if (!tavlaTillBild) return;
    const fin = finjusteraKalibrering(hamtaBild(1), tavlaTillBild);
    inpassad = fin !== null && fin.antal > 0.6;
    if (inpassad) flyttaPunkter(fin.H);
}

function flyttaPunkter(H) {
    punkter = kalibreringspunkter.map(p => transformera(H, p));
    raknaOmHomografi();
}

// --- Skärmen ---

// Hur videon ligger på skärmen. object-fit: contain skalar den och centrerar den.
function bildlage() {
    const ruta = overlagg.getBoundingClientRect();
    const skala = Math.min(ruta.width / video.videoWidth, ruta.height / video.videoHeight);
    return {
        skala,
        vanster: ruta.left + (ruta.width - video.videoWidth * skala) / 2,
        topp: ruta.top + (ruta.height - video.videoHeight * skala) / 2,
    };
}

function skarmTillBild(handelse) {
    const { skala, vanster, topp } = bildlage();
    return { x: (handelse.clientX - vanster) / skala, y: (handelse.clientY - topp) / skala };
}

function uppdatera() {
    if (!video.videoWidth) return;
    ritaOverlagg();
    ritaGuide();

    const kalibrerar = lage === "kalibrera";
    $("kalibrering").hidden = !kalibrerar;
    $("klar").hidden = !kalibrerar;
    $("borjaom").hidden = !kalibrerar;
    const siktar = vald !== null;
    $("nasta").hidden = $("nyttspel").hidden = kalibrerar || siktar;
    $("tabort").hidden = kalibrerar || !siktar;
    $("omkalibrera").hidden = $("tomtavla").hidden = kalibrerar;
    $("resultat").hidden = kalibrerar;
    $("klar").disabled = !bildTillTavla;
    $("borjaom").disabled = punkter.length === 0;
    $("instruktion").textContent = instruktion();

    if (kalibrerar || !spel) return;
    for (const pil of pilar()) pil.traff = pil.satt ?? traff(pil.x, pil.y);
    localStorage.setItem("dart.spel", JSON.stringify(spel));
    const r = rakna(spel);
    visaStallning($("stallning"), spel, r);

    const viktigt = siktar ? "" : handelse(r);
    $("status").textContent = siktar ? "Tryck där spetsen sitter, eller ta bort pilen."
        : viktigt || [status, utgangstips(r)].filter(Boolean).join(" ");
    $("status").classList.toggle("stor", viktigt !== "");
    document.querySelectorAll(".pil").forEach((knapp, i) => {
        const pil = pilar()[i];
        knapp.textContent = pil ? pil.traff.namn + (osaker(pil) ? " ?" : "") : "–";
        knapp.disabled = i > pilar().length;
        knapp.classList.toggle("tom", !pil);
        knapp.classList.toggle("osaker", pil !== undefined && osaker(pil));
        knapp.classList.toggle("vald", pil !== undefined && pil === vald);
        knapp.ariaLabel = pil ? `Pil ${i + 1}: ${pil.traff.namn}. Tryck för att ändra.` : `Mata in pil ${i + 1}`;
    });
    $("summa").textContent = r.tur.bust ? "Bust" : summa(pilar());

    const forra = spel.turer.at(-2);
    $("forra").hidden = !forra;
    $("angra").disabled = pilar().length > 0;
    if (forra) $("forratext").textContent = `Förra: ${summa(forra)}`;
    document.querySelectorAll(".forrapil").forEach((knapp, i) => {
        knapp.textContent = forra?.[i]?.traff.namn ?? "–";
        knapp.disabled = !forra || i > forra.length;
    });
}

// Bust och vinst ska synas tydligt.
function handelse({ spelare, aktiv, tur, vinnare }) {
    if (vinnare !== null) return `${spelare[vinnare].namn} vann matchen!`;
    if (tur.vannLeg) return `${spelare[aktiv].namn} vann leget!`;
    return tur.bust ? "Bust! Turen räknas inte." : "";
}

function utgangstips({ spelare, aktiv, tur }) {
    if (!arX01(spel) || tur.slut) return "";
    const vag = utgang(spelare[aktiv].kvar, 3 - pilar().length, spel.ut);
    return vag ? `Gå ut: ${vag.join(" ")}` : "";
}

const namn = lista => lista.map(p => (p.satt ?? traff(p.x, p.y)).namn);
// Skymd spets, dålig passning eller precis vid en tråd: användaren bör titta själv.
const otydlig = pil => pil.skymd || pil.sakerhet < 0.6;
const osaker = pil => !pil.rattad && (pil.satt ? true : otydlig(pil) || naraTrad(pil.x, pil.y));
const summa = lista => lista.reduce((s, p) => s + p.traff.poang, 0);

function instruktion() {
    if (punkter.length < 4) {
        const { namn } = kalibreringspunkter[punkter.length];
        return `Punkt ${punkter.length + 1} av 4: tryck där tråden mellan ${namn} `
            + "möter dubbelringens ytterkant.";
    }
    if (!bildTillTavla) return "Punkterna ligger i fel ordning. Dra dem rätt eller börja om.";
    if (inpassad) return "Appen hittade trådarna. Följer linjerna tavlan? Tryck på Klar.";
    if (inlast) return "Sparad kalibrering. Följer linjerna tavlan? Annars drar du i punkterna.";
    return "Dra i punkterna tills linjerna följer trådarna. Tryck sedan på Klar.";
}

function ritaOverlagg() {
    // Canvasen har videons upplösning, så vi kan rita direkt i bildens pixlar.
    if (overlagg.width !== video.videoWidth || overlagg.height !== video.videoHeight) {
        overlagg.width = video.videoWidth;
        overlagg.height = video.videoHeight;
    }
    const ctx = overlagg.getContext("2d");
    ctx.clearRect(0, 0, overlagg.width, overlagg.height);

    const px = 1 / bildlage().skala;    // en skärmpixel, mätt i bildpixlar
    if (tavlaTillBild) {
        ritaTavla(ctx, tavlaTillBild, { farg: "#58d8ff", tjocklek: 1.25 * px, textstorlek: 14 * px });
    }
    if (lage === "kalibrera") {
        for (const p of punkter) ritaSikte(ctx, p, "#ffd60a", px);
    }
    if (lage !== "poang" || !spel) return;
    for (const pil of pilar()) {
        if (pil.x !== undefined) ritaSikte(ctx, transformera(tavlaTillBild, pil), pil === vald ? "#fff" : "#ff4fd8", px);
    }
}

// En ring med tom mitt, så att man ser vad som finns under.
function ritaSikte(ctx, { x, y }, farg, px) {
    ctx.beginPath();
    ctx.arc(x, y, 9 * px, 0, 2 * Math.PI);
    ctx.lineWidth = 4 * px;
    ctx.strokeStyle = "#000";
    ctx.stroke();
    ctx.lineWidth = 2 * px;
    ctx.strokeStyle = farg;
    ctx.stroke();
}

// Den lilla tavlan som visar vilken punkt som står på tur.
function ritaGuide() {
    const guide = $("guide");
    const ctx = guide.getContext("2d");
    const s = guide.width / 420;         // 420 mm ska få plats
    const tillGuide = [s, 0, guide.width / 2, 0, -s, guide.height / 2, 0, 0];

    ctx.clearRect(0, 0, guide.width, guide.height);
    ritaTavla(ctx, tillGuide, { farg: "#b3bcbd", tjocklek: 1, textstorlek: 18 });

    kalibreringspunkter.forEach((punkt, i) => {
        const { x, y } = transformera(tillGuide, punkt);
        ctx.beginPath();
        ctx.arc(x, y, i === punkter.length ? 13 : 7, 0, 2 * Math.PI);
        ctx.fillStyle = i <= punkter.length ? "#ffd60a" : "#59666c";
        ctx.fill();
    });
}

// Förstoring av det som fingret skymmer, i hörnet längst bort från fingret.
function ritaLupp({ x, y }) {
    const ctx = lupp.getContext("2d");
    const mitt = lupp.width / 2;
    const forstoring = 4;                                           // jämfört med skärmen
    const skala = bildlage().skala * forstoring * lupp.width / 160; // luppen är 160 px bred

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, lupp.width, lupp.height);
    ctx.setTransform(skala, 0, 0, skala, mitt - x * skala, mitt - y * skala);
    ctx.drawImage(video, 0, 0, video.videoWidth, video.videoHeight);
    ctx.drawImage(overlagg, 0, 0);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.moveTo(mitt - 30, mitt); ctx.lineTo(mitt + 30, mitt);
    ctx.moveTo(mitt, mitt - 30); ctx.lineTo(mitt, mitt + 30);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#fff";
    ctx.stroke();

    lupp.classList.toggle("hoger", x < video.videoWidth / 2);
    lupp.hidden = false;
}

// --- Fingret på bilden ---

overlagg.addEventListener("pointerdown", h => {
    if (drag || !video.videoWidth) return;
    const p = skarmTillBild(h);
    if (p.x < 0 || p.y < 0 || p.x > video.videoWidth || p.y > video.videoHeight) return;

    // Nära en befintlig punkt: ta tag i den. Annars: sätt nästa.
    const avstand = q => Math.hypot(q.x - p.x, q.y - p.y);
    const nara = lista => {
        const bast = [...lista].sort((a, b) => avstand(a) - avstand(b))[0];
        return bast && avstand(bast) * bildlage().skala < 36 ? bast : null;
    };

    let punkt;
    if (lage === "poang") {
        const satta = pilar().filter(pil => pil.x !== undefined).map(pil => ({ ...transformera(tavlaTillBild, pil), pil }));
        if (vald) {
            punkt = { ...p, pil: vald };
        } else if ((punkt = nara(satta))) {
            vald = punkt.pil;
        } else if (pilar().length < 3) {
            vald = {};
            punkt = { ...p, pil: vald };
            pilar().push(vald);
        } else {
            return;
        }
    } else {
        if ((punkt = nara(punkter))) {
            // Punkten flyttas i stället för att en ny sätts.
        } else if (punkter.length < 4) {
            punkt = p;
            punkter.push(punkt);
        } else {
            return;
        }
    }

    // Avståndet mellan finger och punkt behålls, så att punkten inte hoppar.
    drag = { id: h.pointerId, punkt, dx: punkt.x - p.x, dy: punkt.y - p.y };
    overlagg.setPointerCapture(h.pointerId);
    punktFlyttad();
});

overlagg.addEventListener("pointermove", h => {
    if (h.pointerId !== drag?.id) return;
    const p = skarmTillBild(h);
    drag.punkt.x = Math.min(video.videoWidth, Math.max(0, p.x + drag.dx));
    drag.punkt.y = Math.min(video.videoHeight, Math.max(0, p.y + drag.dy));
    punktFlyttad();
});

for (const typ of ["pointerup", "pointercancel"]) {
    overlagg.addEventListener(typ, h => {
        if (h.pointerId !== drag?.id) return;
        drag = null;
        vald = null;
        lupp.hidden = true;
        if (lage === "kalibrera") {
            passaIn();
            sparaKalibrering();
        } else {
            status = "";
        }
        uppdatera();
    });
}

function punktFlyttad() {
    if (lage === "kalibrera") {
        inlast = inpassad = false;
        raknaOmHomografi();
    } else {
        const { pil } = drag.punkt;
        minnsProgrammet(pil);
        delete pil.satt;
        Object.assign(pil, transformera(bildTillTavla, drag.punkt), { rattad: true });
    }
    uppdatera();
    ritaLupp(drag.punkt);
}

// --- Knapparna ---

$("klar").addEventListener("click", () => {
    lage = "poang";
    const bild = hamtaBild(1);
    vakt = new Pilvakt(tavlaTillBild, bild, JSON.parse(localStorage.getItem(ljusnyckel())));
    if (vakt.foljer) {
        flyttaPunkter(vakt.H);
        sparaKalibrering();
        sattRingar(matRingar(bild, vakt.H));
    }
    status = "Vänta, läser in den tomma tavlan …";
    vantaTomt = false;
    if (!spel) {
        spel = nyttSpel({ typ: "fritt", spelare: ["Spelare 1"] });
        oppnaSpelval();
    }
    uppdatera();
});
$("omkalibrera").addEventListener("click", () => {
    lage = "kalibrera";
    vakt = null;
    vald = null;
    uppdatera();
});
$("tomtavla").addEventListener("click", () => {
    vakt.borjaOm();
    vantaTomt = false;
    status = "Vänta, läser in den tomma tavlan …";
    $("mer").open = false;
    uppdatera();
});
$("nasta").addEventListener("click", () => {
    // Sitter pilarna kvar räknas inget nytt förrän de är utdragna.
    vantaTomt = !vakt.arTomNu;
    status = vantaTomt ? "Dra ut pilarna." : "Redo. Kasta!";
    byttTur();
    uppdatera();
});
$("angra").addEventListener("click", () => {
    backa(spel);
    status = "Tillbaka till förra turen. Tryck på en pil för att ändra den.";
    uppdatera();
});
$("tabort").addEventListener("click", () => taBort(vald));

function taBort(pil) {
    for (const tur of spel.turer) if (tur.includes(pil)) tur.splice(tur.indexOf(pil), 1);
    vald = null;
    status = "";
    uppdatera();
}

// --- Tangentbordet ---

const tangentbord = $("tangentbord");
let multipel = 1;
for (const [text, sektor, m] of [...Array(20)].map((_, i) => [i + 1, i + 1]).concat([["25", 25, 1], ["Bull", 25, 2], ["Miss", 0, 0]])) {
    const knapp = document.createElement("button");
    Object.assign(knapp, { textContent: text, traff: () => falt(sektor, m ?? multipel) });
    knapp.classList.toggle("bred", m !== undefined && sektor === 25);
    knapp.addEventListener("click", () => {
        const { pil, tur } = rattas;
        minnsProgrammet(pil);
        pil.satt = pil.traff = knapp.traff();
        pil.rattad = true;
        if (!tur.includes(pil)) tur.push(pil);
        status = "";
        tangentbord.close();
        uppdatera();
    });
    $("tangenter").append(knapp);
}
const valjMultipel = m => {
    multipel = m;
    for (const knapp of $("multipel").children) knapp.classList.toggle("vald", Number(knapp.dataset.m) === m);
    for (const knapp of $("tangenter").children) {
        const { namn } = knapp.traff();
        knapp.textContent = namn;
        knapp.classList.toggle("nu", namn === rattas?.pil.traff?.namn);
    }
};
for (const knapp of $("multipel").children) knapp.addEventListener("click", () => valjMultipel(Number(knapp.dataset.m)));

// Öppnas för pil nummer i i en tur. Finns den inte läggs en ny till när man väljer poäng.
function oppnaTangentbord(tur, i) {
    rattas = { tur, pil: tur[i] ?? {} };
    const { traff: nu } = rattas.pil;
    $("tangenttitel").textContent = nu ? `Pil ${i + 1}: ${nu.namn}. Vad ska det vara?` : `Vad träffade pil ${i + 1}?`;
    $("sikta").hidden = tur !== pilar();
    $("tabortpil").hidden = !nu;
    valjMultipel(nu && nu.sektor !== 25 ? Math.max(1, nu.multipel) : 1);
    tangentbord.showModal();
}
document.querySelectorAll(".pil").forEach((knapp, i) => knapp.addEventListener("click", () => {
    vald = null;
    oppnaTangentbord(pilar(), i);
}));
document.querySelectorAll(".forrapil").forEach((knapp, i) => knapp.addEventListener("click", () => {
    oppnaTangentbord(spel.turer.at(-2), i);
}));
$("sikta").addEventListener("click", () => {
    tangentbord.close();
    // En pil som inte finns än läggs till när man trycker i bilden.
    vald = rattas.tur.includes(rattas.pil) ? rattas.pil : null;
    if (!vald) status = "Tryck där spetsen sitter.";
    uppdatera();
});
$("tabortpil").addEventListener("click", () => {
    tangentbord.close();
    taBort(rattas.pil);
});
$("stang").addEventListener("click", () => tangentbord.close());

// Vad trodde appen innan användaren rättade? Det skrivs i testbildens filnamn.
const minnsProgrammet = pil => { pil.program ??= pil.traff?.namn ?? "ingen"; };

// --- Nytt spel ---

const spelval = $("spelval");
for (const [typ, text] of Object.entries(speltyper)) {
    const rad = document.createElement("label"), val = document.createElement("input"), ruta = document.createElement("span");
    Object.assign(val, { type: "radio", name: "typ", value: typ });
    ruta.textContent = text;
    rad.append(val, ruta);
    $("typval").append(rad);
}
const visaRattVal = () => {
    const typ = spelval.querySelector("[name=typ]:checked")?.value;
    $("utval").hidden = !arX01({ typ });
    $("legval").hidden = typ === "fritt";
};
$("typval").addEventListener("change", visaRattVal);

function visaNamn(lista) {
    $("namnlista").replaceChildren(...lista.map((namn, i) => Object.assign(document.createElement("input"), {
        value: namn, placeholder: `Spelare ${i + 1}`, maxLength: 16, ariaLabel: `Spelare ${i + 1}`, autocomplete: "off",
    })));
    $("fler").disabled = lista.length >= 8;
    $("farre").disabled = lista.length <= 1;
}
const inskrivna = () => [...$("namnlista").children].map(f => f.value);
$("fler").addEventListener("click", () => visaNamn([...inskrivna(), ""]));
$("farre").addEventListener("click", () => visaNamn(inskrivna().slice(0, -1)));

// Fyller i samma val som förra gången.
function oppnaSpelval() {
    if (spelval.open) return;
    const forut = JSON.parse(localStorage.getItem("dart.spelval")) ?? { typ: "501", ut: "dubbel", leg: 1, spelare: [""] };
    for (const id of ["typ", "ut", "leg"]) spelval.querySelector(`[name=${id}][value="${forut[id]}"]`).checked = true;
    visaNamn(forut.spelare);
    visaRattVal();
    spelval.returnValue = "";
    spelval.showModal();
}
$("nyttspel").addEventListener("click", oppnaSpelval);
spelval.addEventListener("close", () => {
    if (spelval.returnValue !== "starta") return;
    const varde = id => spelval.querySelector(`[name=${id}]:checked`).value;
    const val = {
        typ: varde("typ"), ut: varde("ut"), leg: varde("typ") === "fritt" ? 1 : Number(varde("leg")),
        spelare: inskrivna().map(n => n.trim()),
    };
    localStorage.setItem("dart.spelval", JSON.stringify(val));
    spel = nyttSpel({ ...val, spelare: val.spelare.map((n, i) => n || `Spelare ${i + 1}`) });
    vantaTomt = vakt !== null && !vakt.arTomNu;
    vald = null;
    status = vantaTomt ? "Dra ut pilarna." : "Redo. Kasta!";
    uppdatera();
});
$("borjaom").addEventListener("click", () => {
    punkter = [];
    raknaOmHomografi();
    uppdatera();
});

// --- Pildetekteringen ---

// Läser av kamerabilden, eventuellt förminskad. Samma canvas används om och om igen.
const dukar = {};
function hamtaBild(forminskning) {
    const b = Math.round(video.videoWidth / forminskning), h = Math.round(video.videoHeight / forminskning);
    const ctx = dukar[forminskning] ??= document.createElement("canvas")
        .getContext("2d", { willReadFrequently: true });
    if (ctx.canvas.width !== b || ctx.canvas.height !== h) Object.assign(ctx.canvas, { width: b, height: h });
    ctx.drawImage(video, 0, 0, b, h);
    return ctx.getImageData(0, 0, b, h);
}

// Tittar på tavlan 10-15 gånger i sekunden. Pausen räknas från att förra varvet är klart,
// så att en långsam mobil inte hamnar efter.
function titta() {
    try {
        tittaEnGang();
    } finally {
        setTimeout(titta, 50);
    }
}
function tittaEnGang() {
    if (!vakt || drag || video.paused || !video.videoWidth) return;
    const start = performance.now();
    const svar = vakt.steg(hamtaBild(4), () => hamtaBild(1), start);
    if (svar) hantera(svar, (svar.tid ?? 0) + performance.now() - start);
}
titta();

function hantera(svar, ms) {
    // Sitter turens pilar inte i tavlan (alla studsade eller missade) och turen är slut,
    // då är det nästa spelare som kastar nu.
    const varTom = svar.typ === "studs" ? vakt.arTomNu
        : svar.typ === "pilar" && vakt.kast.flatMap(k => k.pilar).length === svar.pilar.length;
    if (varTom && rakna(spel).tur.slut) byttTur();
    const { tur, vinnare } = rakna(spel), plats = vantaTomt || vinnare !== null ? 0 : 3 - pilar().length;

    // ms = 0: pilen satt där redan när lampan hittades. Har användaren hunnit trycka på
    // spetsen själv ska samma pil inte räknas två gånger.
    const satt = p => !ms && pilar().some(q => q.rattad && Math.hypot(q.x - p.x, q.y - p.y) < 15);
    const nya = (svar.pilar ?? []).filter(p => !satt(p)).slice(0, plats);
    if (svar.typ === "pilar") {
        pilar().push(...nya);
        const tid = ms ? ` på ${(ms / 1000).toFixed(1).replace(".", ",")} s` : "";
        status = !svar.pilar.length || svar.pilar.every(satt) || vinnare !== null ? "" : nya.length
            ? namn(nya).join(" och ") + tid + (nya.some(osaker) ? ". Osäker, kontrollera." : ".")
            : "Dra ut pilarna för att börja nästa tur.";
    }
    if (svar.typ === "studs" && plats && !tur.slut) {
        pilar().push({ satt: falt(0), studs: true });
        status = "En pil studsade: 0 poäng. Tryck på den om det är fel.";
    }
    if (svar.typ === "foll") {
        // Är turen slut är det troligare att någon började dra ut pilarna.
        if (!tur.slut && pilar().includes(svar.pil)) {
            status = `${namn([svar.pil])[0]} ramlade ut: 0 poäng. Tryck på den om det är fel.`;
            minnsProgrammet(svar.pil);
            Object.assign(svar.pil, { satt: falt(0), rattad: false });
        } else {
            svar = { typ: vakt.arTomNu ? "tomt" : "drarUt" };
        }
    }
    if (svar.typ === "tomt") {
        if (vinnare !== null) oppnaSpelval();
        else if (!vantaTomt && pilar().length) byttTur();
        vantaTomt = false;
    }
    if (svar.typ === "lar" || (svar.typ === "pilar" && (!lampanSaker() || nya.some(otydlig)))) larKannaLjuset();

    status = {
        redo: "Redo. Kasta!",
        lar: "Första pilen: räknar ut var lampan sitter …",
        tomt: "Redo. Kasta!",
        drarUt: "Pilarna dras ut …",
        skymd: "Något är i vägen för tavlan.",
        tappad: "Ser inte tavlan. Kalibrera om ifall mobilen har flyttats.",
        oklart: "Något ändrades. Tryck på spetsen om det var en pil.",
    }[svar.typ] ?? status;

    // Mobilen kan ha rört sig lite. Flytta linjer och punkter lika mycket.
    if (svar.typ !== "rorelse" && svar.typ !== "tappad") {
        flyttaPunkter(vakt.H);
    }
    if (svar.typ !== "rorelse") uppdatera();
}

// Efter fem kast vet vi var lampan är. Då räcker det att räkna om när en pil verkar osäker.
const lampanSaker = () => vakt.ljus?.antal >= 5;

// Låter tråden räkna på de senaste kasten. Kommer fler medan den räknar tas de med nästa gång.
function larKannaLjuset() {
    if (larare) return;
    const minaKast = vakt, antal = vakt.minnen.length, nyckel = ljusnyckel();
    const klar = () => { larare.terminate(); larare = null; };
    larare = new Worker("ljus.js", { type: "module" });
    larare.onmessage = ({ data }) => {
        klar();
        if (vakt !== minaKast) {                            // kalibrerades om under tiden
            if (vakt?.minnen.length) larKannaLjuset();
            return;
        }
        const fore = namn(pilar()).join(" · ");
        data.antal = antal;
        const svar = vakt.sattLjus(data);
        if (svar?.typ !== "oklart") localStorage.setItem(nyckel, JSON.stringify(data));
        if (svar) {
            hantera(svar, 0);
        } else if (namn(pilar()).join(" · ") !== fore) {
            status = `Hittade lampan bättre och rättade ${fore} till ${namn(pilar()).join(" · ")}`;
        }
        if (vakt.minnen.length > antal && !lampanSaker()) larKannaLjuset();
        uppdatera();
    };
    larare.onerror = fel => {
        console.error(fel);
        klar();
        status = "Kunde inte räkna ut var lampan sitter. Tryck där spetsen sitter.";
        uppdatera();
    };
    larare.postMessage(vakt.underlag());
}

function byttTur() {
    nastaTur(spel);
    vald = null;
}

// --- Testbilder ---

// Sparar kamerabilden utan linjer. PNG eftersom JPEG lägger till små fel som
// skulle störa när vi senare jämför bilder före och efter ett kast.
$("spara").addEventListener("click", () => {
    const bild = document.createElement("canvas");
    bild.width = video.videoWidth;
    bild.height = video.videoHeight;
    bild.getContext("2d").drawImage(video, 0, 0);

    // Kalibreringen följer med i filnamnet, så att bild och punkter hör ihop.
    const tid = new Date().toLocaleString("sv-SE").replace(" ", "_").replaceAll(":", "-");
    const kal = bildTillTavla
        ? "_kal_" + punkter.map(p => `${Math.round(p.x)}-${Math.round(p.y)}`).join("_")
        : "";
    const traffar = spel && pilar().length ? "_pilar_" + pilar().map(filnamn).join("-") : "";

    bild.toBlob(blob => {
        if (!blob) return visaMeddelande("Bilden kunde inte sparas. Försök igen.");
        testbilder.push(new File([blob], `dart_${tid}${kal}${traffar}.png`, { type: "image/png" }));
        visaTestbilder();
        visaMeddelande(`Bild ${testbilder.length} sparad i appen. Dela bilderna innan du stänger sidan.`);
    }, "image/png");
});

// En rättad pil heter till exempel 20fel-T20rätt.
const filnamn = ({ program, traff }) => program && program !== traff.namn ? `${program}fel-${traff.namn}rätt` : traff.namn;

// Bilderna samlas här tills de delas. De försvinner om sidan stängs eller laddas om.
let testbilder = [];

function visaTestbilder() {
    $("dela").hidden = testbilder.length === 0;
    $("dela").textContent = `Dela testbilder (${testbilder.length})`;
}

// Öppnar mobilens delningsmeny. Webbläsare som inte kan dela filer laddar ner dem.
$("dela").addEventListener("click", async () => {
    const filer = testbilder;
    if (navigator.canShare?.({ files: filer })) {
        try {
            await navigator.share({ files: filer });
        } catch (fel) {
            // AbortError betyder att användaren stängde menyn. Bilderna finns kvar.
            if (fel.name !== "AbortError") visaMeddelande(`Kunde inte dela bilderna (${fel.name}).`);
            return;
        } finally {
            video.play().catch(console.error);    // menyn kan ha pausat videon
        }
    } else {
        filer.forEach(laddaNer);
    }
    testbilder = testbilder.filter(b => !filer.includes(b));
    visaTestbilder();
});

function laddaNer(fil) {
    const lank = document.createElement("a");
    lank.href = URL.createObjectURL(fil);
    lank.download = fil.name;
    lank.click();
    setTimeout(() => URL.revokeObjectURL(lank.href), 60_000);
}
let meddelandetimer;
function visaMeddelande(text) {
    $("meddelande").textContent = text;
    $("meddelande").hidden = false;
    clearTimeout(meddelandetimer);
    meddelandetimer = setTimeout(() => { $("meddelande").hidden = true; }, 5000);
}

// --- Kameran ---

async function startaKamera(deviceId) {
    $("startknapp").disabled = $("kameraval").disabled = $("zoom").disabled = true;
    try {
        if (!navigator.mediaDevices) throw new DOMException("", "SecurityError");
        await kamera.starta(deviceId);
        $("start").hidden = true;
        $("panel").hidden = false;
        await visaKamerainstallningar();
        lasKalibrering();
        hallSkarmenTand();
    } catch (fel) {
        console.error(fel);
        $("start").hidden = false;
        $("panel").hidden = true;
        visaMeddelande({
            NotAllowedError: "Kameran är blockerad. Tillåt kameran för sidan i webbläsaren.",
            NotFoundError: "Hittar ingen kamera.",
            NotReadableError: "Kameran används av en annan app. Stäng den och försök igen.",
            SecurityError: "Kameran kräver att sidan öppnas med https.",
        }[fel.name] ?? `Kameran kunde inte startas (${fel.name}).`);
    } finally {
        $("startknapp").disabled = $("kameraval").disabled = $("zoom").disabled = false;
    }
}

async function visaKamerainstallningar() {
    const kameror = await kamera.lista();
    $("kameraval").replaceChildren(...kameror.map(k => new Option(k.namn, k.id)));
    $("kameraval").value = kamera.id;

    const granser = kamera.zoomgranser;
    $("zoomrad").hidden = !granser;
    if (granser) {
        $("zoom").min = granser.min;
        $("zoom").max = Math.min(granser.max, 5);
        $("zoom").step = granser.step || 0.1;
        $("zoom").value = kamera.zoom;
        visaZoom();
    }
}

function visaZoom() {
    $("zoomtext").textContent = Number($("zoom").value).toFixed(1) + "×";
}

$("startknapp").addEventListener("click", () => startaKamera());
$("kameraval").addEventListener("change", h => startaKamera(h.target.value));
$("zoom").addEventListener("input", visaZoom);
$("zoom").addEventListener("change", async () => {
    try {
        await kamera.sattZoom(Number($("zoom").value));
        lasKalibrering();
    } catch (fel) {
        console.error(fel);
        $("zoom").value = kamera.zoom;
        visaZoom();
        visaMeddelande("Kameran kunde inte ändra zoomen.");
    }
});

// Videon byter storlek när mobilen vrids. Då behövs en annan kalibrering.
video.addEventListener("resize", () => {
    if (kamera.spar && !$("panel").hidden) lasKalibrering();
});

// Rita om när ytan ändras, så att linjer och text behåller sin storlek.
new ResizeObserver(() => uppdatera()).observe(overlagg);

// Utan detta släcks skärmen, och då stannar kameran.
async function hallSkarmenTand() {
    try {
        await navigator.wakeLock?.request("screen");
    } catch (fel) {
        console.warn("Skärmen kan slockna:", fel);
    }
}

// När man kommer tillbaka till sidan kan mobilen ha stängt av kameran.
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !kamera.spar) return;
    if (kamera.spar.readyState === "ended") {
        startaKamera(kamera.id);
    } else {
        video.play().catch(console.error);
        hallSkarmenTand();
    }
});
