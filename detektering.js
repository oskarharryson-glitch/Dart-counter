// Bildbehandlingen: hittar nya pilar genom att jämföra tavlan före och efter ett kast.
//
// Allt räknas på en "rak" bild av tavlan, som om kameran satt mitt framför.
// Då är en pixel alltid en halv mm, oavsett var mobilen sitter.
// Filen använder inget från webbläsaren, så den kan testas med node.

import { transformera } from "./homografi.js";
import { sektorer } from "./poang.js";

const HALV = 230;               // den raka bilden visar 230 mm åt varje håll från bullseye
const PX = 2;                   // pixlar per mm
export const N = 2 * HALV * PX; // bildens sida i pixlar

const tillMm = (x, y) => ({ x: x / PX - HALV, y: HALV - y / PX });
const tillPixel = p => ({ x: (p.x + HALV) * PX, y: (HALV - p.y) * PX });

// --- 1. Räta upp ---

// bild är { width, height, data } med RGBA, som från getImageData.
// H är homografin från mm till bildens pixlar. Med rutor = [{ x, y, r }] räknas bara
// de delarna av bilden ut, vilket går mycket fortare.
export function rataUpp(bild, H, rutor = [{ x: N / 2, y: N / 2, r: N / 2 }]) {
    const { width: b, height: h, data } = bild;
    const ut = new Uint8Array(N * N * 3);
    const [a1, b1, c1, d1, e1, f1, g1, h1] = H;

    for (const ruta of rutor) for (let y = ruta.y - ruta.r; y < ruta.y + ruta.r; y++) {
        const Y = HALV - y / PX;
        for (let x = ruta.x - ruta.r; x < ruta.x + ruta.r; x++) {
            const X = x / PX - HALV;
            const namnare = g1 * X + h1 * Y + 1;
            const u = (a1 * X + b1 * Y + c1) / namnare;
            const v = (d1 * X + e1 * Y + f1) / namnare;
            if (!(u >= 0 && v >= 0 && u < b - 1 && v < h - 1)) continue;   // utanför: svart

            // Punkten hamnar mellan fyra pixlar. Väg ihop dem (bilinjär interpolation).
            const u0 = u | 0, v0 = v | 0, du = u - u0, dv = v - v0;
            const i = (v0 * b + u0) * 4, n = i + b * 4;
            const w00 = (1 - du) * (1 - dv), w10 = du * (1 - dv), w01 = (1 - du) * dv, w11 = du * dv;
            const j = (y * N + x) * 3;
            for (let k = 0; k < 3; k++) {
                ut[j + k] = data[i + k] * w00 + data[i + 4 + k] * w10
                          + data[n + k] * w01 + data[n + 4 + k] * w11 + 0.5;
            }
        }
    }
    return ut;
}

// --- 2. Följa små rörelser ---

// Mobilen kan röra sig några pixlar. Vi letar upp 20 små rutor från den tomma
// tavlan i den nya bilden och ser hur de har flyttat sig. Rutor som döljs av en
// pil hamnar fel, men de sorteras bort.
//
// Ger { H, flytt } med rättad homografi, eller null om tavlan inte går att följa.
export function foljTavlan(tom, bild, H) {
    // Trådkorsningar i dubbel- och trippelringen: tydliga i både x- och y-led.
    const korsningar = sektorer.map((_, i) => {
        const v = (9 + i * 18) * Math.PI / 180, r = i % 2 ? 103 : 166;
        return { x: r * Math.sin(v), y: r * Math.cos(v) };
    });

    let flytt = 0;
    for (const sok of [14, 4]) {                                 // så långt letar vi, i pixlar
        const nu = rataUpp(bild, H, korsningar.map(k => {
            const p = tillPixel(k);
            return { x: Math.round(p.x), y: Math.round(p.y), r: 22 + sok + 5 };
        }));
        const par = [];
        for (const fran of korsningar) {
            const d = hittaRuta(tom, nu, tillPixel(fran), sok);
            if (d) par.push({ fran, dx: d.x / PX, dy: -d.y / PX });
        }
        const A = passaRorelse(par);
        if (!A) return null;

        // Lägg ihop rörelsen med homografin: först A, sedan H.
        const [a, b, c, d, e, f, g, h] = H, n = g * A[2] + h * A[5] + 1;
        H = [
            a * A[0] + b * A[3], a * A[1] + b * A[4], a * A[2] + b * A[5] + c,
            d * A[0] + e * A[3], d * A[1] + e * A[4], d * A[2] + e * A[5] + f,
            g * A[0] + h * A[3], g * A[1] + h * A[4],
        ].map(t => t / n);
        flytt += Math.hypot(A[2], A[5]);
    }
    return { H, flytt };
}

