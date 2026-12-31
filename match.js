// Kopplar ihop tavlan med spelet: vilka pilar hör till vilken tur?
//
// Tavlan är facit. Efter varje händelse jämförs pilarna som sitter i tavlan (vakt.pilar) med
// turens pilar, och det som saknas läggs till. Därför kan spelet inte komma ur fas.

import { arBull, raknaBull } from "./bull.js";
import { traff } from "./poang.js";
import { nastaTur, rakna } from "./spel.js";

export class Match {
    constructor(spel) {
        this.spel = spel;
        this.vakt = null;
        this.gamla = new Set();         // pilar i tavlan som inte ska räknas: förra turens eller borttagna
        this.paus = false;              // huvudmenyn är öppen: räkna inga nya pilar
    }

    // Pilar som redan sitter i tavlan hör inte till det nya spelet.
    borja(spel) {
        this.spel = spel;
        this.gamla = new Set(this.vakt?.pilar);
    }

    // Turens pilar, högst tre. En pil har sin plats i mm (x, y) och en träff. Har användaren
    // valt träffen på tangentbordet ligger den i pil.satt.
    // När man kastar närmast bull är det turen för den som ska kasta.
    get pilar() {
        if (!this.spel) return [];
        return arBull(this.spel) ? this.spel.turer[raknaBull(this.spel).plats] ?? [] : this.spel.turer.at(-1);
    }

    // Pilarna som ska ritas i bilden.
    get synliga() {
        return arBull(this.spel) ? raknaBull(this.spel).pilar.filter(Boolean) : this.pilar;
    }

    uppdatera() {
        const bull = arBull(this.spel);
        for (const pil of bull ? this.spel.turer.flat() : this.pilar) pil.traff = pil.satt ?? traff(pil.x, pil.y);
        // Blev det lika behövs en ny omgång.
        if (bull) while (this.spel.turer.length <= raknaBull(this.spel).plats) this.spel.turer.push([]);
    }

    // Räknar de pilar som sitter i tavlan när användaren kommer tillbaka från menyn.
    fortsatt() {
        this.paus = false;
        if (!this.vakt || !this.spel) return;
        this.uppdatera();
        this.synka();
    }

    // svar kommer från Pilvakt. Ger de nya pilarna.
    hantera(svar) {
        if (!this.spel) return [];
        this.uppdatera();
        if (svar.typ === "tomt") {
            this.gamla.clear();
            if (arBull(this.spel)) for (const pil of this.spel.turer.flat()) pil.borta = true;
            if (this.pilar.length && rakna(this.spel).vinnare === null) nastaTur(this.spel);
        }
        // Något som appen inte kände igen är borta. Hade användaren matat in det var det en pil.
        if (svar.typ === "tillbaka" && this.pilar.some(p => p.rattad && p.traff.poang)) nastaTur(this.spel);
        return svar.typ === "pilar" ? this.synka() : [];
    }

    synka() {
        if (this.paus) return [];
        const iTavlan = this.vakt.pilar;
        const nya = iTavlan.filter(p => !this.gamla.has(p) && !this.spel.turer.some(t => t.includes(p)));
        if (!nya.length) return [];
        if (arBull(this.spel)) return this.synkaBull(nya);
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
                // Fler pilar än tre: då är någon av dem fel. Appens egna missar är mest osäkra.
                this.uppdatera();
                const miss = this.felaktigMiss(iTavlan);
                if (miss < 0 || !traff(pil.x, pil.y).poang) continue;
                this.gamla.add(this.pilar[miss]);
                this.pilar.splice(miss, 1);
            }
            this.pilar.push(pil);
            inlagda.push(pil);
        }
        this.uppdatera();
        return inlagda;
    }

    // Vilken av turens missar ska bort? Helst en som inte längre syns i tavlan. En miss som
    // användaren har matat in rörs aldrig. Ger platsen i turen, eller -1.
    felaktigMiss(iTavlan) {
        const missar = [...this.pilar.keys()].filter(i => !this.pilar[i].rattad && !this.pilar[i].traff.poang);
        return missar.find(i => !iTavlan.includes(this.pilar[i])) ?? missar[0] ?? -1;
    }

    // Närmast bull: varje ny pil hör till nästa spelare i kön.
    synkaBull(nya) {
        const inlagda = [];
        for (const pil of nya) {
            // Alla siktar på samma ställe, så bara en pil som nyss har siktats in kan vara samma.
            const satta = this.spel.turer.flat(), q = satta.at(-1);
            if (q?.rattad && !q.borta && !this.vakt.pilar.includes(q) && Math.hypot(q.x - pil.x, q.y - pil.y) < 6) {
                this.gamla.add(pil);
                continue;
            }
            if (raknaBull(this.spel).ordning) break;
            this.pilar.push(pil);
            this.uppdatera();
            inlagda.push(pil);
        }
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
