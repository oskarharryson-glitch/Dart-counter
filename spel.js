// Spelets regler. Vet ingenting om kameran eller skärmen.
//
// Ett spel är en lista med allt som har kastats:
//   { typ, ut, leg, liv, spelare: ["Anna", "Bo"], turer: [[pil, pil, pil], [pil, ...], ...] }
// Varje pil har en träff, { sektor, multipel, poang, namn }. Ställningen sparas aldrig. Den
// räknas om från början varje gång, och därför blir allt rätt även när en gammal pil rättas.

// Alla spel som går att välja. kort visas i listan, regler när man har valt spelet.
const nedrakning = "Alla börjar på samma poäng och räknar ner. Den som först når exakt noll vinner. "
    + "Kastar du för mycket är du bust, och då räknas inte turen.";
export const speltyper = [
    { typ: "501", namn: "501", kort: "Räkna ner till noll. Det klassiska spelet.", regler: nedrakning },
    { typ: "301", namn: "301", kort: "Som 501, men en kortare match.", regler: nedrakning },
    { typ: "701", namn: "701", kort: "Som 501, men en längre match.", regler: nedrakning },
    { typ: "cricket", namn: "Cricket", kort: "Stäng 15–20 och bull före de andra.",
        regler: "Träffa 15–20 och bull tre gånger var. En dubbel är två träffar och en trippel tre. "
            + "Har du stängt ett fält får du poäng där tills alla andra också har stängt det. "
            + "Den som har stängt allt och har mest poäng vinner." },
    { typ: "klockan", namn: "Around the Clock", kort: "Träffa 1 till 20, sedan 25 och bullseye.",
        regler: "Träffa siffrorna i ordning: 1, 2, 3 och så vidare till 20. Sedan 25 och sist bullseye. "
            + "Enkel, dubbel och trippel räknas lika. Träffar du rätt får du sikta på nästa siffra med "
            + "nästa pil. Den som först träffar bullseye vinner." },
    { typ: "killer", namn: "Killer", kort: "Kasta mer än spelaren före dig, annars förlorar du ett liv.", minst: 2,
        regler: "Den första måste få över 21 på sina tre pilar. Nästa måste få över det den första fick, "
            + "och så fortsätter det. Den som inte klarar det förlorar ett liv, och sedan börjar det om "
            + "från 21. Lika räcker inte. Sist kvar med liv vinner." },
    { typ: "fritt", namn: "Fri träning", kort: "Kasta fritt och se ditt snitt.",
        regler: "Appen räknar poäng och snitt. Ingen vinner, och du kan sluta när du vill." },
];
export const speltyp = typ => speltyper.find(s => s.typ === typ);
export const cricketfalt = [20, 19, 18, 17, 16, 15, 25];

// Around the Clock: målen i ordning. Till 25 duger hela bullen, men sist gäller bara mitten.
export const klockmal = [...Array(20)].map((_, i) => `${i + 1}`).concat("25", "Bull");
export const KILLERSTART = 21;

export const nyttSpel = ({ typ, ut = "dubbel", leg = 1, liv = 3, spelare }) =>
    ({ typ: String(typ), ut, leg, liv, spelare, turer: [[]] });
export const arX01 = spel => Number(spel.typ) > 0;

// Byter till nästa spelare. När någon har vunnit hela matchen händer inget.
export function nastaTur(spel) {
    if (rakna(spel).vinnare === null) spel.turer.push([]);
}

// Går tillbaka till turen innan, så att den kan rättas.
export function backa(spel) {
    if (spel.turer.length > 1) spel.turer.pop();
}

