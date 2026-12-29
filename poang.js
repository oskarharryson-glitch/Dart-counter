// Tavlans mått och poängräkning.
//
// Koordinater i mm med bullseye i mitten: x åt höger, y uppåt (mot 20:an).

// Sektorerna medurs, med start rakt upp.
export const sektorer = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];

// Ringarnas radier i mm.
export const radier = {
    bull: 6.35,
    yttreBull: 15.9,
    trippelInre: 99,
    trippelYttre: 107,
    dubbelInre: 162,
    dubbelYttre: 170,
};

// Ringarnas innerkanter skiljer någon mm mellan olika tavlor. Appen mäter dem (matRingar i
// kalibrering.js) och lägger in de rätta måtten här.
export const sattRingar = matt => Object.assign(radier, matt);

// Vad ger en pil i (x, y)? Ger t.ex. { namn: "T20", sektor: 20, multipel: 3, poang: 60 }.
export function traff(x, y) {
    const r = Math.hypot(x, y);

    if (r <= radier.bull) {
        return { namn: "Bull", sektor: 25, multipel: 2, poang: 50 };
    } else if (r <= radier.yttreBull) {
        return { namn: "25", sektor: 25, multipel: 1, poang: 25 };
    } else if (r > radier.dubbelYttre) {
        return { namn: "Miss", sektor: 0, multipel: 0, poang: 0 };
    }

    // atan2(x, y) i stället för (y, x) ger vinkeln medurs från rakt upp.
    const vinkel = Math.atan2(x, y) * 180 / Math.PI;

    // Varje sektor är 18° bred. 20:an går från -9° till +9°, så vi lägger till 9
    // för att den ska börja på 0. (+ 360) % 360 tar bort negativa vinklar.
    const index = Math.floor(((vinkel + 9 + 360) % 360) / 18);
    const sektor = sektorer[index];

    let multipel = 1;
    let bokstav = "";
    if (r >= radier.trippelInre && r <= radier.trippelYttre) {
        multipel = 3;
        bokstav = "T";
    } else if (r >= radier.dubbelInre) {
        multipel = 2;
        bokstav = "D";
    }

    return { namn: bokstav + sektor, sektor, multipel, poang: sektor * multipel };
}

// Sitter spetsen så nära en tråd att ett litet mätfel ger en annan poäng?
// Provar åtta punkter runt om, marginal mm bort.
export function naraTrad(x, y, marginal = 1.5) {
    const { namn } = traff(x, y);
    return [0, 1, 2, 3, 4, 5, 6, 7].some(i => {
        const v = i * Math.PI / 4;
        return traff(x + marginal * Math.cos(v), y + marginal * Math.sin(v)).namn !== namn;
    });
}

// Bara poängen som ett tal.
export function poang(x, y) {
    return traff(x, y).poang;
}

// Samma svar som traff(), men från ett fält: falt(20, 3) är T20, falt(25, 2) är Bull, falt(0) är Miss.
export function falt(sektor, multipel = 1) {
    if (!sektor) return { namn: "Miss", sektor: 0, multipel: 0, poang: 0 };
    const namn = sektor === 25 ? ["", "25", "Bull"][multipel] : ["", "", "D", "T"][multipel] + sektor;
    return { namn, sektor, multipel, poang: sektor * multipel };
}