const gron = (bild, x, y) => bild[(y * N + x) * 3 + 1];   // grönt räcker som gråskala här

// Hur långt har rutan runt p flyttat sig? Prövar alla lägen och tar det mest lika.
function hittaRuta(fran, till, p, sok) {
    const R = 22, px = Math.round(p.x), py = Math.round(p.y);
    const kostnad = (dx, dy, steg = 2) => {
        // Medelskillnaden dras bort, så att ändrat ljus inte stör.
        let summa = 0, antal = 0;
        for (let y = -R; y <= R; y += 4) for (let x = -R; x <= R; x += 4) {
            summa += gron(till, px + x + dx, py + y + dy) - gron(fran, px + x, py + y);
            antal++;
        }
        const medel = summa / antal;
        let fel = 0;
        for (let y = -R; y <= R; y += steg) for (let x = -R; x <= R; x += steg) {
            fel += Math.abs(gron(till, px + x + dx, py + y + dy) - gron(fran, px + x, py + y) - medel);
        }
        return fel;
    };

    // Först grovt (varannan pixel), sedan noga runt det bästa läget. Det går mycket fortare.
    let grov = { fel: Infinity };
    for (let dy = -sok; dy <= sok; dy += 2) for (let dx = -sok; dx <= sok; dx += 2) {
        const fel = kostnad(dx, dy, 4);
        if (fel < grov.fel) grov = { fel, dx, dy };
    }
    if (Math.abs(grov.dx) === sok || Math.abs(grov.dy) === sok) return null;

    let bast = { fel: Infinity };
    for (let dy = grov.dy - 2; dy <= grov.dy + 2; dy++) for (let dx = grov.dx - 2; dx <= grov.dx + 2; dx++) {
        const fel = kostnad(dx, dy);
        if (fel < bast.fel) bast = { fel, dx, dy };
    }

    // Finjustera till bråkdelar av en pixel med en parabel genom grannarna.
    const topp = (f, m, e) => (f + e - 2 * m > 0 ? (f - e) / (2 * (f + e - 2 * m)) : 0);
    const { dx, dy, fel } = bast;
    return {
        x: dx + topp(kostnad(dx - 1, dy), fel, kostnad(dx + 1, dy)),
        y: dy + topp(kostnad(dx, dy - 1), fel, kostnad(dx, dy + 1)),
    };
}

// Hittar den rörelse x' = a*x + b*y + c, y' = d*x + e*y + f som passar rutorna bäst.
function passaRorelse(par) {
    const median = l => l.sort((a, b) => a - b)[l.length >> 1];
    if (par.length < 8) return null;
    const mx = median(par.map(p => p.dx)), my = median(par.map(p => p.dy));
    let kvar = par.filter(p => Math.hypot(p.dx - mx, p.dy - my) < 2.5);

    let A;
    for (const grans of [1, 0.5, 0]) {
        if (kvar.length < 8) return null;
        const X = minstaKvadrat(kvar.map(p => [p.fran.x, p.fran.y, 1, p.dx]));
        const Y = minstaKvadrat(kvar.map(p => [p.fran.x, p.fran.y, 1, p.dy]));
        A = [1 + X[0], X[1], X[2], Y[0], 1 + Y[1], Y[2]];
        if (grans) {
            kvar = kvar.filter(({ fran: { x, y }, dx, dy }) => Math.hypot(
                X[0] * x + X[1] * y + X[2] - dx, Y[0] * x + Y[1] * y + Y[2] - dy) < grans);
        }
    }
    return A;
}

// Löser tre okända ur många ekvationer [a, b, c, svar] så att felet blir så litet som möjligt.
function minstaKvadrat(rader) {
    const M = [0, 1, 2].map(i => [0, 1, 2, 3].map(j => rader.reduce((s, r) => s + r[i] * r[j], 0)));
    for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) {
        if (i === k) continue;
        const f = M[i][k] / M[k][k];
        for (let j = k; j < 4; j++) M[i][j] -= f * M[k][j];
    }
    return M.map((rad, i) => rad[3] / rad[i]);
}

// --- 3. Vad har ändrats? ---

const GRANS = 22;       // så mycket (av 255) måste en färg ändras för att räknas