// Räknar ut ställningen. Ger bland annat:
//   spelare  en per spelare: { namn, kvar, poang, leg, falt, steg, liv, senast, pilar, snitt }
//   aktiv    numret på den som kastar
//   tur      { summa, bust, vannLeg, slut }: turen som pågår. I Killer även { grans, forlorat }
//   vinnare  numret på den som har vunnit matchen, annars null
export function rakna(spel) {
    const spelare = spel.spelare.map(namn => ({ namn, leg: 0, pilar: 0, totalt: 0 }));
    const borjaLeg = () => spelare.forEach(s => Object.assign(s, {
        kvar: Number(spel.typ) || 0, poang: 0, falt: Object.fromEntries(cricketfalt.map(f => [f, 0])),
        steg: 0, liv: spel.liv ?? 3, senast: null,
    }));
    borjaLeg();
    const raknaTur = arX01(spel) ? turX01
        : { cricket: turCricket, klockan: turKlockan, killer: turKiller }[spel.typ] ?? turFri;

    let starter = 0, vinnare = null, aktiv = 0, tur = null, grans = KILLERSTART;
    for (const [nr, pilar] of spel.turer.entries()) {
        if (tur?.vannLeg) {                 // nytt leg: nästa spelare får börja
            borjaLeg();
            aktiv = starter = (starter + 1) % spelare.length;
        } else if (nr > 0) {                // den som har slut på liv hoppas över
            do aktiv = (aktiv + 1) % spelare.length; while (spelare[aktiv].liv <= 0);
        }
        const s = spelare[aktiv], avslutad = nr < spel.turer.length - 1;
        tur = raknaTur(s, pilar, spel, spelare, { grans, avslutad });
        s.pilar += tur.antal;
        s.totalt += tur.summa;
        if (tur.vannLeg && ++s.leg >= spel.leg) vinnare = aktiv;
        tur.slut ??= tur.bust || tur.vannLeg || pilar.length >= 3;

        if (spel.typ === "killer") {
            if (tur.slut) grans = tur.forlorat ? KILLERSTART : tur.summa;
            const kvar = spelare.filter(a => a.liv > 0);
            if (kvar.length === 1) vinnare = spelare.indexOf(kvar[0]);
        }
        if (vinnare !== null) break;        // turer efter vinsten räknas inte
    }
    for (const s of spelare) s.snitt = s.pilar ? s.totalt / s.pilar * 3 : 0;    // per tre pilar
    return { spelare, aktiv, tur, vinnare };
}

// 501, 301 och 701: räkna ner till exakt noll.
function turX01(s, pilar, { ut }) {
    const fore = s.kvar;
    for (const [i, { traff }] of pilar.entries()) {
        s.kvar -= traff.poang;
        const klar = s.kvar === 0 && (ut === "enkel" || traff.multipel === 2);
        if (klar) return { summa: fore, antal: i + 1, bust: false, vannLeg: true };
        // För många poäng, eller en rest som inte går att avsluta: hela turen räknas bort.
        if (s.kvar <= 0 || (ut === "dubbel" && s.kvar === 1)) {
            s.kvar = fore;
            return { summa: 0, antal: i + 1, bust: true, vannLeg: false };
        }
    }
    return { summa: fore - s.kvar, antal: pilar.length, bust: false, vannLeg: false };
}

// Cricket: stäng 15-20 och bull med tre träffar var. Den som har stängt ett fält får poäng där
// tills alla andra också har stängt det.
function turCricket(s, pilar, spel, alla) {
    const andra = alla.filter(a => a !== s), fore = s.poang;
    for (const [i, { traff }] of pilar.entries()) {
        const { sektor, multipel } = traff;
        if (sektor in s.falt) {
            const over = Math.max(0, s.falt[sektor] + multipel - 3);
            s.falt[sektor] = Math.min(3, s.falt[sektor] + multipel);
            if (andra.some(a => a.falt[sektor] < 3)) s.poang += over * sektor;
        }
        if (cricketfalt.every(f => s.falt[f] === 3) && andra.every(a => s.poang >= a.poang)) {
            return { summa: s.poang - fore, antal: i + 1, bust: false, vannLeg: true };
        }
    }
    return { summa: s.poang - fore, antal: pilar.length, bust: false, vannLeg: false };
}

