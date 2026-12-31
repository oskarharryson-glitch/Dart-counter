// Visar hur det går: en ruta per spelare och texterna om vad som händer.

import { avstand } from "./bull.js";
import { arX01, cricketfalt, klockmal, utgang } from "./spel.js";

const TECKEN = ["·", "/", "X", "●"];        // cricket: 0, 1, 2 och 3 träffar
const decimal = tal => tal.toFixed(1).replace(".", ",");
const lista = namn => namn.length > 1 ? `${namn.slice(0, -1).join(", ")} och ${namn.at(-1)}` : namn[0];

// --- Rutorna ---

export function visaStallning(element, spel, r) {
    const nu = r.vinnare ?? r.aktiv, fel = r.vinnare === null && (r.tur.bust || r.tur.forlorat);
    element.className = spel.typ;
    element.replaceChildren(...r.spelare.map((s, i) => {
        const ruta = del("div", "spelare" + (i === nu ? " aktiv" : "") + (i === nu && fel ? " fel" : ""));
        ruta.append(del("div", "namn", s.namn), ...({
            cricket: rutaCricket, klockan: rutaKlockan, killer: rutaKiller,
        }[spel.typ] ?? rutaPoang)(s, spel, r, i === nu));
        return ruta;
    }));
    rullaFram(element, nu);
}

const leg = (s, spel) => spel.leg > 1 ? [`Leg ${s.leg}`] : [];
const extra = (...text) => del("div", "extra", text.flat().join(" · "));

function rutaPoang(s, spel, { tur }, aktiv) {
    if (aktiv && tur.bust) return [del("div", "kvar", "BUST"), extra(`Tillbaka till ${s.kvar}`)];
    return [del("div", "kvar", arX01(spel) ? s.kvar : s.poang), extra(leg(s, spel), `Snitt ${decimal(s.snitt)}`)];
}

function rutaCricket(s, spel) {
    const rad = del("div", "falt");
    for (const f of cricketfalt) {
        const falt = del("span", "", f === 25 ? "B" : f);
        falt.prepend(del("b", "", TECKEN[s.falt[f]]));
        rad.append(falt);
    }
    return [del("div", "kvar", s.poang), rad, extra(leg(s, spel))];
}

// Den stora siffran är den som spelaren ska träffa.
function rutaKlockan(s, spel) {
    const matare = Object.assign(document.createElement("progress"), { max: klockmal.length, value: s.steg });
    matare.ariaLabel = `${s.steg} av ${klockmal.length} klara`;
    return [del("div", "kvar", klockmal[s.steg] ?? "Klar"), matare, extra(leg(s, spel), `${s.pilar} pilar`)];
}

// Den som kastar ser vad som ska slås. De andra ser vad de fick senast.
function rutaKiller(s, spel, { tur, vinnare }, aktiv) {
    const liv = del("div", "liv", "♥".repeat(s.liv));
    liv.append(del("span", "borta", "♥".repeat(spel.liv - s.liv)));
    liv.ariaLabel = `${s.liv} av ${spel.liv} liv kvar`;
    liv.role = "img";
    const [stort, litet] = vinnare !== null && aktiv ? ["Vann", ""]
        : s.liv <= 0 ? ["Ute", ""]
        : aktiv ? [`>${tur.grans}`, "Så mycket krävs"]
        : [s.senast ?? "–", "Senaste turen"];
    return [del("div", "kvar", stort), liv, extra(litet)];
}

