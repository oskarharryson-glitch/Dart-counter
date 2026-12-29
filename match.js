// Kopplar ihop tavlan med spelet: vilka pilar hör till vilken tur?
//
// Tavlan är facit. Efter varje händelse jämförs pilarna som sitter i tavlan (vakt.pilar) med
// turens pilar, och det som saknas läggs till. Därför kan spelet inte komma ur fas.

import { traff } from "./poang.js";
import { nastaTur, rakna } from "./spel.js";

export class Match {
    constructor(spel) {
        this.spel = spel;
        this.vakt = null;
        this.gamla = new Set();         // pilar i tavlan som inte ska räknas: förra turens eller borttagna
    }

    // Pilar som redan sitter i tavlan hör inte till det nya spelet.
    borja(spel) {
        this.spel = spel;
        this.gamla = new Set(this.vakt?.pilar);
    }

    // Turens pilar, högst tre. En pil har sin plats i mm (x, y) och en träff. Har användaren
    // valt träffen på tangentbordet ligger den i pil.satt.
    get pilar() { return this.spel.turer.at(-1); }

    uppdatera() {
        for (const pil of this.pilar) pil.traff = pil.satt ?? traff(pil.x, pil.y);
    }

    // svar kommer från Pilvakt. Ger de nya pilarna.
    hantera(svar) {
        this.uppdatera();
        if (svar.typ === "tomt") {
            this.gamla.clear();
            if (this.pilar.length && rakna(this.spel).vinnare === null) nastaTur(this.spel);
        }
        // Något som appen inte kände igen är borta. Hade användaren matat in det var det en pil.
        if (svar.typ === "tillbaka" && this.pilar.some(p => p.rattad && p.traff.poang)) nastaTur(this.spel);
        return svar.typ === "pilar" ? this.synka() : [];
    }

    synka() {
        const iTavlan = this.vakt.pilar;
        const nya = iTavlan.filter(p => !this.gamla.has(p) && !this.pilar.includes(p));
        if (!nya.length) return [];
        // Är turen full men ingen av dess pilar sitter i tavlan kastar nästa spelare nu.
        if (rakna(this.spel).tur.slut && !this.pilar.some(p => iTavlan.includes(p))) nastaTur(this.spel);
        if (rakna(this.spel).vinnare !== null) return [];
        const inlagda = [];
        for (const pil of nya) {
            // Har användaren redan tryckt på samma spets ska den inte räknas två gånger.
            const samma = q => q.rattad && !iTavlan.includes(q) && Math.hypot(q.x - pil.x, q.y - pil.y) < 15;
            if (this.pilar.some(samma)) {
                this.gamla.add(pil);
                continue;
            }
            if (this.pilar.length >= 3) {
                // En säker pil går före en miss som appen själv har gissat.
                const miss = this.pilar.findIndex(p => p.utanfor && !p.rattad);
                if (miss < 0 || pil.utanfor) continue;
                this.gamla.add(this.pilar[miss]);
                this.pilar.splice(miss, 1);
            }
            this.pilar.push(pil);
            inlagda.push(pil);
        }
        this.uppdatera();
        return inlagda;
    }

    // Användaren byter tur själv. Pilar som sitter kvar hör till den gamla turen.
    nasta() {
        this.uppdatera();
        for (const pil of this.vakt?.pilar ?? []) this.gamla.add(pil);
        nastaTur(this.spel);
    }

    // Blir det plats över läggs en pil som sitter i tavlan men inte fick plats förut till.
    taBort(pil) {
        for (const tur of this.spel.turer) if (tur.includes(pil)) tur.splice(tur.indexOf(pil), 1);
        this.gamla.add(pil);
        if (this.vakt) this.synka();
    }
}
