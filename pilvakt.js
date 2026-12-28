// Vaktar tavlan: märker när något rör sig, väntar tills bilden är stilla och avgör
// sedan om det kom en ny pil eller om pilarna drogs ut.

import { beraknaHomografi, transformera } from "./homografi.js";
import { andradYta, foljTavlan, hittaPilar, jamfor, kamerafot, rataUpp } from "./detektering.js";

const STILLA = 3;           // så många lika bilder i rad innan vi analyserar
const LITEN_YTA = 250;      // mindre ändring än så är brus (en pil ger flera tusen pixlar)
const STOR_YTA = 60000;     // större än så är en hand, en person eller tänt ljus

export class Pilvakt {
    // bild är kamerabilden när kalibreringen godkändes. Tavlan ska vara tom.
    constructor(H, bild) {
        this.H = H;                     // följer med när mobilen rör sig lite
        this.bildbredd = bild.width;
        this.fot = kamerafot(H, bild.width, bild.height);
        this.bas = rataUpp(bild, H);    // används för att följa tavlans rörelser
        this.forra = null;              // förra lilla bilden
        this.rorelseTid = 0;
        this.borjaOm();
    }

    // Nästa stilla bild räknas som tom tavla.
    borjaOm() {
        this.tom = null;                // tavlan utan pilar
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

        const karta = jamfor(this.senast, nu);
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
        const ytaPilar = andradYta(jamfor(this.tom, nu));
        const forut = this.ytaPilar;
        if (forut > 0 && ytaPilar < Math.max(LITEN_YTA * 2, forut * 0.08)) {
            this.tom = this.senast = nu;                // nya hål i tavlan räknas in
            this.ytaPilar = 0;
            return { typ: "tomt" };
        }
        if (ytaPilar < forut * 0.85) {
            this.senast = nu;
            this.ytaPilar = ytaPilar;
            return { typ: "drarUt" };
        }

        const pilar = hittaPilar(karta, this.fot, 3);
        if (!pilar.length && ++this.oklart < 4) {
            this.behover = true;                        // kanske en hand: titta igen
            return null;
        }
        this.senast = nu;
        this.ytaPilar = ytaPilar;
        this.oklart = 0;
        return pilar.length ? { typ: "pilar", pilar } : { typ: "oklart" };
    }
}
