// Kasta närmast bull: alla kastar en pil var, och den som är närmast mitten börjar.
//
// Ett bullkast ser nästan ut som ett spel: { typ: "bull", spelare, val, turer }. Varje tur är en
// spelares enda pil. val är spelet som ska börja sedan.

import { radier, traff } from "./poang.js";

// Kameran kan mäta någon mm fel. Är skillnaden mindre än så får de kasta om.
const LIKA = 3;

export const nyttBullkast = val => ({ typ: "bull", spelare: val.spelare, val, turer: val.spelare.map(() => []) });
export const arBull = spel => spel?.typ === "bull";

// Avståndet från spetsen till mitten i mm. Har användaren valt poängen på tangentbordet vet vi
// bara vilket fält det var. Då används mitten av fältet.
export function avstand(pil) {
    const { sektor, multipel } = pil.satt ?? traff(pil.x, pil.y);
    if (!sektor) return 999;
    if (!pil.satt) return Math.hypot(pil.x, pil.y);
    if (sektor === 25) return multipel === 2 ? 0 : (radier.bull + radier.yttreBull) / 2;
    return { 1: 60, 2: radier.dubbelInre, 3: radier.trippelInre }[multipel];
}

// Hur går det? Ger:
//   plats     numret i turer där nästa pil ska in, eller -1 när allt är klart
//   aktiv     spelaren som ska kasta, eller null
//   grupp     de som är med i den här omgången. Vid lika kastar bara de som var lika om.
//   omkast    är det en ny omgång för att det blev lika?
//   pilar     varje spelares senaste pil
//   ordning   spelarnas nummer med den närmaste först, eller null
export function raknaBull({ spelare, turer }) {
    const pilar = spelare.map(() => null), forsta = [];
    let grupp = spelare.map((_, i) => i), start = 0;
    while (true) {
        const omkast = start > 0;
        if (omkast) for (const i of grupp) pilar[i] = null;
        grupp.forEach((i, k) => { pilar[i] = turer[start + k]?.[0] ?? null; });
        const saknas = grupp.findIndex(i => !pilar[i]);
        if (saknas >= 0) return { plats: start + saknas, aktiv: grupp[saknas], grupp, omkast, pilar, ordning: null };

        const langd = i => avstand(pilar[i]);
        if (!omkast) forsta.push(...spelare.map((_, i) => langd(i)));
        const bast = Math.min(...grupp.map(langd));
        // Två i mitten är också lika, även om den ena är lite närmare.
        const mitten = bast <= radier.bull;
        const lika = grupp.filter(i => langd(i) - bast < LIKA || (mitten && langd(i) <= radier.bull));
        if (lika.length === 1) {
            const andra = spelare.map((_, i) => i).filter(i => i !== lika[0]).sort((a, b) => forsta[a] - forsta[b]);
            return { plats: -1, aktiv: null, grupp, omkast, pilar, ordning: [...lika, ...andra] };
        }
        start += grupp.length;
        grupp = lika;
    }
}
