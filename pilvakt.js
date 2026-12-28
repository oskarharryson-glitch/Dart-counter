// Vaktar tavlan: märker när något rör sig, väntar tills det är stilla och avgör sedan om
// det kom en ny pil eller om pilarna drogs ut.
//
// Varje bild rätas upp innan den jämförs. Därför gör det inget att tavlan gungar lite efter
// ett kast. Det mesta görs på en liten bild, som går fort. Den stora hämtas bara när något
// har hänt.

import { andradYta, forklarat, hittaPilar, jamfor, kameralage, missUtanfor, rataUpp } from "./detektering.js";
import { finjusteraKalibrering } from "./kalibrering.js";
import { transformera } from "./homografi.js";

const STILLA = 2;           // så många lika bilder i rad innan vi analyserar
const SVAJ = 1.5;           // så många mm får tavlan röra sig mellan två bilder, annars blir den suddig
const LITEN_YTA = 1000;     // mindre ändring än så är brus (en pil ger flera tusen pixlar)
const TOM_YTA = 2500;       // så lite får skilja från den tomma tavlan när pilarna är borta
const STOR_YTA = 60000;     // större än så är en hand, en person eller tänt ljus
const ANTAL_MINNEN = 5;     // så många kast används för att hitta lampan
const FORKLARAT = 0.78;     // så mycket av ändringen måste pilen förklara. En hand ger mindre.
const TYDLIG = 0.6;         // säkerhet som räcker för att godta en ensam pil direkt
const MYCKET_TYDLIG = 0.9;  // krävs av flera pilar på en gång, för det är ovanligt
const FORKLARAT_LITE = 0.55;    // räcker för en ensam, mycket tydlig pil
const FORSOK = 3;           // så många gånger tittar vi på en otydlig pil
const TALAMOD = 20;         // och så många gånger på något som inte liknar en pil
const SAMST = 0.4;          // sämre än så litar vi inte på det uträknade ljuset

// Den lilla raka bilden: 2 mm per ruta.
const n = 230, MM = 2, RUTA = 16;                       // en ruta är 16 pixlar i den stora
const RUTOR = [];
for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    if (Math.hypot(x - n / 2, y - n / 2) * MM < 210) RUTOR.push(y * n + x);
}

export class Pilvakt {
    // bild är kamerabilden när kalibreringen godkändes. Tavlan ska vara tom.
    // ljus = { lampa } från förra gången, eller null (se larLjus i detektering.js).
    constructor(H, bild, ljus = null) {
        const fin = finjusteraKalibrering(bild, H);
        this.foljer = fin !== null;     // syns trådarna så bra att vi kan följa tavlan?
        this.H = fin?.H ?? H;           // följer med när tavlan eller mobilen rör sig lite
        this.bildbredd = bild.width;
        this.bildhojd = bild.height;
        this.ljus = ljus;
        this.minnen = [];               // de senaste kasten, att lära sig ljuset av
        this.forra = null;              // förra lilla raka bilden
        this.rorelseTid = 0;
        this.borta = 0;                 // så många bilder i rad som tavlan inte har synts
        this.borjaOm();
    }

    // Nästa stilla bild räknas som tom tavla.
    borjaOm() {
        this.tom = this.senast = null;  // tavlan utan pilar, och som den såg ut senast
        this.litenTom = this.litenSenast = null;    // samma sak som små bilder
        this.kast = [];                 // rundans kast: { karta, antal, pilar }
        this.kartaPilar = null;         // det som pilarna på tavlan har ändrat
        this.ytaPilar = 0;              // så mycket skiljer sig den lilla bilden från den tomma
        this.stilla = 0;
        this.oklart = 0;
    }

