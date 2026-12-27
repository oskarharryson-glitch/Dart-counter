// Kopplar ihop kamera, kalibrering och poäng med det som syns på skärmen.
//
// Alla punkter sparas i videons pixlar, inte skärmens. Då stämmer de även
// när skärmen vrids eller panelen ändrar storlek.

import { traff } from "./poang.js";
import { arGiltigFyrhorning, beraknaHomografi, transformera } from "./homografi.js";
import { kalibreringspunkter, ritaTavla } from "./tavla.js";
import { Kamera } from "./kamera.js";

const $ = id => document.getElementById(id);
const video = $("video");
const overlagg = $("overlagg");
const lupp = $("lupp");
const kamera = new Kamera(video);

// --- Appens tillstånd ---

let lage = "kalibrera";      // "kalibrera" eller "poang"
let punkter = [];            // kalibreringspunkterna i bilden, högst fyra
let tryck = null;            // senaste trycket i poängläget
let inlast = false;          // kommer kalibreringen från en tidigare gång?
let bildTillTavla = null;    // homografi: pixlar -> mm
let tavlaTillBild = null;    // homografi: mm -> pixlar
let drag = null;             // den punkt som fingret håller i just nu

function raknaOmHomografi() {
    const giltig = punkter.length === 4 && arGiltigFyrhorning(punkter);
    bildTillTavla = giltig ? beraknaHomografi(punkter, kalibreringspunkter) : null;
    tavlaTillBild = giltig ? beraknaHomografi(kalibreringspunkter, punkter) : null;
}

function sparaKalibrering() {
    if (bildTillTavla) localStorage.setItem(kamera.nyckel, JSON.stringify(punkter));
}

// Körs när kamera, zoom eller upplösning har ändrats: den gamla kalibreringen
// gäller inte längre, men det kan finnas en sparad för det nya läget.
function lasKalibrering() {
    punkter = JSON.parse(localStorage.getItem(kamera.nyckel)) ?? [];
    inlast = punkter.length === 4;
    lage = "kalibrera";
    tryck = null;
    drag = null;
    lupp.hidden = true;
    raknaOmHomografi();
    uppdatera();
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
    $("omkalibrera").hidden = kalibrerar;
    $("resultat").hidden = kalibrerar;
    $("klar").disabled = !bildTillTavla;
    $("borjaom").disabled = punkter.length === 0;
    $("instruktion").textContent = instruktion();

    if (tryck) {
        const mm = transformera(bildTillTavla, tryck);
        const resultat = traff(mm.x, mm.y);
        $("poang").textContent = resultat.poang;
        $("detalj").textContent =
            `${resultat.namn} · ${Math.hypot(mm.x, mm.y).toFixed(0)} mm från mitten`;
    } else {
        $("poang").textContent = "–";
        $("detalj").textContent = "Tryck på tavlan";
    }
}

function instruktion() {
    if (punkter.length < 4) {
        const { namn } = kalibreringspunkter[punkter.length];
        return `Punkt ${punkter.length + 1} av 4: tryck där tråden mellan ${namn} `
            + "möter dubbelringens ytterkant.";
    }
    if (!bildTillTavla) return "Punkterna ligger i fel ordning. Dra dem rätt eller börja om.";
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
    if (tryck) ritaSikte(ctx, tryck, "#ff4fd8", px);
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

    let punkt;
    if (lage === "poang") {
        punkt = tryck = p;
    } else {
        // Nära en befintlig punkt: ta tag i den. Annars: sätt nästa.
        const avstand = q => Math.hypot(q.x - p.x, q.y - p.y);
        const narmast = [...punkter].sort((a, b) => avstand(a) - avstand(b))[0];
        if (narmast && avstand(narmast) * bildlage().skala < 36) {
            punkt = narmast;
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
        lupp.hidden = true;
        if (lage === "kalibrera") sparaKalibrering();
    });
}

function punktFlyttad() {
    if (lage === "kalibrera") {
        inlast = false;
        raknaOmHomografi();
    }
    uppdatera();
    ritaLupp(drag.punkt);
}

// --- Knapparna ---

$("klar").addEventListener("click", () => { lage = "poang"; uppdatera(); });
$("omkalibrera").addEventListener("click", () => { lage = "kalibrera"; tryck = null; uppdatera(); });
$("borjaom").addEventListener("click", () => {
    punkter = [];
    raknaOmHomografi();
    uppdatera();
});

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

    bild.toBlob(blob => {
        if (!blob) return visaMeddelande("Bilden kunde inte sparas. Försök igen.");
        const lank = document.createElement("a");
        lank.href = URL.createObjectURL(blob);
        lank.download = `dart_${tid}${kal}.png`;
        lank.click();
        setTimeout(() => URL.revokeObjectURL(lank.href), 60_000);
        visaMeddelande("Testbilden laddas ner.");
    }, "image/png");
});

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
