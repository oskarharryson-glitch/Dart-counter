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

const RADIE = 212;      // bara själva tavlan jämförs, i mm. Väggen bakom ändrar sig med ljuset.
const GRANS = 22;       // så mycket (av 255) måste en färg ändras för att räknas

const SVART = 60;

const paTavlan = (x, y) => (x - N / 2) ** 2 + (y - N / 2) ** 2 <= (RADIE * PX) ** 2;

// Ger en karta med 0 = oförändrat, 1 = skugga eller mörkt föremål, 2 = föremål och
// 3 = oförändrat men svart. En skugga på svart syns knappt, så där vet vi inte säkert.
// tidigare är kartan över pilar som redan satt där. Det de skymmer blir 4 = vet inte.
export function jamfor(fore, efter, tidigare) {
    const ljus = ljusandring(fore, efter);
    const karta = new Uint8Array(N * N);

    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
        const j = (y * N + x) * 3;
        if (tidigare && andrad(tidigare[y * N + x])) karta[y * N + x] = 4;
        else if (fore[j] < SVART && fore[j + 1] < SVART && fore[j + 2] < SVART) karta[y * N + x] = 3;
        // De flesta pixlar är nästan oförändrade. Sålla bort dem direkt.
        if (Math.abs(efter[j] - fore[j]) < GRANS * 0.6
            && Math.abs(efter[j + 1] - fore[j + 1]) < GRANS * 0.6
            && Math.abs(efter[j + 2] - fore[j + 2]) < GRANS * 0.6) continue;
        if (!paTavlan(x, y) || efter[j] + efter[j + 1] + efter[j + 2] === 0) continue;

        let storst = 0, ljusare = -99, lag = 9, hog = 0;
        for (let k = 0; k < 3; k++) {
            const v = efter[j + k] / ljus(x, y, fore[j + k], k);
            // Jämför också med de åtta grannarna i förebilden. Då syns inte trådarna
            // fast bilderna ligger en halv mm fel mot varandra.
            let min = 255, max = 0;
            for (let ny = -N * 3; ny <= N * 3; ny += N * 3) for (let nx = -3; nx <= 3; nx += 3) {
                const g = fore[j + ny + nx + k];
                if (g < min) min = g;
                if (g > max) max = g;
            }
            storst = Math.max(storst, v - max, min - v);
            ljusare = Math.max(ljusare, v - fore[j + k]);
            if (fore[j + k] >= 60) {                    // svarta färger säger inget om kvoten
                lag = Math.min(lag, v / fore[j + k]);
                hog = Math.max(hog, v / fore[j + k]);
            }
        }
        if (storst < GRANS) continue;

        // En skugga gör ingenting ljusare och alla färger ungefär lika mycket mörkare.
        karta[y * N + x] = ljusare < 10 && (hog === 0 || hog - lag < 0.2) ? 1 : 2;
    }
    return karta;
}

// Mobilen ändrar ljuset hela tiden, olika mycket i olika delar av bilden och olika för
// mörka och ljusa färger. Vi mäter därför kvoten efter/före i 5 x 5 rutor och för fyra
// ljusnivåer, och tar mitt emellan. Medianen gör att pilarna inte stör.
function ljusandring(fore, efter) {
    const R = 5, NIVAER = [20, 70, 140, 215], L = NIVAER.length, sida = N / R;
    const niva = new Float32Array(256);                 // färgvärde -> plats bland nivåerna
    for (let v = 0; v < 256; v++) {
        let i = 1;
        while (i < L - 1 && v > NIVAER[i]) i++;
        niva[v] = Math.min(L - 1, Math.max(0, i - 1 + (v - NIVAER[i - 1]) / (NIVAER[i] - NIVAER[i - 1])));
    }

    const rutor = Array.from({ length: R * R * L * 3 }, () => []);
    const hela = Array.from({ length: L * 3 }, () => []);
    for (let y = 2; y < N; y += 4) for (let x = 2; x < N; x += 4) {
        const j = (y * N + x) * 3;
        if (!paTavlan(x, y) || efter[j] + efter[j + 1] + efter[j + 2] === 0) continue;
        const ruta = Math.floor(y / sida) * R + Math.floor(x / sida);
        for (let k = 0; k < 3; k++) {
            const v = fore[j + k];
            if (v < 8 || v > 251) continue;
            const i = Math.round(niva[v]) * 3 + k;
            rutor[ruta * L * 3 + i].push(efter[j + k] / v);
            hela[i].push(efter[j + k] / v);
        }
    }
    const median = l => (l.length ? l.sort((a, b) => a - b)[l.length >> 1] : 1);
    const allman = hela.map(median);
    const kvot = Float32Array.from(rutor, (l, i) => {
        const a = allman[i % (L * 3)];
        return l.length < 60 ? a : Math.min(a * 1.3, Math.max(a * 0.77, median(l)));
    });

    // Kvoten i en viss punkt för en viss färg, mjukt övertonad mellan rutorna.
    return (x, y, v, k) => {
        const gx = Math.min(R - 1, Math.max(0, x / sida - 0.5)), gy = Math.min(R - 1, Math.max(0, y / sida - 0.5));
        const x0 = Math.min(R - 2, gx | 0), y0 = Math.min(R - 2, gy | 0), n0 = Math.min(L - 2, niva[v] | 0);
        const a = gx - x0, b = gy - y0, c = niva[v] - n0;
        const i = ((y0 * R + x0) * L + n0) * 3 + k, H = L * 3, V = R * L * 3;
        const mellan = i => kvot[i] * (1 - c) + kvot[i + 3] * c;
        return (mellan(i) * (1 - a) + mellan(i + H) * a) * (1 - b)
             + (mellan(i + V) * (1 - a) + mellan(i + V + H) * a) * b;
    };
}

