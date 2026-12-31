// Firar en vinst: namnet stort över skärmen och konfetti från de nedre hörnen.
//
// Konfettin är vanliga rutor som flyttas med element.animate(). Då sköter mobilens grafikkrets
// rörelsen, och den hackar inte fast appen letar efter pilar samtidigt.

const FARGER = ["#e5484d", "#30a46c", "#ffd60a", "#58d8ff", "#ff4fd8", "#f3efe2"];
const lugnt = matchMedia("(prefers-reduced-motion: reduce)");      // användaren vill slippa rörelser
const ruta = document.getElementById("firande");
let klar = null;            // körs när firandet är slut
let timer;

// Visar firandet i ms millisekunder, eller tills man trycker på skärmen. Kör sedan efterat().
export function fira({ namn, text, antal, ms }, efterat) {
    avbryt();
    klar = efterat;
    ruta.hidden = false;
    const [stort, litet] = ruta.querySelectorAll("p");
    stort.textContent = namn;
    litet.textContent = text;
    // Långa namn får mindre bokstäver, så att de ryms på en rad.
    stort.style.fontSize = `min(24vw, ${140 / Math.max(1, namn.length)}vw, 30vh)`;
    timer = setTimeout(sluta, ms);
    if (lugnt.matches) return;
    stort.animate([
        { transform: "scale(0.3)", opacity: 0 }, { transform: "scale(1.15)", opacity: 1, offset: 0.6 }, { transform: "scale(1)" },
    ], { duration: 500, easing: "ease-out" });
    litet.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: 700 });
    for (let i = 0; i < antal; i++) kasta(i % 2);
}

// Tar bort firandet utan att gå vidare, till exempel när pilen som vann rättas.
export function avbryt() {
    clearTimeout(timer);
    klar = null;
    ruta.hidden = true;
    for (const bit of ruta.querySelectorAll("i")) bit.remove();
}

function sluta() {
    const efterat = klar;
    avbryt();
    efterat?.();
}
ruta.addEventListener("click", sluta);

// En bit konfetti som skjuts upp från vänster (0) eller höger (1) hörn och sedan faller.
function kasta(sida) {
    const slump = (a, b) => a + Math.random() * (b - a), bit = document.createElement("i");
    const b = innerWidth, h = innerHeight, riktning = sida ? -1 : 1;
    Object.assign(bit.style, {
        left: sida ? "100%" : "0", width: `${slump(6, 11)}px`, height: `${slump(9, 17)}px`,
        background: FARGER[Math.random() * FARGER.length | 0],
    });
    ruta.append(bit);
    // Höjden följer en kastbana: upp till toppen efter en tredjedel av tiden, sedan ner igen.
    const langd = slump(0.05, 1) * b, hojd = slump(0.45, 1) * h, snurr = slump(-1080, 1080), kantning = slump(360, 1440);
    const steg = [...Array(16)].map((_, i) => {
        const t = i / 15, u = t * 1.9 - 0.65, y = -hojd * (1 - (u / 0.65) ** 2);
        return { transform: `translate(${riktning * langd * Math.sqrt(t)}px, ${Math.min(y, 40)}px) rotate(${snurr * t}deg) rotateX(${kantning * t}deg)` };
    });
    bit.animate(steg, { duration: slump(2200, 3800), delay: slump(0, 500), fill: "both" }).finished
        .then(() => bit.remove(), () => { });           // avbröts
}
