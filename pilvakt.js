// Vaktar tavlan: märker när något rör sig, väntar tills bilden är stilla och avgör
// sedan om det kom en ny pil eller om pilarna drogs ut.

import { beraknaHomografi, transformera } from "./homografi.js";
import { andradYta, foljTavlan, hittaPilar, jamfor, kameralage, rataUpp } from "./detektering.js";

const STILLA = 3;           // så många lika bilder i rad innan vi analyserar
const LITEN_YTA = 1000;     // mindre ändring än så är brus (en pil ger flera tusen pixlar)
const TOM_YTA = 2500;       // så lite får skilja från den tomma tavlan när pilarna är borta
const ANTAL_MINNEN = 5;     // så många kast används för att hitta lampan
const SAMST = 0.4;          // sämre än så litar vi inte på det uträknade ljuset
const STOR_YTA = 60000;     // större än så är en hand, en person eller tänt ljus

export class Pilvakt {
    // bild är kamerabilden när kalibreringen godkändes. Tavlan ska vara tom.
    // ljus = { lampa, fokus } från förra gången, eller null (se larLjus i detektering.js).
    constructor(H, bild, ljus = null) {
        this.H = H;                     // följer med när mobilen rör sig lite
        this.bildbredd = bild.width;
        this.bildhojd = bild.height;
        this.ljus = ljus;
        this.minnen = [];               // de senaste kasten, att lära sig ljuset av
        this.bas = rataUpp(bild, H);    // används för att följa tavlans rörelser
        this.forra = null;              // förra lilla bilden
        this.rorelseTid = 0;
        this.borjaOm();
    }

    // Nästa stilla bild räknas som tom tavla.
    borjaOm() {
        this.tom = null;                // tavlan utan pilar
        this.kast = [];                 // rundans kast: { karta, antal, pilar }
        this.kartaPilar = null;         // det som pilarna på tavlan har ändrat
        this.senast = null;             // tavlan som den såg ut vid förra analysen
        this.ytaPilar = 0;              // så mycket skiljer sig från den tomma tavlan
        this.stilla = 0;
        this.behover = true;            // finns det något nytt att analysera?
        this.oklart = 0;
    }

    // Kallas flera gånger i sekunden. liten är en förminskad kamerabild och hamtaBild()
    // ger den stora. Ger { typ, ... } när något har hänt, annars null.
    steg(liten, hamtaBild, tid) {
        if (this.rorSig(liten)) {
            this.stilla = 0;
            this.rorelseTid = tid;
            this.behover = true;
            return { typ: "rorelse" };
        }
        this.stilla++;
        // Titta ändå efter var femtonde bild, ifall en rörelse missades.
        if (this.stilla < STILLA || (!this.behover && this.stilla % 15)) return null;

        const svar = this.analysera(hamtaBild());
        return svar && { ...svar, tid: tid - this.rorelseTid };
    }

    // Jämför med förra bilden, men bara de pixlar där tavlan är.
    rorSig(liten) {
        const { width: b, height: h, data } = liten;
        if (this.forra?.length !== data.length) {
            this.tavelpixlar = this.hittaTavelpixlar(b, h);
            this.forra = data.slice();
            return true;
        }
        let antal = 0;
        for (const i of this.tavelpixlar) {
            if (Math.abs(data[i] - this.forra[i]) > 20) antal++;
        }
        this.forra.set(data);
        return antal > this.tavelpixlar.length * 0.0015;
    }

    hittaTavelpixlar(b, h) {
        const skala = this.bildbredd / b;
        const horn = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => ({ x: x * 150, y: y * 150 }));
        const tillMm = beraknaHomografi(horn.map(p => transformera(this.H, p)), horn);
        const pixlar = [];
        for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
            const mm = transformera(tillMm, { x: x * skala, y: y * skala });
            if (Math.hypot(mm.x, mm.y) < 225) pixlar.push((y * b + x) * 4 + 1);    // grönt
        }
        return pixlar;
    }

    analysera(bild) {
        const folj = foljTavlan(this.bas, bild, this.H);
        if (!folj) return { typ: "tappad" };
        const nu = rataUpp(bild, folj.H);
        this.behover = false;

        if (!this.tom) {
            this.H = folj.H;
            this.tom = this.senast = nu;
            return { typ: "redo" };
        }

        const karta = jamfor(this.senast, nu, this.kartaPilar);
        const yta = andradYta(karta);
        if (yta > STOR_YTA) {
            this.behover = true;
            return { typ: "skymd" };
        }
        this.H = folj.H;
        if (yta < LITEN_YTA) {
            this.senast = nu;                           // ljuset kan ändras långsamt
            this.oklart = 0;
            return null;
        }

        // Är tavlan mer lik den tomma än förut? Då har någon dragit ut en pil.
        const kartaPilar = jamfor(this.tom, nu);
        const ytaPilar = andradYta(kartaPilar);
        const forut = this.ytaPilar;
        if (forut > 0 && ytaPilar < Math.min(TOM_YTA, forut * 0.5)) {
            this.borjaOm();
            this.behover = false;
            this.tom = this.senast = nu;                // nya hål i tavlan räknas in
            return { typ: "tomt" };
        }
        if (ytaPilar < forut * 0.85) {
            this.senast = nu;
            this.ytaPilar = ytaPilar;
            this.kartaPilar = kartaPilar;
            return { typ: "drarUt" };
        }

        const kast = { karta, antal: 1, pilar: this.ljus ? this.hitta(karta, 3) : [] };
        if (this.ljus && !kast.pilar.length && ++this.oklart < 4) {
            this.behover = true;                        // kanske en hand: titta igen
            return null;
        }
        this.senast = nu;
        this.ytaPilar = ytaPilar;
        this.kartaPilar = kartaPilar;
        this.oklart = 0;
        if (this.ljus && !kast.pilar.length) return { typ: "oklart" };

        kast.antal = kast.pilar.length || 1;
        this.kast.push(kast);
        this.minnen = [...this.minnen, kast].slice(-ANTAL_MINNEN);
        return this.ljus ? { typ: "pilar", pilar: kast.pilar } : { typ: "lar" };
    }

    hitta(karta, max) {
        const kamera = kameralage(this.H, this.bildbredd, this.bildhojd, this.ljus.fokus);
        return hittaPilar(karta, kamera, this.ljus.lampa, max);
    }

    // Det som larLjus behöver för att räkna ut var lampan sitter.
    underlag() {
        return {
            minnen: this.minnen.map(({ karta, antal }) => ({ karta, antal })),
            H: this.H, bredd: this.bildbredd, hojd: this.bildhojd, start: this.ljus,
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