const andrad = k => k === 1 || k === 2;

// Hur många pixlar har ändrats? Ensamma pixlar är brus och räknas inte.
export function andradYta(karta) {
    let antal = 0;
    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
        if (!andrad(karta[y * N + x])) continue;
        let grannar = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            if (andrad(karta[(y + dy) * N + x + dx])) grannar++;
        }
        if (grannar >= 8) antal++;
    }
    return antal;
}

// --- 4. Var sitter spetsarna? ---
//
// Vi känner till pilens form. För en tänkt pil kan vi därför räkna ut vilka pixlar som
// borde ha ändrats: dels där kameran ser pilen, dels där skuggan faller. Lampan fungerar
// som en andra kamera, eftersom skuggan är pilen "sedd" från lampan. Sedan prövar vi
// många tänkta pilar och tar den som stämmer bäst med det som faktiskt ändrats.
//
// Pilen och skuggan möts alltid i spetsen. Därför går det att räkna ut var spetsen sitter
// även när en annan pils fjäder skymmer den.

// Kamerans läge i mm: x och y på tavlan, z rakt ut från den. Homografin innehåller
// läget, om man antar att bilden är centrerad. Brännvidden (fokus, i pixlar) räknas ut om
// den inte är känd, men det blir ganska osäkert.
export function kameralage(H, bredd, hojd, kandFokus) {
    const cx = bredd / 2, cy = hojd / 2;
    const [a, b, c, d, e, f, g, h] = H;
    // Kolumnerna i homografin, räknat från bildens mitt.
    const k1 = [a - cx * g, d - cy * g, g], k2 = [b - cx * h, e - cy * h, h], k3 = [c - cx, f - cy, 1];

    // x- och y-axeln på tavlan är vinkelräta och lika långa. Det avslöjar brännvidden.
    const p1 = k1[0] * k2[0] + k1[1] * k2[1], q1 = -k1[2] * k2[2];
    const p2 = k1[0] ** 2 + k1[1] ** 2 - k2[0] ** 2 - k2[1] ** 2, q2 = k2[2] ** 2 - k1[2] ** 2;
    const u = (p1 * q1 + p2 * q2) / (p1 * p1 + p2 * p2);        // 1 / brännvidd²
    const sida = Math.max(bredd, hojd);
    const fokus = kandFokus ?? (u > 0 ? Math.min(1.2 * sida, Math.max(0.35 * sida, 1 / Math.sqrt(u))) : 0.65 * sida);

    const skala = k => [k[0] / fokus, k[1] / fokus, k[2]];
    const prick = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const r1 = skala(k1), r2 = skala(k2), t = skala(k3);
    const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
    const langd = Math.sqrt(Math.sqrt(prick(r1, r1) * prick(r2, r2)));
    return {
        x: -prick(r1, t) / prick(r1, r1),
        y: -prick(r2, t) / prick(r2, r2),
        z: Math.abs(prick(r3, t)) / langd ** 3,
        fokus,
    };
}

