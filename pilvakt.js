// Vaktar tavlan: märker när något rör sig, väntar tills det är stilla och avgör sedan om
// det kom en ny pil eller om pilar drogs ut.
//
// Grundregeln: bara det som SITTER i tavlan räknas. Allt som rör sig, och alla skuggor, är
// ointressant. Vakten jämför med en bakgrund, som består av två bilder:
//   tom     tavlan utan pilar. Den hålls färsk hela tiden, överallt där det inte sitter pilar.
//   senast  samma tavla med pilarna som redan är räknade. Nya pilar är det som skiljer.
// Det finns två bakgrunder: den som gäller nu, och den senaste där tavlan säkert var tom. Står en
// skugga still länge hamnar den i den första. När skuggan går stämmer den andra i stället.
// Varje bild finns i tre storlekar: { rak, liten, runt }.
//
// Varje bild rätas upp innan den jämförs. Därför gör det inget att tavlan gungar lite efter
// ett kast. Det mesta görs på den lilla bilden, som går fort.

import {
    andradYta, foremal, forklarat, forklaradeForemal, hittaPilar, jamfor, kameralage, N, pilensDel, pilUtanfor, rataRunt, rataUpp,
    skiljerRunt,
} from "./detektering.js";
import { finjusteraKalibrering } from "./kalibrering.js";
import { transformera } from "./homografi.js";