// Ger en karta med 0 = oförändrat, 1 = troligen skugga, 2 = föremål.
export function jamfor(fore, efter) {
    const ljus = ljusandring(fore, efter);
    const karta = new Uint8Array(N * N);

    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
        const j = (y * N + x) * 3;
        // De flesta pixlar är oförändrade. Sålla bort dem direkt.
        if (Math.abs(efter[j] / ljus[0] - fore[j]) < GRANS
            && Math.abs(efter[j + 1] / ljus[1] - fore[j + 1]) < GRANS
            && Math.abs(efter[j + 2] / ljus[2] - fore[j + 2]) < GRANS) continue;
        if (efter[j] + efter[j + 1] + efter[j + 2] === 0) continue;     // utanför bilden

        // Jämför också med de åtta grannarna i förebilden. Då syns inte trådarna
        // fast bilderna ligger en halv mm fel mot varandra.
        let storst = 0, utanfor = false;
        for (let k = 0; k < 3; k++) {
            let min = 255, max = 0;
            for (let ny = -N * 3; ny <= N * 3; ny += N * 3) for (let nx = -3; nx <= 3; nx += 3) {
                const v = fore[j + ny + nx + k];
                if (v < min) min = v;
                if (v > max) max = v;
            }
            if (max === 0) utanfor = true;
            const v = efter[j + k] / ljus[k];
            storst = Math.max(storst, v - max, min - v);
        }
        if (storst < GRANS || utanfor) continue;

        // En skugga gör alla färger mörkare lika mycket. Ett föremål byter färg.
        // Färger som var nästan svarta från början säger inget och hoppas över. Var alla
        // svarta räknas det som skugga om det blev ännu mörkare.
        let lag = 9, hog = 0;
        for (let k = 0; k < 3; k++) {
            if (fore[j + k] < 50) continue;
            const kvot = efter[j + k] / ljus[k] / fore[j + k];
            lag = Math.min(lag, kvot);
            hog = Math.max(hog, kvot);
        }
        const skugga = hog === 0
            ? efter[j] + efter[j + 1] + efter[j + 2] < fore[j] + fore[j + 1] + fore[j + 2]
            : hog < 0.95 && lag > 0.12 && hog - lag < 0.16;
        karta[y * N + x] = skugga ? 1 : 2;
    }
    return karta;
}

// Kameran ändrar ljusstyrkan själv. Medianen av kvoten visar hur mycket.
function ljusandring(fore, efter) {
    return [0, 1, 2].map(k => {
        const kvoter = [];
        for (let i = k; i < fore.length; i += 3 * 97) {
            if (fore[i] > 40 && fore[i] < 245 && efter[i] > 0) kvoter.push(efter[i] / fore[i]);
        }
        kvoter.sort((a, b) => a - b);
        return kvoter[kvoter.length >> 1] || 1;
    });
}

// --- 4. Var sitter spetsen? ---

// Punkten på väggen rakt bakom kameran, i mm. En pil sticker ut från tavlan, så i
// den raka bilden pekar den alltid bort från den här punkten. Därför vet vi vilken
// ände som är spetsen: den som är närmast kamerafoten.
//
// Homografin innehåller kamerans läge, om man antar att bilden är centrerad.
export function kamerafot(H, bredd, hojd) {
    const cx = bredd / 2, cy = hojd / 2;
    const [a, b, c, d, e, f, g, h] = H;
    // Kolumnerna i homografin, räknat från bildens mitt.
    const k1 = [a - cx * g, d - cy * g, g], k2 = [b - cx * h, e - cy * h, h], k3 = [c - cx, f - cy, 1];

    // x- och y-axeln på tavlan är vinkelräta och lika långa. Det avslöjar brännvidden.
    const p1 = k1[0] * k2[0] + k1[1] * k2[1], q1 = -k1[2] * k2[2];
    const p2 = k1[0] ** 2 + k1[1] ** 2 - k2[0] ** 2 - k2[1] ** 2, q2 = k2[2] ** 2 - k1[2] ** 2;
    const u = (p1 * q1 + p2 * q2) / (p1 * p1 + p2 * p2);        // 1 / brännvidd²
    const fokus = u > 0 ? Math.min(3, Math.max(0.4, 1 / Math.sqrt(u) / hojd)) * hojd : Math.max(bredd, hojd) * 0.8;

    const skala = k => [k[0] / fokus, k[1] / fokus, k[2]];
    const prick = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const r1 = skala(k1), r2 = skala(k2), t = skala(k3);
    return { x: -prick(r1, t) / prick(r1, r1), y: -prick(r2, t) / prick(r2, r2) };
}

// Hur många pixlar har ändrats, när brus räknats bort?
export const andradYta = karta => samlaPunkter(karta).length;