// Pilens form: mm från spetsen där varje del slutar.
const SPETS = 27, KROPP = 81, SKAFT = 134, LANGD = 153;

// Provpunkter på pilen: [mm från spetsen, mm åt sidan, vikt]. Punkter med negativ vikt
// ligger strax utanför pilen, där inget ska ha ändrats.
const PROV = [];
function laggProv(fran, till, steg, sidor, vikt) {
    for (let s = fran; s < till; s += steg) for (const b of sidor(s)) PROV.push([s, b, vikt / sidor(s).length]);
}
laggProv(3, SPETS, 3, () => [0], 0.8);
laggProv(SPETS + 1, KROPP, 3, () => [-2.5, 0, 2.5], 1);
laggProv(KROPP, SKAFT, 3, () => [-1.2, 1.2], 0.8);
laggProv(118, LANGD, 4, s => [-1, -0.5, 0, 0.5, 1].map(b => b * Math.min(15, 4.5 + (s - 118))), 0.7);
laggProv(6, SPETS - 3, 4, () => [-5, 5], -0.35);
laggProv(SPETS + 4, KROPP, 4, () => [-8, 8], -0.45);
export const FULL_POANG = PROV.reduce((s, [, , v]) => s + Math.max(0, v), 0);

// Var hamnar punkten s mm upp på pilen, sedd från oga (kameran eller lampan)?
// pil = { x, y, lx, ly }: spetsen i mm, och hur mycket pilen lutar per mm ut från tavlan.
function projicera(pil, oga, s) {
    const h = s / Math.sqrt(1 + pil.lx ** 2 + pil.ly ** 2);
    const x = pil.x + pil.lx * h, y = pil.y + pil.ly * h, k = h / (oga.z - h);
    return { x: x + (x - oga.x) * k, y: y + (y - oga.y) * k };
}

// Hur väl stämmer den tänkta pilen med kartan? FULL_POANG är perfekt.
function stod(varde, pil, oga) {
    const bort = projicera(pil, oga, 60);
    let rx = bort.x - pil.x, ry = bort.y - pil.y;
    const l = Math.hypot(rx, ry) || 1;
    rx /= l; ry /= l;
    let summa = 0, forra = -1, p;
    for (const [s, sida, vikt] of PROV) {
        if (s !== forra) { p = projicera(pil, oga, s); forra = s; }
        const x = Math.round((p.x - ry * sida + HALV) * PX), y = Math.round((HALV - p.y - rx * sida) * PX);
        if (x >= 0 && y >= 0 && x < N && y < N) summa += varde[y * N + x] * vikt;
    }
    return summa;
}

// Pilar brukar sitta ganska rakt, med fjädern lite uppåt. Stor lutning kostar poäng.
const lutningspris = pil => {
    const l = Math.hypot(pil.lx, pil.ly - 0.08);
    return l < 0.2 ? 60 * l * l : 2.4 + 16 * (l - 0.2);
};

// Slår ihop poängen för pilen och skuggan. Båda måste stämma någorlunda. Annars kan en
// skugga ensam misstas för en pil.
const vagSamman = (kropp, skugga, full) =>
    kropp + skugga - 1.2 * Math.max(0, 0.5 * full - Math.min(kropp, skugga));

// Gör om kartan till värden: plus där något ändrats, minus där inget hänt. Noll betyder
// "vet inte": utanför tavlan, eller där en annan pil är i vägen.
const KROPPSVARDE = [-0.8, 0.8, 1, -0.5, 0], SKUGGVARDE = [-0.8, 1, 0.5, 0, 0];
function varden(karta, upptaget) {
    const kropp = new Float32Array(N * N), skugga = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x;
        if (upptaget?.[i] || !paTavlan(x, y)) continue;
        kropp[i] = KROPPSVARDE[karta[i]];
        skugga[i] = SKUGGVARDE[karta[i]];
    }
    return { kropp, skugga };
}

// Medelvärden i en grövre karta (1 mm per ruta), för den första snabba sökningen.
function grovKarta(varde) {
    const M = N / 2, ut = new Float32Array(M * M);
    for (let y = 1; y < M - 1; y++) for (let x = 1; x < M - 1; x++) {
        let s = 0;
        for (let dy = -2; dy <= 3; dy++) for (let dx = -2; dx <= 3; dx++) s += varde[(y * 2 + dy) * N + x * 2 + dx];
        ut[y * M + x] = s / 36;
    }
    return ut;
}