const STILLA = 2;           // så många lika bilder i rad innan vi analyserar
const SVAJ = 1.5;           // så många mm får tavlan röra sig mellan två bilder, annars blir den suddig
const LITEN_YTA = 1000;     // mindre ändring än så är brus (en pil ger flera tusen pixlar)
const TOM_YTA = 2500;       // så lite får skilja från den tomma tavlan när pilarna är borta
const STOR_YTA = 60000;     // större än så är en hand, en person eller tänt ljus
const ANTAL_MINNEN = 5;     // så många kast används för att hitta lampan
const FORKLARAT = 0.78;     // så mycket av ändringen måste pilen förklara. En hand ger mindre.
const MINST_KROPP = 0.4;    // och så mycket av föremålen, annars är det bara en skugga
const FORKLARAT_LITE = 0.55;    // räcker för en ensam, mycket tydlig pil
const TYDLIG = 0.6;         // säkerhet som räcker för att godta en ensam pil direkt
const MYCKET_TYDLIG = 0.9;  // krävs av flera pilar på en gång, för det är ovanligt
const MINST_FOREMAL = 350;  // pixlar. En skugga utan något föremål är ingen pil.
const FORSOK = 3;           // så många gånger tittar vi på en otydlig pil
const BYT_LJUS = 6;         // efter så många misslyckade försök: kanske har lampan flyttats?
const STADIG = 5;           // syns samma tydliga pil så många gånger räknas den, trots skuggor intill
const TALAMOD = 20;         // efter så många försök hör det till bakgrunden
const LANGE = 5000;         // ms. Något stort som är helt stilla så länge är ingen hand.
const MISS_TID = 1500;       // ms. Så länge ska en pil utanför poängen ha suttit still.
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
        this.minnen = [];               // de senaste säkra kasten, att lära sig ljuset av
        this.forra = null;              // förra lilla raka bilden
        this.rorelseTid = 0;
        this.borta = 0;                 // så många bilder i rad som tavlan inte har synts
        this.brus = [];                 // så mycket skiljer sig två bilder i rad, den senaste tiden
        this.borjaOm();
    }

    // Nästa stilla bild räknas som tom tavla.
    borjaOm() {
        this.bakgrund = this.ren = null;    // { tom, senast }, ofta samma båda två
        this.kast = [];                 // kasten som sitter i tavlan: { karta, yta, antal, pilar }
        this.kartaPilar = null;         // allt som pilarna i tavlan har ändrat
        this.stilla = 0;
        this.oklart = 0;
        this.stadig = [];               // tydliga pilar bland något oklart: { pil, antal }
        this.tittaNoga = true;
        this.settRing = null;           // väggen runt tavlan, när vi senast tittade noga
        this.gammaltLjus = null;
        this.fore = null;               // så såg allt ut innan vi bad om nytt ljus
    }

    get bakgrunder() { return this.bakgrund === this.ren ? [this.ren] : [this.bakgrund, this.ren]; }

    // Kast som vi inte har hittat pilen i än, för att appen räknar ut var lampan är.
    get vantar() { return this.kast.filter(k => !k.pilar.length); }

    get kamera() { return kameralage(this.H, this.bildbredd, this.bildhojd); }

    // Pilarna som sitter i tavlan just nu.
    get pilar() { return this.kast.flatMap(k => k.pilar); }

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

        // Ser tavlan ut som när den var tom? Då behöver vi inte vänta på att den hänger stilla.
        if (this.kast.some(k => !k.runt) && this.bakgrunder.some(b => skillnad(b.tom.liten, nu) < TOM_YTA / RUTA)) {
            const svar = this.utdragna(this.fotografera(hamtaBild(), nu));
            if (svar) return svar;
        }
        if (!forra || this.rorSig(skillnad(forra.nu, nu))) {
            this.stilla = 0;
            this.rorelseTid = tid;
            this.tittaNoga = true;
            return { typ: "rorelse" };
        }
        // Gungar tavlan fort blir den stora bilden suddig. Vänta lite till.
        if (this.foljer && avstand(forra.H, H, liten.width / this.bildbredd) > SVAJ) return null;
        if (++this.stilla < STILLA) return null;

        // En pil i kanten syns mest framför väggen. Har något ändrats där sedan sist?
        const ring = provaRing(liten, H);
        if (!this.settRing || ringSkiljer(this.settRing, ring) > 10) {
            this.settRing = ring;
            this.tittaNoga = true;
        }

        // Är något i vägen? Titta mer sällan, så att mobilen inte blir varm.
        if (this.oklart && this.stilla % 3) return null;
        // Titta på den stora bilden när något har rört sig, när något är nytt, och annars ibland.
        const nyYta = this.bakgrund ? skillnad(this.bakgrund.senast.liten, nu) : 0;
        if (!this.tittaNoga && !this.oklart && nyYta <= LITEN_YTA / RUTA / 2 && this.stilla % 40) return null;
        const stillaTid = tid - this.rorelseTid, lange = stillaTid > LANGE;
        if (nyYta > STOR_YTA / RUTA && !lange) return { typ: "skymd" };
        this.tittaNoga = false;
        const svar = this.analysera(this.fotografera(hamtaBild(), nu), stillaTid);
        return svar && { ...svar, tid: stillaTid };
    }

    // Rör sig något? Gränsen höjs om kameran brusar, annars skulle det aldrig bli stilla.
    rorSig(yta) {
        this.brus = [...this.brus, yta].slice(-60);
        const mitten = [...this.brus].sort((a, b) => a - b)[this.brus.length >> 1];
        return yta > Math.max(25, Math.min(60, mitten * 2));
    }

    // Var är tavlan i den lilla bilden? Ger homografin (mm -> den lilla bildens pixlar).
    folj(liten) {
        const skala = liten.width / this.bildbredd, H = this.H.map((v, i) => (i < 6 ? v * skala : v));
        return this.foljer ? finjusteraKalibrering(liten, H)?.H : H;
    }

    // Rätar upp den stora bilden, med tavlan där den är just nu.
    fotografera(bild, liten) {
        if (this.foljer) {
            const fin = finjusteraKalibrering(bild, this.H);
            if (!fin) return null;
            this.H = fin.H;
        }
        return { rak: rataUpp(bild, this.H), liten, runt: rataRunt(bild, this.H) };
    }

    analysera(nu, stillaTid) {
        if (!nu) return null;
        if (!this.bakgrund) {
            this.bakgrund = this.ren = { tom: nu, senast: nu };
            return { typ: "redo" };
        }
        const utdragna = this.utdragna(nu);
        if (utdragna) return utdragna;

        // Jämför med den bakgrund som passar bäst.
        const [{ bakgrund, karta, yta }] = this.bakgrunder.map(b => {
            const karta = jamfor(b.senast.rak, nu.rak, this.kartaPilar);
            return { bakgrund: b, karta, yta: andradYta(karta) };
        }).sort((a, b) => a.yta - b.yta);
        const utanfor = pilUtanfor(bakgrund.senast.runt, nu.runt, this.kamera);
        const tillbaka = bakgrund !== this.bakgrund;
        if (yta < LITEN_YTA && !utanfor) {
            this.bakgrund = bakgrund;
            // Ljuset kan ändras långsamt. Men en skugga som kryper fram ska inte hamna i ren.
            if (yta < LITEN_YTA / 4) this.uppdateraBakgrund(nu); else this.nyBakgrund(nu);
            return tillbaka && !this.kast.length ? { typ: "tillbaka" } : null;
        }
        if (yta > STOR_YTA) {
            if (stillaTid < LANGE) return { typ: "skymd" };
            this.nyBakgrund(nu);
            return { typ: "oklart" };
        }

        const kast = { karta, yta, antal: 1, pilar: [] };
        // Kom det en pil i kanten samtidigt? Spara den gamla kanten, så att den hittas sedan.
        const sedd = utanfor ? { ...nu, runt: bakgrund.senast.runt } : nu;
        const pilstor = yta >= LITEN_YTA && foremal(karta) > MINST_FOREMAL;
        if (pilstor && this.ljus) {
            kast.pilar = this.hitta(karta, 3);
            const svar = this.bedom(kast);
            if (svar === "ja" || (svar === "kanske" && ++this.oklart >= FORSOK)) return this.nyttKast(kast, sedd, bakgrund);
            if (svar === "kanske") return null;
            const pil = this.foljStadig(kast.pilar);
            if (pil) return this.nyttKast(this.baraPilen(karta, pil), nu, bakgrund, true);
        }
        this.oklart++;
        if (utanfor && !pilstor && !this.vantar.length && this.oklart >= FORSOK && stillaTid > MISS_TID) {
            // Den sitter kvar i kanten, så det är ingen hand. Det är en miss.
            const { x, y, pixlar } = utanfor;
            kast.pilar = [{ x, y, lx: 0, ly: 0, djup: 0, sakerhet: 1, skymd: false, utanfor: true }];
            return this.nyttKast({ ...kast, runt: pixlar }, nu, bakgrund);
        }
        // Vi vet inte var lampan är, eller så har den flyttats: låt appen räkna ut det av den här pilen.
        if (pilstor && yta < 12000 && this.oklart === (this.ljus ? BYT_LJUS : 2)) {
            const { kast: sitter, bakgrund: b, ren } = this;
            if (!this.vantar.length) {
                this.gammaltLjus = this.ljus;
                this.fore = { sitter, bakgrund: { ...b }, ren: b === ren ? null : { ...ren } };
            }
            this.ljus = null;
            this.minnen = [];
            kast.pilar = [];
            this.nyttKast(kast, sedd, bakgrund);
            return { typ: "lar" };
        }
        if (this.oklart < TALAMOD || (utanfor && stillaTid <= MISS_TID)) return { typ: "skymd" };
        this.nyBakgrund(nu);                            // en skugga som står kvar är inget att bry sig om
        return { typ: "oklart" };
    }

    // Har samma tydliga pil synts på samma ställe flera gånger? Fantompilar hoppar runt.
    foljStadig(pilar) {
        this.stadig = pilar.filter(p => p.sakerhet > 0.95 && !p.skymd).map(pil => {
            const forut = this.stadig.find(s => Math.hypot(s.pil.x - pil.x, s.pil.y - pil.y) < 3);
            return forut ? { pil: forut.pil, antal: forut.antal + 1 } : { pil, antal: 1 };
        });
        return this.stadig.find(s => s.antal >= STADIG)?.pil;
    }

    baraPilen(karta, pil) {
        const del = pilensDel(karta, pil, this.kamera, this.ljus.lampa);
        return { karta: del, yta: andradYta(del), antal: 1, pilar: [pil], blandat: true };
    }

    // Med bara = true ändras bakgrunden bara där pilen är.
    nyttKast(kast, nu, bakgrund, bara = false) {
        kast.antal = kast.pilar.length || 1;
        this.kast = [...this.kast, kast];
        this.kartaPilar = slaIhop(this.kast);
        const mask = slaIhop([kast]);
        for (const b of this.bakgrunder) b.senast = b === bakgrund && !bara ? nu : { ...lappa(b.senast, nu, mask, true), runt: nu.runt };
        this.bakgrund = bakgrund;
        this.oklart = 0;
        // Bara säkra, ensamma pilar får lära appen var lampan är.
        const [pil] = kast.pilar;
        if (!kast.runt && !kast.blandat && (!pil || (kast.antal === 1 && pil.sakerhet > 0.8 && !pil.skymd))) {
            this.minnen = [...this.minnen, kast].slice(-ANTAL_MINNEN);
        }
        return { typ: "pilar", pilar: kast.pilar };
    }

    // Vilka pilar är borta? De vars område ser ut som på den tomma tavlan igen.
    utdragna(nu) {
        if (!nu || !this.kast.length) return null;
        const mot = this.bakgrunder.map(b => ({ b, karta: jamfor(b.tom.rak, nu.rak) }));
        const borta = this.kast.filter(k => mot.some(({ b, karta }) => this.arBorta(k, karta, b.tom.runt, nu.runt)));
        if (!borta.length) return null;
        this.kast = this.kast.filter(k => !borta.includes(k));
        this.oklart = 0;
        if (this.kast.length) {
            const bort = slaIhop(borta);
            this.kartaPilar = slaIhop(this.kast);
            for (const b of this.bakgrunder) {
                b.senast = lappa(b.senast, nu, bort, true);     // resten kan vara handen
                b.senast.runt = utanPilar(b.senast.runt, b.tom.runt, borta);
            }
            return { typ: "drarUt" };
        }
        this.kartaPilar = null;
        // Syns något mer än tavlan är det kanske handen, eller redan en ny pil. Titta på det sedan.
        if (mot.some(({ karta }) => andradYta(karta) < TOM_YTA)) this.bakgrund = this.ren = { tom: nu, senast: nu };
        for (const b of this.bakgrunder) b.senast = b.tom;
        return { typ: "tomt" };
    }

    arBorta({ karta, runt }, motTom, tomRunt, nuRunt) {
        let antal = 0, borta = 0;
        if (runt) {
            for (const i of runt) if (!skiljerRunt(tomRunt, nuRunt, i)) borta++;
            return borta > runt.length * 0.75;
        }
        for (let i = 0; i < karta.length; i += 3) if (karta[i] % 3) {
            antal++;
            if (motTom[i] % 3 === 0) borta++;
        }
        return borta > antal * 0.75;
    }

    // Allt som inte är pilar hör till bakgrunden, som den ser ut nu.
    uppdateraBakgrund(nu) {
        this.oklart = 0;
        const b = this.bakgrund;
        b.tom = this.kast.length ? lappa(b.tom, nu, this.kartaPilar, false) : nu;
        b.senast = nu;
    }

    // Något har stått stilla så länge att det får räknas som bakgrund. Den säkra bakgrunden sparas.
    nyBakgrund(nu) {
        this.bakgrund = { ...this.bakgrund };
        this.uppdateraBakgrund(nu);
    }

    // Är det en pil, eller kanske en hand?
    bedom({ karta, pilar }) {
        if (!pilar.length) return "nej";
        const { kamera } = this, { lampa } = this.ljus;
        const del = forklarat(karta, pilar, kamera, lampa), kropp = forklaradeForemal(karta, pilar, kamera, lampa);
        const samst = Math.min(...pilar.map(p => p.sakerhet));
        if (pilar.length === 1 && samst > MYCKET_TYDLIG && Math.max(del, kropp) > FORKLARAT_LITE) return "ja";
        if (Math.max(del, kropp) < FORKLARAT || kropp < MINST_KROPP) return "nej";
        if (pilar.length > 1) return samst > MYCKET_TYDLIG ? "ja" : samst > TYDLIG ? "kanske" : "nej";
        return samst > TYDLIG ? "ja" : "kanske";
    }

    hitta(karta, max) {
        return hittaPilar(karta, this.kamera, this.ljus.lampa, max);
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
        const { vantar, gammaltLjus, fore } = this;
        if (gammaltLjus && !vantar.length) ljus = gammaltLjus;     // pilen hann dras ut
        this.ljus = ljus;
        this.gammaltLjus = this.fore = null;
        const nya = [];
        for (const kast of vantar) {
            kast.pilar = this.hitta(kast.karta, 3);
            kast.antal = kast.pilar.length || 1;
            const svar = this.bedom(kast);          // flyttar vi en känd lampa ska det vara säkert
            if (ljus.sakerhet < SAMST || svar === "nej" || (gammaltLjus && svar !== "ja")) kast.pilar = [];
            nya.push(...kast.pilar);
        }
        if (vantar.length && !nya.length) {             // det var ingen pil: glöm både den och lampan
            this.ljus = gammaltLjus;
            this.minnen = this.minnen.filter(m => !vantar.includes(m));
            const kvar = this.kast.filter(k => !vantar.includes(k));
            if (fore && kvar.length === fore.sitter.length && kvar.every(k => fore.sitter.includes(k))) {
                this.kast = kvar;
                this.kartaPilar = kvar.length ? slaIhop(kvar) : null;
                this.bakgrund = fore.bakgrund;
                this.ren = fore.ren ?? fore.bakgrund;
                this.oklart = BYT_LJUS;                 // fråga inte igen om samma sak
            } else this.glom(vantar);
            return { typ: "oklart" };
        }
        this.glom(vantar.filter(k => !k.pilar.length));
        for (const kast of this.kast) if (!vantar.includes(kast) && !kast.runt) {
            // Para ihop varje gammal pil med den närmaste nya.
            const pilar = this.hitta(kast.karta, kast.pilar.length);
            for (const pil of kast.pilar) {
                pilar.sort((a, b) => Math.hypot(a.x - pil.x, a.y - pil.y) - Math.hypot(b.x - pil.x, b.y - pil.y));
                if (pilar.length && !pil.rattad) Object.assign(pil, pilar[0]);
                pilar.shift();
            }
        }
        return nya.length ? { typ: "pilar", pilar: nya } : null;
    }

    // Kasten var inga pilar. Det som syntes hör till bakgrunden.
    glom(kast) {
        if (!kast.length) return;
        this.kast = this.kast.filter(k => !kast.includes(k));
        this.bakgrund = { ...this.bakgrund };
        const { senast } = this.bakgrund;
        this.bakgrund.tom = this.kast.length ? lappa(this.bakgrund.tom, senast, slaIhop(kast), true) : senast;
        this.ren.senast = this.kast.length ? lappa(this.ren.senast, this.ren.tom, slaIhop(kast), true) : this.ren.tom;
        this.kartaPilar = this.kast.length ? slaIhop(this.kast) : null;
    }
}