// Närmast bull. Rutorna är knappar, så att en pil kan rättas.
export function visaBull(element, spel, r, osaker, rattaPil) {
    element.className = "bull";
    element.replaceChildren(...spel.spelare.map((namn, i) => {
        const pil = r.pilar[i], med = r.grupp.includes(i), start = r.ordning?.[0] === i;
        const ruta = del("button", "spelare" + (i === r.aktiv || start ? " aktiv" : ""));
        const matt = pil?.traff.sektor && !pil.satt;            // annars vet vi bara vilket fält det var
        const kvar = del("div", "kvar", !pil ? "–" : matt ? Math.round(avstand(pil)) : pil.traff.namn);
        if (matt) kvar.append(del("small", "", osaker(pil) ? " mm ?" : " mm"));
        ruta.append(del("div", "namn", namn), kvar,
            extra(start ? "Börjar" : i === r.aktiv ? "Kastar nu" : !med ? "Längre bort" : pil ? "Har kastat" : "Väntar"));
        if (pil) ruta.ariaLabel = `${namn}: ${kvar.textContent}. Tryck för att ändra.`;
        ruta.disabled = !pil && i !== r.aktiv;
        ruta.addEventListener("click", () => rattaPil(i));
        return ruta;
    }));
    rullaFram(element, r.aktiv ?? r.ordning[0]);
}

// Med många spelare får inte alla plats. Rulla fram den som kastar.
function rullaFram(element, i) {
    element.scrollLeft = element.children[i].offsetLeft - element.offsetLeft - 40;
}

function del(typ, klass, text = "") {
    return Object.assign(document.createElement(typ), { className: klass, textContent: text });
}

// --- Texterna ---

// Det viktigaste, som visas stort. Tomt när inget särskilt har hänt.
export function handelse(spel, { spelare, aktiv, tur, vinnare }) {
    if (vinnare !== null && spelare.length === 1) return `Klart! Du kastade ${spelare[0].pilar} pilar.`;
    if (vinnare !== null) return `${spelare[vinnare].namn} vann!`;
    const { namn, liv } = spelare[aktiv];
    if (tur.vannLeg) return `${namn} vann leget!`;
    if (tur.forlorat) return `Inte över ${tur.grans}. ${namn} ${liv ? "förlorar ett liv" : "är ute"}!`;
    if (tur.slut && spel.typ === "killer") return `${tur.summa}! Det ska nästa slå.`;
    return tur.bust ? "Bust! Turen räknas inte." : "";
}

// Vad ska den som kastar göra nu?
export function tips(spel, { spelare, aktiv, tur }, antalPilar) {
    if (tur.slut) return "";
    if (arX01(spel)) {
        const vag = utgang(spelare[aktiv].kvar, 3 - antalPilar, spel.ut);
        return vag ? `Gå ut: ${vag.join(" ")}` : "";
    }
    if (spel.typ === "klockan") return `Sikta på ${klockmal[spelare[aktiv].steg]}.`;
    if (spel.typ === "killer") {
        const saknas = tur.grans + 1 - tur.summa;
        return saknas > 0 ? `${saknas} poäng till räcker.` : "Du klarar dig! Kasta så högt du kan.";
    }
    return "";
}

export function bulltext(spel, { aktiv, grupp, omkast, ordning }) {
    const namn = i => spel.spelare[i];
    if (ordning) return `${namn(ordning[0])} börjar! Dra ut pilarna.`;
    const nasta = `${namn(aktiv)}: kasta en pil mot bull.`;
    return omkast && aktiv === grupp[0] ? `Lika nära! ${lista(grupp.map(namn))} kastar om. ${nasta}` : nasta;
}

// En rad per spelare när spelet är slut, med vinnaren först.
export function slutresultat(spel, { spelare, vinnare }) {
    return [...spelare.keys()].sort((a, b) => (b === vinnare) - (a === vinnare)).map(i => {
        const s = spelare[i];
        const text = {
            klockan: `${s.steg} av ${klockmal.length} · ${s.pilar} pilar`,
            killer: `${s.liv ? `${s.liv} liv kvar` : "Ute"} · snitt ${decimal(s.snitt)}`,
            cricket: `${s.poang} poäng · ${s.pilar} pilar`,
        }[spel.typ] ?? `Snitt ${decimal(s.snitt)} · ${s.pilar} pilar`;
        return { namn: s.namn, text: (spel.leg > 1 ? `${s.leg} leg · ` : "") + text };
    });
}