const LUTNINGAR = [-0.24, -0.12, 0, 0.12, 0.24].flatMap(lx => [-0.08, 0.04, 0.16, 0.3, 0.48].map(ly => ({ lx, ly })));

// Grov sökning: en spets var fjärde mm över hela tavlan, med 25 olika lutningar.
const RUTNAT = [];
for (let y = -188; y <= 188; y += 4) for (let x = -188; x <= 188; x += 4) {
    if (x * x + y * y <= 188 * 188) RUTNAT.push({ x, y });
}

// Summan för varje läge och lutning, sedd från ett öga. Ordning: läge för läge.
// Med urval räknas bara de numren ut, vilket går mycket fortare.
function grovaSummor(grov, oga, urval) {
    const M = N / 2, A = LUTNINGAR.length, prov = [];
    for (const l of LUTNINGAR) for (let s = 6; s < LANGD; s += 7) {
        const h = s / Math.sqrt(1 + l.lx ** 2 + l.ly ** 2), k = h / (oga.z - h);
        prov.push(1 + k, l.lx * h * (1 + k) - oga.x * k + HALV, HALV - l.ly * h * (1 + k) + oga.y * k);
    }
    const p = Float64Array.from(prov), antal = urval ? urval.length : RUTNAT.length * A;
    const ut = new Float32Array(antal);
    for (let n = 0; n < antal; n++) {
        const j = urval ? urval[n] : n, { x, y } = RUTNAT[(j / A) | 0];
        let summa = 0;
        for (let i = (j % A) * GROV_FULL * 3, slut = i + GROV_FULL * 3; i < slut; i += 3) {
            const px = (x * p[i] + p[i + 1]) | 0, py = (p[i + 2] - y * p[i]) | 0;
            if (px >= 0 && py >= 0 && px < M && py < M) summa += grov[py * M + px];
        }
        ut[n] = summa;
    }
    return ut;
}
const GROV_FULL = 21;                                           // antal provpunkter per pil
const GROVT_PRIS = LUTNINGAR.map(l => lutningspris(l) / 2);

// De lägen där kameran ser något som kan vara en pil.
function mojliga(kropp) {
    const urval = [];
    for (let j = 0; j < kropp.length; j++) if (kropp[j] > GROV_FULL * 0.25) urval.push(j);
    return { urval, kropp: urval.map(j => kropp[j]) };
}

// Hittar den tänkta pil som stämmer bäst. lampa är null om det inte finns någon skugga.
function bastaPil(v, kamera, lampa, antalFina) {
    const { urval, kropp } = v.mojliga ?? mojliga(grovaSummor(grovKarta(v.kropp), kamera));
    const skugga = lampa && grovaSummor(v.grovSkugga ?? grovKarta(v.skugga), lampa, urval);
    const kandidater = urval.map((j, n) => {
        const i = j % LUTNINGAR.length;
        const summa = (lampa ? vagSamman(kropp[n], skugga[n], GROV_FULL) : kropp[n]) - GROVT_PRIS[i];
        return { ...RUTNAT[(j / LUTNINGAR.length) | 0], ...LUTNINGAR[i], summa };
    });
    kandidater.sort((a, b) => b.summa - a.summa);

    // Fint: finjustera de bästa kandidaterna, en från varje del av tavlan.
    const utvalda = [];
    for (const k of kandidater) {
        if (utvalda.every(u => Math.hypot(u.x - k.x, u.y - k.y) > 9)) utvalda.push(k);
        if (utvalda.length === antalFina) break;
    }
    return utvalda.map(k => finjustera(v, k, kamera, lampa)).sort((a, b) => b.poang - a.poang)[0];
}

