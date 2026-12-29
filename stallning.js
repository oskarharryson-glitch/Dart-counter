// Ritar ställningen: en ruta per spelare, med stora siffror för den som kastar.

import { arX01, cricketfalt } from "./spel.js";

const TECKEN = ["·", "/", "X", "●"];        // cricket: 0, 1, 2 och 3 träffar

export function visaStallning(element, spel, { spelare, aktiv }) {
    element.classList.toggle("cricket", spel.typ === "cricket");
    element.replaceChildren(...spelare.map((s, i) => {
        const ruta = del("div", "spelare" + (i === aktiv ? " aktiv" : ""));
        ruta.append(del("div", "namn", s.namn), del("div", "kvar", arX01(spel) ? s.kvar : s.poang));
        if (spel.typ === "cricket") {
            const rad = del("div", "falt");
            for (const f of cricketfalt) {
                const falt = del("span", "", f === 25 ? "B" : f);
                falt.prepend(del("b", "", TECKEN[s.falt[f]]));
                rad.append(falt);
            }
            ruta.append(rad);
        }
        const extra = [spel.leg > 1 ? `Leg ${s.leg}` : "", spel.typ === "cricket" ? "" : `Snitt ${s.snitt.toFixed(1).replace(".", ",")}`];
        ruta.append(del("div", "extra", extra.filter(Boolean).join(" · ")));
        return ruta;
    }));
    // Med många spelare får inte alla plats. Rulla fram den som kastar.
    const nu = element.children[aktiv];
    element.scrollLeft = nu.offsetLeft - element.offsetLeft - 40;
}

function del(typ, klass, text = "") {
    return Object.assign(document.createElement(typ), { className: klass, textContent: text });
}