    // Kallas många gånger i sekunden. liten är en förminskad kamerabild och hamtaBild()
    // ger den stora. Ger { typ, ... } när något har hänt, annars null.
    steg(liten, hamtaBild, tid) {
        const H = this.folj(liten);
        if (!H) {
            this.stilla = 0;
            this.rorelseTid = tid;
            return { typ: ++this.borta < 25 ? "rorelse" : "tappad" };
        }
        this.borta = 0;
        const nu = rataLiten(liten, H), forra = this.forra;
        this.forra = { nu, H };
        const ror = !forra || skillnad(forra.nu, nu) > 25;

        // Ser tavlan ut som när den var tom? Då behöver vi inte vänta på att den hänger stilla.
        if (this.ytaPilar && skillnad(this.litenTom, nu) < TOM_YTA / RUTA && this.arTom(hamtaBild(), nu)) {
            return { typ: "tomt" };
        }
        if (ror) {
            this.stilla = 0;
            this.rorelseTid = tid;
            return { typ: "rorelse" };
        }
        // Gungar tavlan fort blir den stora bilden suddig. Vänta lite till.
        if (this.foljer && avstand(forra.H, H, liten.width / this.bildbredd) > SVAJ) return null;
        if (++this.stilla < STILLA) return null;

        // Räkna ut det tunga som nästa kast behöver nu, medan inget händer.
        if (this.tom && this.kast.length && !this.kartaPilar) this.kartaPilar = jamfor(this.tom, this.senast);

        // Är något i vägen? Titta mer sällan, så att mobilen inte blir varm.
        if (this.oklart && this.stilla % 3) return null;
        // Titta ändå på den stora bilden ibland, ifall något litet missades.
        const nytt = !this.litenSenast || skillnad(this.litenSenast, nu) > LITEN_YTA / RUTA / 2;
        if (!nytt && this.stilla % 40) return null;
        if (this.litenSenast && skillnad(this.litenSenast, nu) > STOR_YTA / RUTA) return { typ: "skymd" };
        const svar = this.analysera(hamtaBild(), nu);
        return svar && { ...svar, tid: tid - this.rorelseTid };
    }

    // Var är tavlan i den lilla bilden? Ger homografin (mm -> den lilla bildens pixlar).
    folj(liten) {
        const skala = liten.width / this.bildbredd, H = this.H.map((v, i) => (i < 6 ? v * skala : v));
        return this.foljer ? finjusteraKalibrering(liten, H)?.H : H;
    }

    // Rätar upp den stora bilden, med tavlan där den är just nu.
    rata(bild) {
        if (this.foljer) {
            const fin = finjusteraKalibrering(bild, this.H);
            if (!fin) return null;
            this.H = fin.H;
        }
        return rataUpp(bild, this.H);
    }

    // Alla pilar är borta om bilden är nästan likadan som den tomma tavlan.
    arTom(bild, liten) {
        const nu = this.rata(bild);
        return nu !== null && this.provaTom(nu, liten);
    }

    provaTom(nu, liten) {
        if (andradYta(jamfor(this.tom, nu)) > TOM_YTA) return false;
        this.borjaOm();
        this.tom = this.senast = nu;                    // nya hål i tavlan räknas in
        this.litenTom = this.litenSenast = liten;
        return true;
    }

    analysera(bild, liten) {
        const nu = this.rata(bild);
        if (!nu) return null;
        if (!this.tom) {
            this.tom = this.senast = nu;
            this.litenTom = this.litenSenast = liten;
            return { typ: "redo" };
        }

        const karta = jamfor(this.senast, nu, this.kartaPilar);
        const yta = andradYta(karta);
        if (yta > STOR_YTA) return { typ: "skymd" };
        const forut = this.ytaPilar, ytaPilar = skillnad(this.litenTom, liten);
        const spara = () => {
            this.senast = nu;
            this.litenSenast = liten;
            this.oklart = 0;
        };
        if (yta < LITEN_YTA) {
            spara();                                    // ljuset kan ändras långsamt
            if (!this.kast.length && !this.ytaPilar) { this.tom = nu; this.litenTom = liten; }
            return null;
        }
        // Är tavlan mer lik den tomma än förut? Då har någon dragit ut en pil.
        if (ytaPilar < forut * 0.85) {
            if (this.provaTom(nu, liten)) return { typ: "tomt" };
            spara();
            this.ytaPilar = ytaPilar;
            this.kartaPilar = null;
            return { typ: "drarUt" };
        }

        const kast = { karta, antal: 1, pilar: this.ljus ? this.hitta(karta, 3) : [] };
        if (this.ljus) {
            const svar = this.bedom(kast);
            if (svar === "kanske" && ++this.oklart < FORSOK) return null;
            if (svar === "nej") {
                if (++this.oklart < TALAMOD) return { typ: "skymd" };
                const miss = missUtanfor(karta);        // ligger kvar: det är nog ingen hand
                kast.pilar = miss ? [miss] : [];
            }
        }
        spara();
        this.ytaPilar = Math.max(1, ytaPilar);
        this.kartaPilar = null;
        if (this.ljus && !kast.pilar.length) return { typ: "oklart" };

        kast.antal = kast.pilar.length || 1;
        this.kast.push(kast);
        this.minnen = [...this.minnen, kast].slice(-ANTAL_MINNEN);
        return this.ljus ? { typ: "pilar", pilar: kast.pilar } : { typ: "lar" };
    }