// Flyttar och lutar pilen i allt mindre steg så länge det blir bättre.
function finjustera(v, start, kamera, lampa, riktningar = RIKTNINGAR) {
    const betyg = p => {
        const kropp = stod(v.kropp, p, kamera);
        return (lampa ? vagSamman(kropp, stod(v.skugga, p, lampa), FULL_POANG) : kropp) - lutningspris(p);
    };
    let pil = { x: start.x, y: start.y, lx: start.lx, ly: start.ly }, poang = betyg(pil);
    for (let steg = 1; steg > 0.1; steg *= 0.6) {
        for (let varv = 0, battre = true; battre && varv < 12; varv++) {
            battre = false;
            for (const [dx, dy, dlx, dly] of riktningar) {
                const ny = {
                    x: pil.x + dx * steg * 3, y: pil.y + dy * steg * 3,
                    lx: pil.lx + dlx * steg * 0.08, ly: pil.ly + dly * steg * 0.08,
                };
                const b = betyg(ny);
                if (b > poang + 1e-6) { pil = ny; poang = b; battre = true; }
            }
        }
    }
    return { ...pil, poang };
}
// Vrid runt spetsen, flytta spetsen, eller flytta spetsen medan bakänden står still.
const RIKTNINGAR = [1, -1].flatMap(t => [
    [t, 0, 0, 0], [0, t, 0, 0], [0, 0, t, 0], [0, 0, 0, t], [t, 0, -t / 3, 0], [0, t, 0, -t / 3],
    [t, t, 0, 0], [t, -t, 0, 0], [0, 0, t, t], [0, 0, t, -t],
]);

const VRID = RIKTNINGAR.filter(([dx, dy]) => !dx && !dy);        // spetsen står still
const NALMARGINAL = 8;

// Markerar det som en pil och dess skugga täcker, så att det inte räknas till nästa pil.
function markera(upptaget, pil, ogon) {
    for (const oga of ogon) for (let s = 0; s < LANGD + 6; s += 0.5) {
        const p = projicera(pil, oga, s), q = projicera(pil, oga, s + 1);
        const l = Math.hypot(q.x - p.x, q.y - p.y) || 1, rx = (q.x - p.x) / l, ry = (q.y - p.y) / l;
        const bredd = s < SPETS ? 2.5 : s < 112 ? 6 : 21;
        for (let b = -bredd; b <= bredd; b += 0.5) {
            const x = Math.round((p.x - ry * b + HALV) * PX), y = Math.round((HALV - p.y - rx * b) * PX);
            if (x >= 0 && y >= 0 && x < N && y < N) upptaget[y * N + x] = 1;
        }
    }
}

// Hittar upp till max nya pilar. Varje pil får sakerhet (1 är perfekt) och skymd, som är
// sant om något är i vägen för spetsen. forsta används av larLjus, som redan har räknat ut
// en del och hellre är snabb än noggrann.
export function hittaPilar(karta, kamera, lampa, max, forsta) {
    const ogon = lampa ? [kamera, lampa] : [kamera];
    const minst = FULL_POANG * ogon.length * 0.42;
    const utanfor = (pilar, pil) => {               // allt som de andra pilarna täcker
        const u = new Uint8Array(N * N);
        for (const p of pilar) if (p !== pil) markera(u, p, ogon);
        return u;
    };
    let pilar = [];
    while (pilar.length < max) {
        const v = forsta && !pilar.length ? forsta : varden(karta, utanfor(pilar));
        const pil = bastaPil(v, kamera, lampa, forsta ? 6 : 24);
        if (!pil || pil.poang < minst) break;
        pilar.push(pil);
    }
    // Finjustera varje pil igen när vi vet var de andra sitter.
    if (pilar.length > 1) {
        pilar = pilar.map(pil => finjustera(varden(karta, utanfor(pilar, pil)), pil, kamera, lampa));
    }
    return pilar.map(pil => {
        const u = pilar.length > 1 && utanfor(pilar, pil);
        let dolt = 0;
        for (let s = 0; s < SPETS; s++) {
            const p = projicera(pil, kamera, s);
            const i = Math.round((HALV - p.y) * PX) * N + Math.round((p.x + HALV) * PX);
            if (karta[i] === 4 || u?.[i]) dolt++;
        }
        const skymd = dolt > SPETS / 2;
        const nal = !skymd && !forsta && foljNalen(karta, u, pil, kamera);
        if (nal) {
            // Flytta spetsen men låt bakänden stå still. Lita på nålen bara om modellen
            // tycker att pilen kan sitta så.
            const lutad = { ...nal, lx: pil.lx - (nal.x - pil.x) / 110, ly: pil.ly - (nal.y - pil.y) / 110 };
            const v = varden(karta, u);
            const ny = [lutad, { ...pil, ...nal }].map(p => finjustera(v, p, kamera, lampa, VRID))
                .reduce((a, b) => (b.poang > a.poang ? b : a));
            if (ny.poang > pil.poang - NALMARGINAL) Object.assign(pil, nal);
        }
        return { ...pil, sakerhet: pil.poang / FULL_POANG / ogon.length, skymd };
    });
}