// Alla pixlar som något av kasten har ändrat.
function slaIhop(kast) {
    const ut = new Uint8Array(N * N);
    for (const { karta } of kast) for (let i = 0; i < ut.length; i++) if (karta[i] % 3) ut[i] = 1;
    return ut;
}

// Tar bort pilarna i kanten ur den breda bilden, med ett par rutors marginal.
function utanPilar(runt, tom, kast) {
    const ut = runt.slice(), sida = Math.sqrt(runt.length);
    for (const { runt: pixlar = [] } of kast) for (const i of pixlar) {
        for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) ut[i + y * sida + x] = tom[i + y * sida + x];
    }
    return ut;
}

// Kopierar delar av bilden nu till bilden gammal: där mask är satt (inuti = true), eller
// överallt utom där (inuti = false). Masken görs ett par mm större, så att inga kanter blir kvar.
function lappa(gammal, nu, mask, inuti) {
    const B = 8, sida = N / B, block = new Uint8Array(sida * sida);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (mask[y * N + x]) {
        const a = x / B | 0, b = y / B | 0;
        for (let d = Math.max(0, b - 1); d <= Math.min(sida - 1, b + 1); d++) {
            for (let c = Math.max(0, a - 1); c <= Math.min(sida - 1, a + 1); c++) block[d * sida + c] = 1;
        }
    }
    const rak = gammal.rak.slice(), liten = gammal.liten.slice();
    for (let y = 0; y < N; y++) for (let a = 0; a < sida; a++) {
        if (!!block[(y / B | 0) * sida + a] !== inuti) continue;
        const i = (y * N + a * B) * 3;
        rak.set(nu.rak.subarray(i, i + B * 3), i);
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {       // ett block är två rutor i den lilla
        if (!!block[(y >> 1) * sida + (x >> 1)] === inuti) liten[y * n + x] = nu.liten[y * n + x];
    }
    return { rak, liten, runt: gammal.runt };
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

// Ljuset i en punkt var fjärde mm runt tavlan.
const RING = [];
for (let y = -290; y <= 290; y += 4) for (let x = -290; x <= 290; x += 4) {
    const r = Math.hypot(x, y);
    if (r > 205 && r < 290) RING.push([x, y]);
}
function provaRing({ width: b, height: h, data }, H) {
    return RING.map(([x, y]) => {
        const d = H[6] * x + H[7] * y + 1;
        const u = (H[0] * x + H[1] * y + H[2]) / d | 0, v = (H[3] * x + H[4] * y + H[5]) / d | 0;
        return u >= 0 && v >= 0 && u < b && v < h ? data[(v * b + u) * 4 + 1] : 0;
    });
}
const ringSkiljer = (a, b) => a.reduce((antal, v, i) => antal + (Math.abs(v - b[i]) > 30), 0);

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
