// Kopplar ihop kamera, kalibrering och poäng med det som syns på skärmen.
//
// Alla punkter sparas i videons pixlar, inte skärmens. Då stämmer de även
// när skärmen vrids eller panelen ändrar storlek.

import { naraTrad, sattRingar, traff } from "./poang.js";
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
let pilar = [];              // rundans pilar i mm på tavlan, högst tre
let vald = null;             // pilen som användaren rättar
let forra = [];              // förra rundans pilar
let status = "";
let vakt = null;             // letar efter pilar (se pilvakt.js)
let larare = null;           // tråden som räknar ut var lampan sitter (se ljus.js)
let inlast = false;          // kommer kalibreringen från en tidigare gång?
let inpassad = false;        // har appen själv hittat trådarna?
let bildTillTavla = null;    // homografi: pixlar -> mm
let tavlaTillBild = null;    // homografi: mm -> pixlar
let drag = null;             // den punkt som fingret håller i just nu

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
    pilar = [];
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
    $("omkalibrera").hidden = kalibrerar || vald !== null;
    $("nyrunda").hidden = kalibrerar || vald !== null;
    $("tabort").hidden = kalibrerar || vald === null;
    $("resultat").hidden = kalibrerar;
    $("klar").disabled = !bildTillTavla;
    $("borjaom").disabled = punkter.length === 0;
    $("instruktion").textContent = instruktion();

    $("status").textContent = vald === null ? status : "Tryck där spetsen sitter, eller ta bort pilen.";
    document.querySelectorAll(".pil").forEach((knapp, i) => {
        const pil = pilar[i];
        knapp.textContent = pil ? traff(pil.x, pil.y).namn + (osaker(pil) ? " ?" : "") : "–";
        knapp.disabled = !pil;
        knapp.classList.toggle("vald", pil !== undefined && pil === vald);
    });
    $("summa").textContent = summa(pilar);
    $("forra").textContent = forra.length
        ? `Förra rundan: ${namn(forra).join(" · ")} = ${summa(forra)}` : "";
}

const namn = lista => lista.map(p => traff(p.x, p.y).namn);
// Skymd spets, dålig passning eller precis vid en tråd: användaren bör titta själv.
const otydlig = pil => pil.skymd || pil.sakerhet < 0.6;
const osaker = pil => !pil.rattad && (otydlig(pil) || naraTrad(pil.x, pil.y));
const summa = lista => lista.reduce((s, p) => s + traff(p.x, p.y).poang, 0);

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
    for (const pil of pilar) {
        ritaSikte(ctx, transformera(tavlaTillBild, pil), pil === vald ? "#fff" : "#ff4fd8", px);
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
        const satta = pilar.map(pil => ({ ...transformera(tavlaTillBild, pil), pil }));
        if (vald) {
            punkt = { ...p, pil: vald };
        } else if ((punkt = nara(satta))) {
            vald = punkt.pil;
        } else if (pilar.length < 3) {
            vald = {};
            punkt = { ...p, pil: vald };
            pilar.push(vald);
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
        }
        uppdatera();
    });
}

function punktFlyttad() {
    if (lage === "kalibrera") {
        inlast = inpassad = false;
        raknaOmHomografi();
    } else {
        Object.assign(drag.punkt.pil, transformera(bildTillTavla, drag.punkt), { rattad: true });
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
    uppdatera();
});
$("omkalibrera").addEventListener("click", () => {
    lage = "kalibrera";
    vakt = null;
    pilar = [];
    uppdatera();
});
$("nyrunda").addEventListener("click", () => {
    nyRunda();
    vakt.borjaOm();
    status = "Vänta, läser in den tomma tavlan …";
    uppdatera();
});
$("tabort").addEventListener("click", () => {
    pilar = pilar.filter(p => p !== vald);
    vald = null;
    uppdatera();
});
document.querySelectorAll(".pil").forEach((knapp, i) => knapp.addEventListener("click", () => {
    vald = vald === pilar[i] ? null : pilar[i];
    uppdatera();
}));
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
    // ms = 0: pilen satt där redan när lampan hittades. Har användaren hunnit trycka på
    // spetsen själv ska samma pil inte räknas två gånger.
    const satt = p => !ms && pilar.some(q => q.rattad && Math.hypot(q.x - p.x, q.y - p.y) < 15);
    const nya = (svar.pilar ?? []).filter(p => !satt(p)).slice(0, 3 - pilar.length);
    if (svar.typ === "pilar") {
        pilar.push(...nya);
        const tid = ms ? ` på ${(ms / 1000).toFixed(1).replace(".", ",")} s` : "";
        status = !svar.pilar.length || svar.pilar.every(satt) ? "" : nya.length
            ? namn(nya).join(" och ") + tid + (nya.some(osaker) ? ". Osäker, kontrollera." : "")
            : "Fler än tre pilar? Dra ut dem för att börja nästa runda.";
    }
    if (svar.typ === "tomt") nyRunda();
    if (svar.typ === "lar" || (svar.typ === "pilar" && (!lampanSaker() || nya.some(otydlig)))) larKannaLjuset();

    status = {
        redo: "Redo. Kasta!",
        lar: "Första pilen: räknar ut var lampan sitter …",
        tomt: "Ny runda. Kasta!",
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
        const fore = namn(pilar).join(" · ");
        data.antal = antal;
        const svar = vakt.sattLjus(data);
        if (svar?.typ !== "oklart") localStorage.setItem(nyckel, JSON.stringify(data));
        if (svar) {
            hantera(svar, 0);
        } else if (namn(pilar).join(" · ") !== fore) {
            status = `Hittade lampan bättre och rättade ${fore} till ${namn(pilar).join(" · ")}`;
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

function nyRunda() {
    if (pilar.length) forra = pilar;
    pilar = [];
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
    const traffar = pilar.length ? "_pilar_" + namn(pilar).join("-") : "";

    bild.toBlob(blob => {
        if (!blob) return visaMeddelande("Bilden kunde inte sparas. Försök igen.");
        testbilder.push(new File([blob], `dart_${tid}${kal}${traffar}.png`, { type: "image/png" }));
        visaTestbilder();
        visaMeddelande(`Bild ${testbilder.length} sparad i appen. Dela bilderna innan du stänger sidan.`);
    }, "image/png");
});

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