// Modellen hittar rätt pil, men spetsen kan hamna några mm fel längs pilen. Syns nålen kan
// vi följa den från kroppen ut till spetsen. Ger { x, y } eller null om det inte går.
function foljNalen(karta, upptaget, pil, kamera) {
    const typ = (x, y) => {
        const i = Math.round((HALV - y) * PX) * N + Math.round((x + HALV) * PX);
        return Math.hypot(x, y) < RADIE && !upptaget?.[i] && andrad(karta[i]) ? karta[i] : 0;
    };

    // Linjen genom kroppen, först enligt modellen. Den rättas efter mitten av det som syns.
    const a = projicera(pil, kamera, SPETS + 5), b = projicera(pil, kamera, KROPP - 5);
    const l = Math.hypot(b.x - a.x, b.y - a.y), rx = (b.x - a.x) / l, ry = (b.y - a.y) / l;
    let sida = 0, lutning = 0;                      // linjen är s = sida + lutning * t
    const bredd = t => {
        const s0 = sida + lutning * t, px = s => [a.x + rx * t - ry * s, a.y + ry * t + rx * s];
        const start = [0, 0.5, -0.5, 1, -1, 1.5, -1.5].find(d => typ(...px(s0 + d)));
        if (start === undefined) return { bredd: 0, foremal: 0, mitt: s0 };
        let fran = s0 + start, till = fran, foremal = 0;
        while (till - s0 < 12 && typ(...px(till + 0.5))) till += 0.5;
        while (s0 - fran < 12 && typ(...px(fran - 0.5))) fran -= 0.5;
        for (let s = fran; s <= till; s += 0.5) if (typ(...px(s)) === 2) foremal += 0.5;
        return { bredd: till - fran + 0.5, foremal, mitt: (fran + till) / 2 };
    };
    for (let varv = 0; varv < 2; varv++) {
        let n = 0, st = 0, ss = 0, stt = 0, sts = 0;
        for (let t = 0; t <= l; t += 0.5) {
            const m = bredd(t);
            if (m.bredd < 3 || m.bredd > 10) continue;
            n++; st += t; ss += m.mitt; stt += t * t; sts += t * m.mitt;
        }
        const namnare = n * stt - st * st;
        if (n < 20 || namnare < 1) return null;
        lutning = Math.max(-0.1, Math.min(0.1, (n * sts - st * ss) / namnare));
        sida = (ss - lutning * st) / n;
        if (Math.abs(sida) > 5) return null;
    }

    // Var börjar kroppen? Gå framåt från dess mitt så länge det är föremål och inte skugga.
    let kropp = l / 2, tomt = 0;
    for (let t = kropp; t > -60 && tomt < 6; t -= 0.5) {
        if (bredd(t).foremal >= 1.5) { kropp = t; tomt = 0; } else tomt += 0.5;
    }
    // Nålen är 1-3 mm bred och kan se ut som en skugga, eller inte synas alls. Den riktiga
    // skuggan börjar vid spetsen och blir snabbt bred. Ligger den i linje med pilen sitter
    // spetsen alltså där bredden ökar. Annars sitter den där ändringen tar slut.
    let forst = kropp, bitstart = kropp, nos = true;
    for (let t = kropp - 0.5; forst - t <= 8; t -= 0.5) {
        const b = bredd(t).bredd;
        if (b > 3.5 && !nos) {
            forst = (bitstart - t <= 2 ? bitstart : t) - 1;     // skuggans kant är suddig
            break;
        }
        if (b <= 3.5) nos = false;
        if (b < 1) continue;
        if (forst - t > 2) bitstart = t;
        forst = t;
    }
    // Hur långt längs pilen ska spetsen flyttas? I sidled är modellen noggrannare.
    const langs = (a.x - pil.x) * rx + (a.y - pil.y) * ry + forst;
    return Math.abs(langs) < 30 ? { x: pil.x + rx * langs, y: pil.y + ry * langs } : null;
}