// Around the Clock: träffa målen i ordning. En pil tar en högst ett steg framåt.
function turKlockan(s, pilar) {
    const fore = s.steg;
    for (const [i, { traff }] of pilar.entries()) {
        const mal = klockmal[s.steg];
        if (mal === "Bull" ? traff.namn === "Bull" : traff.sektor === Number(mal)) s.steg++;
        if (s.steg === klockmal.length) return { summa: s.steg - fore, antal: i + 1, bust: false, vannLeg: true };
    }
    return { summa: s.steg - fore, antal: pilar.length, bust: false, vannLeg: false };
}

// Killer: få mer än grans. avslutad betyder att nästa spelare redan har tagit över.
function turKiller(s, pilar, spel, alla, { grans, avslutad }) {
    const summa = pilar.reduce((a, { traff }) => a + traff.poang, 0);
    // När inte ens tre T20 räcker är det kört direkt.
    const omojligt = pilar.length > 0 && summa + 60 * (3 - pilar.length) <= grans;
    const slut = avslutad || pilar.length >= 3 || omojligt, forlorat = slut && summa <= grans;
    if (forlorat) s.liv--;
    if (slut) s.senast = summa;
    return { summa, antal: pilar.length, bust: false, vannLeg: false, slut, grans, forlorat };
}

function turFri(s, pilar) {
    const summa = pilar.reduce((a, { traff }) => a + traff.poang, 0);
    s.poang += summa;
    return { summa, antal: pilar.length, bust: false, vannLeg: false };
}

// --- Förslag på utgång ---

// Alla fält, och hur svåra de är. Låg kostnad = lätt eller vanligt val.
const enkla = [...Array(20)].map((_, i) => ({ namn: `${i + 1}`, poang: i + 1, pris: 1 - i / 100 }));
const tripplar = [...Array(20)].map((_, i) => ({ namn: `T${i + 1}`, poang: 3 * (i + 1), pris: 2 - i / 50 }));
const dubblar = [...Array(20)].map((_, i) => ({
    // D20 och D16 är bäst att avsluta på: missar man in i enkeln går det att halvera vidare.
    namn: `D${i + 1}`, poang: 2 * (i + 1), pris: { 20: 1.5, 16: 1.5, 18: 1.7, 12: 1.7, 8: 1.7, 10: 1.8 }[i + 1] ?? (i % 2 ? 2 : 2.4),
}));
const yttre = { namn: "25", poang: 25, pris: 2.5 }, bull = { namn: "Bull", poang: 50, pris: 3 };

// Ger t.ex. ["T20", "T20", "Bull"], eller null om det inte går att gå ut på de pilar som är kvar.
export function utgang(kvar, antal, ut) {
    const sista = ut === "dubbel" ? [...dubblar, bull] : [...enkla, ...dubblar, ...tripplar, yttre, bull];
    const forsta = [...enkla, ...tripplar, yttre, bull, ...dubblar.map(d => ({ ...d, pris: d.pris + 2 }))];
    const sok = (rest, pilar, hogst = 60) => {          // störst först: T20 T7 D20, inte T7 T20 D20
        if (pilar === 1) {
            const val = sista.filter(f => f.poang === rest).sort((a, b) => a.pris - b.pris)[0];
            return val ? { vag: [val.namn], pris: val.pris } : null;
        }
        let bast = null;
        for (const f of forsta) {
            const efter = f.poang < rest && f.poang <= hogst && sok(rest - f.poang, pilar - 1, f.poang);
            if (efter && f.pris + efter.pris < (bast?.pris ?? Infinity)) {
                bast = { vag: [f.namn, ...efter.vag], pris: f.pris + efter.pris };
            }
        }
        return bast;
    };
    if (kvar > 60 * antal) return null;
    for (let n = 1; n <= antal; n++) {          // så få pilar som möjligt
        const svar = sok(kvar, n);
        if (svar) return svar.vag;
    }
    return null;
}