    // Är det en pil, eller kanske en hand?
    bedom({ karta, pilar }) {
        const kamera = kameralage(this.H, this.bildbredd, this.bildhojd);
        const del = pilar.length ? forklarat(karta, pilar, kamera, this.ljus.lampa) : 0;
        const samst = Math.min(...pilar.map(p => p.sakerhet));
        if (pilar.length === 1 && samst > MYCKET_TYDLIG && del > FORKLARAT_LITE) return "ja";
        if (del < FORKLARAT) return "nej";
        return samst > (pilar.length > 1 ? MYCKET_TYDLIG : TYDLIG) ? "ja" : "kanske";
    }

    hitta(karta, max) {
        const kamera = kameralage(this.H, this.bildbredd, this.bildhojd);
        return hittaPilar(karta, kamera, this.ljus.lampa, max);
    }

    // Det som larLjus behöver för att räkna ut var lampan sitter.
    // Kast med en enda pil är lättast att lita på.
    underlag() {
        const enkla = this.minnen.filter(m => m.antal === 1);
        return {
            minnen: (enkla.length ? enkla : this.minnen).map(({ karta, antal }) => ({ karta, antal })),
            H: this.H, bredd: this.bildbredd, hojd: this.bildhojd, start: this.ljus?.lampa ?? null,
        };
    }

    // Lampan är hittad. Räkna om rundans pilar. Pilar som redan har visats flyttas,
    // och de som inte har visats än kommer tillbaka som nya.
    sattLjus(ljus) {
        if (ljus.sakerhet < SAMST) {                    // det var nog inte en pil
            this.kast = this.kast.filter(k => k.pilar.length);
            this.minnen = [];
            return { typ: "oklart" };
        }
        this.ljus = ljus;
        const nya = [];
        for (const kast of this.kast) {
            const pilar = this.hitta(kast.karta, kast.pilar.length || 3);
            if (!kast.pilar.length) {
                nya.push(...pilar);
                kast.pilar = pilar;
                kast.antal = pilar.length || 1;
                continue;
            }
            // Para ihop varje gammal pil med den närmaste nya.
            for (const pil of kast.pilar) {
                pilar.sort((a, b) => Math.hypot(a.x - pil.x, a.y - pil.y) - Math.hypot(b.x - pil.x, b.y - pil.y));
                if (pilar.length && !pil.rattad) Object.assign(pil, pilar[0]);
                pilar.shift();
            }
        }
        return nya.length ? { typ: "pilar", pilar: nya } : null;
    }
}

// En liten, rak och svartvit bild av tavlan (bara det gröna ljuset).
function rataLiten({ width: b, height: h, data }, H) {
    const ut = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const X = (x - n / 2) * MM, Y = (n / 2 - y) * MM, d = H[6] * X + H[7] * Y + 1;
        const u = (H[0] * X + H[1] * Y + H[2]) / d, v = (H[3] * X + H[4] * Y + H[5]) / d;
        if (!(u >= 0 && v >= 0 && u < b - 1 && v < h - 1)) continue;
        const i = ((v | 0) * b + (u | 0)) * 4 + 1, du = u % 1, dv = v % 1;
        ut[y * n + x] = (data[i] * (1 - du) + data[i + 4] * du) * (1 - dv)
            + (data[i + b * 4] * (1 - du) + data[i + b * 4 + 4] * du) * dv;
    }
    return ut;
}

// Hur många rutor skiljer mellan två små bilder? Jämför även med grannarna, så att trådarna
// inte räknas om bilderna ligger lite fel mot varandra.
function skillnad(fore, efter) {
    // Blev hela bilden ljusare eller mörkare? Medianen stör sig inte på en pil eller en hand.
    const kvoter = [];
    for (let k = 0; k < RUTOR.length; k += 11) {
        const i = RUTOR[k];
        if (fore[i] > 50) kvoter.push(efter[i] / fore[i]);
    }
    const ljus = kvoter.sort((a, b) => a - b)[kvoter.length >> 1] || 1;
    let antal = 0;
    for (const i of RUTOR) {
        const v = efter[i] / ljus;
        if (Math.abs(v - fore[i]) < 22) continue;
        let min = 255, max = 0;
        for (let y = -n; y <= n; y += n) for (let x = -1; x <= 1; x++) {
            const g = fore[i + y + x];
            if (g < min) min = g;
            if (g > max) max = g;
        }
        if (v < min - 22 || v > max + 22) antal++;
    }
    return antal;
}

// Så långt har tavlan flyttat sig mellan två små bilder, i mm (en liten pixel är ungefär 1,6 mm).
function avstand(H1, H2, skala) {
    const mm = 1.6 * 0.25 / skala;
    return Math.max(...[[0, 0], [0, 150], [0, -150]].map(([x, y]) => {
        const a = transformera(H1, { x, y }), b = transformera(H2, { x, y });
        return Math.hypot(a.x - b.x, a.y - b.y) * mm;
    }));
}