// Hittar upp till max pilar i samma karta, om flera har landat mellan två bilder.
export function hittaPilar(karta, fot, max) {
    const pilar = [];
    karta = karta.slice();
    while (pilar.length < max) {
        const pil = hittaPil(karta, fot);
        if (!pil) break;
        pilar.push(pil);

        // Sudda pilen vi hittade och all skugga, och se om det finns en pil till.
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            if (!karta[y * N + x]) continue;
            const p = tillMm(x, y), dx = p.x - pil.x, dy = p.y - pil.y;
            const t = dx * pil.rx + dy * pil.ry, s = Math.abs(dx * -pil.ry + dy * pil.rx);
            if (karta[y * N + x] === 1 || (t > -15 && t < pil.langd + 50 && s < 28)) karta[y * N + x] = 0;
        }
        if (andradYta(karta) < 1500) break;
    }
    return pilar;
}

const PILVIKT = [0, 0.15, 1];       // hur mycket skugga och föremål räknas

// Letar efter en pil i kartan. Ger { x, y } för spetsen i mm, eller null.
export function hittaPil(karta, fot) {
    const punkter = samlaPunkter(karta);
    let linje = bastaLinje(punkter, fot);
    if (!linje) return null;

    // Fjädern är bred och kan dra linjen snett. Räkna om med bara den främre delen.
    let spets = foljTillSpets(karta, linje);
    for (let varv = 0; varv < 3 && spets; varv++) {
        linje = rattaLinje(punkter, linje, spets.kropp);
        spets = foljTillSpets(karta, linje);
    }
    if (!spets || spets.langd < 25) return null;                // för kort för en pil
    return {
        x: linje.x + linje.rx * spets.t,
        y: linje.y + linje.ry * spets.t,
        rx: linje.rx, ry: linje.ry, langd: spets.langd,
    };
}

// Alla ändrade pixlar som punkter i mm. Ensamma pixlar är brus och tas bort.
function samlaPunkter(karta) {
    const punkter = [];
    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
        const typ = karta[y * N + x];
        if (!typ) continue;
        let grannar = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            if (karta[(y + dy) * N + x + dx]) grannar++;
        }
        if (grannar >= 8) punkter.push({ ...tillMm(x, y), typ });
    }
    return punkter;
}

// Prövar alla riktningar och lägen och tar den 6 mm breda remsa som täcker mest pil.
function bastaLinje(punkter, fot) {
    const hopp = Math.max(1, Math.floor(punkter.length / 4000));
    let bast = { poang: 0 };

    for (let grader = 0; grader < 360; grader += 3) {
        const rx = Math.cos(grader * Math.PI / 180), ry = Math.sin(grader * Math.PI / 180);
        const remsor = new Float32Array(2 * HALV * 1.5 + 8);     // en låda per mm i sidled
        const mitt = remsor.length >> 1;
        for (let i = 0; i < punkter.length; i += hopp) {
            const p = punkter[i];
            remsor[Math.round(p.x * -ry + p.y * rx) + mitt] += PILVIKT[p.typ];
        }
        for (let i = 3; i < remsor.length - 3; i++) {
            let summa = 0;
            for (let k = -3; k <= 3; k++) summa += remsor[i + k];
            if (summa <= bast.poang) continue;

            // Linjen ska peka bort från kamerafoten: jämför riktningen med hur långt
            // i sidled den passerar foten. En pil som lutar passerar en bit bredvid.
            const sida = i - mitt;
            const x = -ry * sida, y = rx * sida;                 // punkten på linjen närmast bullseye
            const fram = (x - fot.x) * rx + (y - fot.y) * ry;
            const bredvid = Math.abs(fot.x * -ry + fot.y * rx - sida);
            const fel = Math.atan2(bredvid, fram) * 180 / Math.PI;
            const poang = summa * Math.max(0, 1 - Math.max(0, fel - 15) / 35);
            if (poang > bast.poang) bast = { poang, x, y, rx, ry };
        }
    }
    return bast.poang * hopp > 150 ? bast : null;
}