// --- 5. Var är lampan? ---
//
// Appen lär sig själv var lampan och kameran sitter. Den prövar många lägen och tar det
// där pilarna och deras skuggor förklarar så mycket som möjligt av det som ändrats.
// Ju fler pilar den har sett, desto säkrare blir svaret.
//
// minnen = [{ karta, antal }] från tidigare kast, start = det som gäller nu (eller null).
// Ger { lampa, fokus, sakerhet }, där lampa är null om pilarna inte har någon skugga.
export function larLjus(minnen, H, bredd, hojd, start) {
    const sida = Math.max(bredd, hojd);
    const grund = minnen.map(m => {
        const v = varden(m.karta);
        return { ...v, ...m, grovKropp: grovKarta(v.kropp), grovSkugga: grovKarta(v.skugga) };
    });
    // Det som beror på kameran räknas bara ut en gång för varje brännvidd.
    const sparat = new Map();
    const medKamera = fokus => {
        if (!sparat.has(fokus)) {
            const kamera = kameralage(H, bredd, hojd, fokus);
            sparat.set(fokus, { kamera, v: grund.map(g => ({ ...g, mojliga: mojliga(grovaSummor(g.grovKropp, kamera)) })) });
        }
        return sparat.get(fokus);
    };

    // Hur bra är ett läge? Andelen ändrade pixlar som pilarna och skuggorna täcker,
    // gånger hur väl formen stämmer.
    const prova = (fokus, lampa) => {
        const { kamera, v } = medKamera(fokus);
        let summa = 0;
        for (const m of v) {
            const pilar = hittaPilar(m.karta, kamera, lampa, m.antal, m);
            const tackt = new Uint8Array(N * N);
            for (const p of pilar) markera(tackt, p, lampa ? [kamera, lampa] : [kamera]);
            let alla = 0, med = 0;
            for (let i = 0; i < tackt.length; i += 3) if (andrad(m.karta[i])) {
                alla++;
                med += tackt[i];
            }
            summa += pilar.reduce((s, p) => s + p.sakerhet, 0) / m.antal * med / (alla || 1);
        }
        return { fokus, lampa, sakerhet: summa / v.length };
    };

    // Grovt: många lampor och två brännvidder.
    const provade = [];
    for (const f of [0.58, 0.68]) {
        const { kamera, v } = medKamera(f * sida);
        for (const lampa of LAMPOR) {
            // Sitter lampan bakom kameran ligger skuggan gömd bakom pilen. Då går det inte
            // att skilja dem åt, och samma pixlar skulle räknas två gånger.
            if (Math.hypot(lampa.x / lampa.z - kamera.x / kamera.z, lampa.y / lampa.z - kamera.y / kamera.z) < 0.3) continue;
            let summa = 0;
            for (const m of v) {
                const { urval, kropp } = m.mojliga, skugga = grovaSummor(m.grovSkugga, lampa, urval);
                let bast = 0;
                for (let n = 0; n < urval.length; n++) {
                    if (kropp[n] + skugga[n] <= bast) continue;
                    bast = Math.max(bast, vagSamman(kropp[n], skugga[n], GROV_FULL) - GROVT_PRIS[urval[n] % LUTNINGAR.length]);
                }
                summa += bast;
            }
            provade.push({ fokus: f * sida, lampa, summa });
        }
    }
    provade.sort((a, b) => b.summa - a.summa);

    // Fint: titta noga på de bästa, och på det som gällde förut. Justera sedan vinnaren.
    const forslag = [...provade.slice(0, 24), { fokus: 0.63 * sida, lampa: null }, ...(start ? [start] : [])];
    let bast = forslag.map(p => prova(p.fokus, p.lampa)).sort((a, b) => b.sakerhet - a.sakerhet)[0];
    if (bast.lampa) for (const steg of [1, 1, 0.5]) for (const [dx, dy, dz, df] of LJUSSTEG) {
        // dz flyttar lampan närmare eller längre bort i samma riktning.
        const { lampa: l, fokus } = bast, k = 1 + dz * steg;
        const ny = prova(fokus * (1 + df * steg), { x: (l.x + dx * l.z * steg) * k, y: (l.y + dy * l.z * steg) * k, z: l.z * k });
        if (ny.sakerhet > bast.sakerhet) bast = ny;
    }
    return bast;
}

const LAMPOR = [];
for (const z of [500, 800, 1300, 2200]) for (let x = -5; x <= 5; x++) for (let y = -2; y <= 6; y++) {
    LAMPOR.push({ x: x * 0.2 * z, y: y * 0.2 * z, z });
}
const LJUSSTEG = [1, -1].flatMap(t => [
    [t * 0.08, 0, 0, 0], [0, t * 0.08, 0, 0], [0, 0, t * 0.3, 0], [0, 0, 0, t * 0.08],
]);