// Går längs linjen mot kamerafoten tills pilen tar slut. t är mm längs linjen.
function foljTillSpets(karta, linje) {
    // Mät varje halv mm: hur bred är ändringen där linjen passerar, och hur mycket
    // av den är föremål (inte skugga)?
    const matt = [];
    for (let t = -1.5 * HALV; t <= 1.5 * HALV; t += 0.5) matt.push({ t, ...bredd(karta, linje, t) });

    // Dela upp i bitar av föremål. Fjäder och kropp kan bli olika bitar, eftersom
    // ett svart skaft inte syns mot ett svart fält.
    const bitar = [];
    for (let i = 0; i < matt.length; i++) {
        if (matt[i].foremal < 1.5) continue;
        const sista = bitar.at(-1);
        if (sista && i - sista.slut <= 12) {
            sista.slut = i;
            sista.summa += matt[i].foremal;
        } else {
            bitar.push({ start: i, slut: i, summa: matt[i].foremal });
        }
    }
    const stora = bitar.filter(b => b.summa > 60);
    if (!stora.length) return null;

    // Börja i den största biten och lägg till bitar framför den, närmare spetsen.
    let k = stora.indexOf(stora.reduce((a, b) => (b.summa > a.summa ? b : a)));
    const kropp = { ...stora[k] };
    while (k > 0 && kropp.start - stora[k - 1].slut <= 100) kropp.start = stora[--k].start;

    // Från kroppen och framåt sitter den smala spetsen. Den är 1-3 mm bred och kan se ut
    // som en skugga, eller inte synas alls. Den riktiga skuggan börjar vid spetsen och
    // blir snabbt bred. Där den börjar sitter alltså spetsen, även om det är ett glapp före.
    let forsta = kropp.start, nos = true;                        // nos = kroppens rundade början
    let bitstart = kropp.start;                                  // där den senaste biten började
    for (let i = kropp.start - 1; i >= 0 && forsta - i <= 16; i--) {
        const b = matt[i].bredd;
        if (b > 3.5 && !nos) {
            const skugga = bitstart - i <= 4 ? bitstart : i;
            forsta = skugga - 2;                                 // skuggans kant är suddig: 1 mm in
            break;
        }
        if (b <= 3.5) nos = false;
        if (b < 1) continue;
        if (forsta - i > 4) bitstart = i;
        forsta = i;
    }
    forsta = Math.max(0, forsta);
    return { t: matt[forsta].t, kropp: matt[kropp.start].t, langd: matt[kropp.slut].t - matt[forsta].t };
}

// Bredden i mm på den ändrade ytan tvärs över linjen vid t.
function bredd(karta, { x, y, rx, ry }, t) {
    const typ = s => {
        const p = tillPixel({ x: x + rx * t - ry * s, y: y + ry * t + rx * s });
        const px = Math.round(p.x), py = Math.round(p.y);
        return px >= 0 && py >= 0 && px < N && py < N ? karta[py * N + px] : 0;
    };
    // Börja på linjen, eller högst 1,5 mm bredvid, och gå utåt åt båda hållen.
    const mitt = [0, 0.5, -0.5, 1, -1, 1.5, -1.5].find(s => typ(s));
    if (mitt === undefined) return { bredd: 0, foremal: 0 };
    let b = 0.5, foremal = typ(mitt) === 2 ? 0.5 : 0;
    for (const steg of [0.5, -0.5]) {
        for (let s = mitt + steg; Math.abs(s) < 15 && typ(s); s += steg) {
            b += 0.5;
            if (typ(s) === 2) foremal += 0.5;
        }
    }
    return { bredd: b, foremal };
}

// Ny linje genom pilens kropp: de främsta 30 mm av den breda delen.
function rattaLinje(punkter, linje, t0) {
    const { x, y, rx, ry } = linje;
    const nara = [];
    for (const p of punkter) {
        if (p.typ !== 2) continue;
        const dx = p.x - x, dy = p.y - y;
        const t = dx * rx + dy * ry - t0, s = dx * -ry + dy * rx;
        if (t > -10 && t < 30 && Math.abs(s) < 9) nara.push({ t, s });
    }
    // Anpassa två gånger. Andra gången räknas bara det som ligger nära linjen.
    let lutning = 0, sida = 0;
    for (const grans of [9, 5]) {
        let n = 0, st = 0, ss = 0, stt = 0, sts = 0;
        for (const { t, s } of nara) {
            if (Math.abs(s - sida - lutning * t) > grans) continue;
            n++; st += t; ss += s; stt += t * t; sts += t * s;
        }
        const namnare = n * stt - st * st;
        if (n < 40 || namnare < 1) return linje;
        lutning = (n * sts - st * ss) / namnare;
        sida = (ss - lutning * st) / n;
    }

    const langd = Math.hypot(1, lutning);
    return {
        x: x + rx * t0 - ry * sida, y: y + ry * t0 + rx * sida,
        rx: (rx - ry * lutning) / langd, ry: (ry + rx * lutning) / langd,
    };
}
