// Bildbehandlingen: hittar nya pilar genom att jämföra tavlan före och efter ett kast.
//
// Allt räknas på en "rak" bild av tavlan, som om kameran satt mitt framför.
// Då är en pixel alltid en halv mm, oavsett var mobilen sitter.
// Filen använder inget från webbläsaren, så den kan testas med node.

import { VIKTER, START, STEG, SIDOR } from "./pilform.js";

const HALV = 230;               // den raka bilden visar 230 mm åt varje håll från bullseye
const PX = 2;                   // pixlar per mm
export const N = 2 * HALV * PX; // bildens sida i pixlar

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

// --- 2. Vad har ändrats? ---

const RADIE = 212;      // bara själva tavlan jämförs, i mm. Väggen bakom ändrar sig med ljuset.
const GRANS = 22;       // så mycket (av 255) måste en färg ändras för att räknas

const SVART = 60;
const OKAND = 6;

const paTavlan = (x, y) => (x - N / 2) ** 2 + (y - N / 2) ** 2 <= (RADIE * PX) ** 2;

// Ger en karta med en kod för varje pixel:
//   0 = oförändrad, 1 = skugga eller mörkt föremål, 2 = föremål
//   3, 4, 5 = samma sak, men där tavlan är svart (där syns en skugga sämre)
//   6 = vet inte: utanför tavlan, eller gömt bakom en pil som redan satt där
// tidigare är kartan över pilarna som redan satt där.
export function jamfor(fore, efter, tidigare) {
    const ljus = ljusandring(fore, efter);
    const karta = new Uint8Array(N * N).fill(OKAND);

    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
        const j = (y * N + x) * 3;
        if (!paTavlan(x, y) || efter[j] + efter[j + 1] + efter[j + 2] === 0) continue;
        const svart = fore[j] < SVART && fore[j + 1] < SVART && fore[j + 2] < SVART ? 3 : 0;
        karta[y * N + x] = tidigare && andrad(tidigare[y * N + x]) ? OKAND : svart;
        // De flesta pixlar är nästan oförändrade. Sålla bort dem direkt.
        if (Math.abs(efter[j] - fore[j]) < GRANS * 0.6
            && Math.abs(efter[j + 1] - fore[j + 1]) < GRANS * 0.6
            && Math.abs(efter[j + 2] - fore[j + 2]) < GRANS * 0.6) continue;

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
        karta[y * N + x] = svart + (ljusare < 10 && (hog === 0 || hog - lag < 0.2) ? 1 : 2);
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

    // Räkna hur ofta varje kvot förekommer (ett histogram). Då går medianen fort att hitta.
    const FACK = 256, G = L * 3;                        // kvoterna 0-4, i steg om 1/64
    const rutor = new Uint16Array(R * R * G * FACK), hela = new Uint32Array(G * FACK);
    for (let y = 2; y < N; y += 4) for (let x = 2; x < N; x += 4) {
        const j = (y * N + x) * 3;
        if (!paTavlan(x, y) || efter[j] + efter[j + 1] + efter[j + 2] === 0) continue;
        const ruta = Math.floor(y / sida) * R + Math.floor(x / sida);
        for (let k = 0; k < 3; k++) {
            const v = fore[j + k];
            if (v < 8 || v > 251) continue;
            const i = Math.round(niva[v]) * 3 + k, fack = Math.min(FACK - 1, efter[j + k] / v * 64 | 0);
            rutor[(ruta * G + i) * FACK + fack]++;
            hela[i * FACK + fack]++;
        }
    }
    const median = (lista, i) => {
        const fack = lista.subarray(i * FACK, (i + 1) * FACK), antal = fack.reduce((a, b) => a + b, 0);
        if (!antal) return { antal, varde: 1 };
        let f = 0, summa = 0;
        while (summa + fack[f] < antal / 2) summa += fack[f++];
        return { antal, varde: (f + (antal / 2 - summa) / fack[f]) / 64 };
    };
    const allman = Array.from({ length: G }, (_, i) => median(hela, i).varde);
    const kvot = Float32Array.from({ length: R * R * G }, (_, i) => {
        const a = allman[i % G], { antal, varde } = median(rutor, i);
        return antal < 60 ? a : Math.min(a * 1.3, Math.max(a * 0.77, varde));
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

const andrad = kod => kod % 3 > 0;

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

// --- 3. Var sitter spetsarna? ---
//
// Vi känner till pilens form. För en tänkt pil kan vi därför räkna ut vilka pixlar som
// borde ha ändrats: dels där kameran ser pilen, dels där skuggan faller. Lampan fungerar
// som en andra kamera, eftersom skuggan är pilen "sedd" från lampan. Sedan prövar vi
// många tänkta pilar och tar den som stämmer bäst med det som faktiskt ändrats.
//
// Pilen och skuggan möts alltid i spetsen. Därför går det att räkna ut var spetsen sitter
// även när en annan pils fjäder skymmer den.

// Kamerans läge i mm: x och y på tavlan, z rakt ut från den. Homografin innehåller både
// läget och brännvidden (fokus, i pixlar), om man antar att bilden är centrerad.
export function kameralage(H, bredd, hojd) {
    const cx = bredd / 2, cy = hojd / 2;
    const [a, b, c, d, e, f, g, h] = H;
    // Kolumnerna i homografin, räknat från bildens mitt.
    const k1 = [a - cx * g, d - cy * g, g], k2 = [b - cx * h, e - cy * h, h], k3 = [c - cx, f - cy, 1];

    // x- och y-axeln på tavlan är vinkelräta och lika långa. Det avslöjar brännvidden.
    const p1 = k1[0] * k2[0] + k1[1] * k2[1], q1 = -k1[2] * k2[2];
    const p2 = k1[0] ** 2 + k1[1] ** 2 - k2[0] ** 2 - k2[1] ** 2, q2 = k2[2] ** 2 - k1[2] ** 2;
    const u = (p1 * q1 + p2 * q2) / (p1 * p1 + p2 * p2);        // 1 / brännvidd²
    const sida = Math.max(bredd, hojd);
    const fokus = u > 0 ? Math.min(1.2 * sida, Math.max(0.35 * sida, 1 / Math.sqrt(u))) : 0.73 * sida;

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

// Provpunkter på och strax utanför pilen: höjd längs pilen från tavlan (h) och mm åt sidan
// (w). PROV är till finjusteringen, GLES är färre punkter till de första varven.
const RADER = VIKTER[0][0].length / SIDOR.length;
const lagProv = (ds, sidor) => {
    const h = [], w = [], kolumn = [];
    for (let i = START + ds / 2; i < START + STEG * RADER; i += ds) h.push(i);
    for (const sida of sidor) for (const v of sida ? [sida, -sida] : [0]) {
        w.push(v);
        kolumn.push(SIDOR.findLastIndex(b => sida >= b));
    }
    // Hur mycket tyder varje kod på att det är en pil (öga 0) eller en skugga (öga 1)?
    const yta = ds * (sidor.at(-1) * 2 / (sidor.length * 2 - 1)) / 4;   // så många mm² som punkten står för
    const vikt = [0, 1].map(oga => Float32Array.from({ length: RADER * w.length * 7 }, (_, n) => {
        const kod = n % 7, i = (n / 7) | 0, rad = (i / w.length) | 0;
        return kod === OKAND ? 0 : VIKTER[oga][kod][rad * SIDOR.length + kolumn[i % w.length]] / 10 * yta;
    }));
    return { h, w, vikt };
};
const PROV = lagProv(2, [0, 1, 2, 3, 4, 5, 6, 8, 11, 14, 17]);
const GLES = lagProv(6, [0, 2, 4, 7, 12]);

// Var hamnar punkten s mm upp på pilen, sedd från oga (kameran eller lampan)?
// pil = { x, y, lx, ly, djup }: spetsen i mm, hur mycket pilen lutar per mm ut från tavlan,
// och hur mycket djupare än vanligt den sitter. En pil som sitter djupt ser ut att ha en
// kortare nål, och utan djupet skulle spetsen hamna flera mm fel.
export function projicera(pil, oga, s) {
    const h = s / Math.sqrt(1 + pil.lx ** 2 + pil.ly ** 2);
    const x = pil.x + pil.lx * h, y = pil.y + pil.ly * h, k = h / (oga.z - h);
    return { x: x + (x - oga.x) * k, y: y + (y - oga.y) * k };
}

const NARA = 9;                 // mm. Här är det alltid nål.
const VANLIG_LANGD = 0.35;      // så långt sträcker sig bilden av en pil, per mm pil

// Hur mycket tyder kartan på att den tänkta pilen (eller dess skugga) finns där?
// Varje provpunkt bidrar med logaritmen av hur mycket troligare det vi ser är med en pil
// än utan. Positivt talar för, negativt emot.
// Med dold = kameran räknas inte det som pilen själv skymmer. Annars skulle samma pixlar kunna
// räknas två gånger, både som pil och som skugga.
function stod(karta, pil, oga, prov, oganr, dold) {
    const bort = projicera(pil, oga, 70);
    let rx = bort.x - pil.x, ry = bort.y - pil.y;
    const l = Math.hypot(rx, ry) || 1;
    rx /= l; ry /= l;
    let kx = 0, ky = 0, skala = 0;                  // pilens riktning sedd från kameran
    if (dold) {
        const p = projicera(pil, dold, 100), langd = Math.hypot(p.x - pil.x, p.y - pil.y) || 1;
        kx = (p.x - pil.x) / langd; ky = (p.y - pil.y) / langd; skala = 100 / langd;
    }
    const sx = (pil.x + HALV) * PX + 0.5, sy = (HALV - pil.y) * PX + 0.5;
    let summa = 0;
    const { h, w, vikt: allaVikter } = prov, W = w.length, vikt = allaVikter[oganr], djup = pil.djup;
    for (let n = 0; n < h.length; n++) {
        // Närmast tavlan är det alltid nål. Längre upp beror det på djupet vilken del det är.
        const rad = ((h[n] < NARA ? h[n] : Math.max(NARA, h[n] + djup)) - START) / STEG | 0;
        if (rad >= RADER) break;
        const p = projicera(pil, oga, h[n]);
        const px = (p.x + HALV) * PX + 0.5, py = (HALV - p.y) * PX + 0.5;
        for (let i = 0; i < W; i++) {
            const x = (px - ry * w[i] * PX) | 0, y = (py - rx * w[i] * PX) | 0;
            if (x <= 0 || y <= 0 || x >= N || y >= N) continue;
            if (dold) {
                const dx = (x - sx) / PX, dy = (sy - y) / PX;
                const s = (dx * kx + dy * ky) * skala, sida = Math.abs(dx * ky - dy * kx);
                if (s > 0 && s + djup < 160 && sida < (s + djup < 27 ? 2 : s + djup < 100 ? 5 : 15)) continue;
            }
            summa += vikt[(rad * W + i) * 7 + karta[y * N + x]];
        }
    }
    // Pekar pilen mot ögat ser den kort ut. Då ligger provpunkterna tätt och ska väga mindre.
    return summa * l / 70 / VANLIG_LANGD;
}

// Pilar brukar sitta ganska rakt, med fjädern lite uppåt. Stor lutning kostar poäng.
const lutningspris = pil => {
    const l = Math.hypot(pil.lx + 0.03, pil.ly - 0.1);
    return l < 0.3 ? 400 * l * l : 36 + 240 * (l - 0.3);
};
const DJUPPRIS = 0.4;
const betygsatt = (karta, pil, kamera, lampa, prov) => stod(karta, pil, kamera, prov, 0)
    + (lampa ? stod(karta, pil, lampa, prov, 1, kamera) : 0) - lutningspris(pil) - DJUPPRIS * pil.djup ** 2;

// --- Grov sökning: en spets var fjärde mm över hela tavlan, med 25 olika lutningar ---

const LUTNINGAR = [-0.28, -0.16, -0.04, 0.08, 0.2].flatMap(lx => [-0.08, 0.04, 0.16, 0.3, 0.48].map(ly => ({ lx, ly })));
const RUTNAT = [];
for (let y = -200; y <= 200; y += 4) for (let x = -200; x <= 200; x += 4) {
    if (x * x + y * y <= 200 * 200) RUTNAT.push({ x, y });
}
// Pilens delar: [från mm, till mm, halv bredd i mm] för nål, kropp, skaft och fjäder.
const DELAR = [[3, 27, 1], [27, 81, 3], [81, 111, 2], [111, 162, 9]];
const GROVA = [];
for (let s = 6; s < 162; s += 7) GROVA.push({ s, del: DELAR.findIndex(d => s < d[1]) });

// En suddig karta (2 mm per ruta) för varje del: så mycket tyder området på just den delen.
const M = N / 4;
function delkartor(karta, oga) {
    // Räkna först hur många pixlar av varje kod det finns i varje ruta.
    const antal = new Uint8Array(M * M * 7);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) antal[((y >> 2) * M + (x >> 2)) * 7 + karta[y * N + x]]++;
    return DELAR.map(([fran, till, halv]) => {
        const snitt = Array.from({ length: 6 }, (_, kod) => {
            let summa = 0, n = 0;
            VIKTER[oga][kod].forEach((v, i) => {
                const s = START + Math.floor(i / SIDOR.length) * STEG;
                if (s >= fran && s < till && SIDOR[i % SIDOR.length] <= halv) { summa += v / 10; n++; }
            });
            return summa / n * halv * 2 * 7 / 4 / 16;
        });
        const ut = new Float32Array(M * M);
        for (let i = 0; i < M * M; i++) {
            let summa = 0;
            for (let kod = 0; kod < 6; kod++) summa += snitt[kod] * antal[i * 7 + kod];
            ut[i] = summa;
        }
        const r = Math.round(halv / 2);
        return r ? sudda(sudda(ut, r, 1, M), r, M, 1) : ut;
    });
}
// Medelvärde av 2 * r + 1 rutor i en riktning.
function sudda(fran, r, steg, rad) {
    const ut = new Float32Array(M * M);
    for (let n = 0; n < M; n++) {
        let summa = 0;
        for (let i = -r; i < M; i++) {
            if (i + r < M) summa += fran[n * rad + (i + r) * steg];
            if (i - r - 1 >= 0) summa -= fran[n * rad + (i - r - 1) * steg];
            if (i >= 0) ut[n * rad + i * steg] = summa / (2 * r + 1);
        }
    }
    return ut;
}

// Summan för varje läge och lutning, sedd från ett öga. Ordning: läge för läge.
// Bara numren i urval räknas ut.
function grovaSummor(delar, oga, urval) {
    const A = LUTNINGAR.length, G = GROVA.length, p = new Float64Array(A * G * 3);
    LUTNINGAR.forEach((l, a) => GROVA.forEach(({ s }, g) => {
        const h = s / Math.sqrt(1 + l.lx ** 2 + l.ly ** 2), k = h / (oga.z - h);
        p.set([(1 + k) / 2, (l.lx * h * (1 + k) - oga.x * k + HALV) / 2, (HALV - l.ly * h * (1 + k) + oga.y * k) / 2], (a * G + g) * 3);
    }));
    const antal = urval.length, ut = new Float32Array(antal);
    const karta = GROVA.map(g => delar[g.del]);
    for (let n = 0; n < antal; n++) {
        const j = urval[n], { x, y } = RUTNAT[(j / A) | 0];
        let summa = 0, i = (j % A) * G * 3;
        for (let g = 0; g < G; g++, i += 3) {
            const px = (x * p[i] + p[i + 1]) | 0, py = (p[i + 2] - y * p[i]) | 0;
            if (px >= 0 && py >= 0 && px < M && py < M) summa += karta[g][py * M + px];
        }
        // Samma vägning som i stod: hur lång ser pilen ut härifrån?
        const l = LUTNINGAR[j % A];
        ut[n] = summa * Math.hypot(l.lx + (x - oga.x) / oga.z, l.ly + (y - oga.y) / oga.z) / VANLIG_LANGD;
    }
    return ut;
}
const GROVT_PRIS = LUTNINGAR.map(lutningspris);

// Lägger ihop pil och skugga. Pekar de åt samma håll ligger de på varandra, och då räknas
// bara den ena.
function ihop(kropp, skugga, r, a, kamera, lampa) {
    let summa = kropp + skugga - GROVT_PRIS[a];
    if (lampa && skugga > 0) {
        const { x, y } = RUTNAT[r], { lx, ly } = LUTNINGAR[a];
        const kx = lx * kamera.z + x - kamera.x, ky = ly * kamera.z + y - kamera.y;
        const sx = lx * lampa.z + x - lampa.x, sy = ly * lampa.z + y - lampa.y;
        const cos = (kx * sx + ky * sy) / Math.hypot(kx, ky) / Math.hypot(sx, sy);
        if (cos > 0.9) summa -= Math.min(1, (cos - 0.9) / 0.08) * skugga;
    }
    return summa;
}

// De lägen där kameran ser något som kan vara en pil. En helt skymd pil ger summan 0.
function mojliga(karta, kamera) {
    // Spetsen sitter alltid nära något som har ändrats, eller nära en pil som skymmer den.
    // Dela in tavlan i 8 mm-rutor och hoppa över alla lägen långt från sådana rutor.
    const RUTA = 8 * PX, sida = Math.ceil(N / RUTA), traffar = new Uint16Array(sida * sida);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const kod = karta[y * N + x];
        if (andrad(kod) || (kod === OKAND && paTavlan(x, y))) traffar[((y / RUTA) | 0) * sida + ((x / RUTA) | 0)]++;
    }
    const nara = RUTNAT.map(({ x, y }) => {
        const cx = ((x + HALV) * PX / RUTA) | 0, cy = ((HALV - y) * PX / RUTA) | 0;
        for (let b = cy - 2; b <= cy + 2; b++) for (let a = cx - 2; a <= cx + 2; a++) {
            if (a >= 0 && b >= 0 && a < sida && b < sida && traffar[b * sida + a] > 8) return true;
        }
        return false;
    });
    const alla = [], A = LUTNINGAR.length;
    nara.forEach((ja, r) => { if (ja) for (let a = 0; a < A; a++) alla.push(r * A + a); });
    const summor = grovaSummor(delkartor(karta, 0), kamera, alla), urval = [], kropp = [];
    alla.forEach((j, n) => {
        if (summor[n] > 60) { urval.push(j); kropp.push(summor[n]); }
    });
    return { urval, kropp };
}

// Hittar den tänkta pil som stämmer bäst. lampa är null om det inte finns någon skugga.
function bastaPil(karta, kamera, lampa, forsta) {
    const { urval, kropp } = forsta?.mojliga ?? mojliga(karta, kamera);
    const skugga = lampa && grovaSummor(forsta?.skuggdelar ?? delkartor(karta, 1), lampa, urval);
    const kandidater = urval.map((j, n) => {
        const a = j % LUTNINGAR.length;
        const r = (j / LUTNINGAR.length) | 0;
        return { r, a, summa: ihop(kropp[n], lampa ? skugga[n] : 0, r, a, kamera, lampa) };
    }).sort((a, b) => b.summa - a.summa);

    // Fint: finjustera de bästa kandidaterna, en från varje del av tavlan. Först med få
    // provpunkter, sedan de allra bästa med många.
    const utvalda = [];
    for (const { r, a } of kandidater) {
        const k = { ...RUTNAT[r], ...LUTNINGAR[a], djup: 0 };
        if (utvalda.every(u => Math.hypot(u.x - k.x, u.y - k.y) > 9)) utvalda.push(k);
        if (utvalda.length === (forsta ? 5 : 10)) break;
    }
    const basta = utvalda.map(k => finjustera(karta, k, kamera, lampa, GLES, 1)).sort((a, b) => b.poang - a.poang);
    if (forsta) return basta[0];
    return basta.slice(0, 3).map(k => finjustera(karta, k, kamera, lampa, PROV, 0.6)).sort((a, b) => b.poang - a.poang)[0];
}

// Flyttar och lutar pilen i allt mindre steg så länge det blir bättre.
function finjustera(karta, start, kamera, lampa, prov, forstaSteg) {
    let pil = start, poang = betygsatt(karta, pil, kamera, lampa, prov);
    for (let steg = forstaSteg; steg > 0.1; steg *= 0.6) {
        for (let varv = 0, battre = true; battre && varv < 8; varv++) {
            battre = false;
            for (const [dx, dy, dlx, dly, dd = 0] of RIKTNINGAR) {
                const ny = {
                    x: pil.x + dx * steg * 3, y: pil.y + dy * steg * 3,
                    lx: pil.lx + dlx * steg * 0.08, ly: pil.ly + dly * steg * 0.08,
                    djup: pil.djup + dd * steg * 5,
                };
                if (Math.abs(ny.djup) > 12) continue;
                const b = betygsatt(karta, ny, kamera, lampa, prov);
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
    // Djupare eller grundare, ensamt eller tillsammans med lutningen.
    [0, 0, 0, 0, t], [0, 0, t / 2, 0, t], [0, 0, -t / 2, 0, t], [0, 0, 0, t / 2, t], [0, 0, 0, -t / 2, t],
]);

// Det som en pil och dess skugga täcker blir "vet inte", så att det inte räknas till nästa pil.
function gom(karta, pil, ogon) {
    for (const oga of ogon) for (let s = 0; s < 168; s += 0.5) {
        const p = projicera(pil, oga, s), q = projicera(pil, oga, s + 1);
        const l = Math.hypot(q.x - p.x, q.y - p.y) || 1, rx = (q.x - p.x) / l, ry = (q.y - p.y) / l;
        const plats = s + pil.djup, bredd = plats < 27 ? 2.5 : plats < 105 ? 6 : 21;
        for (let b = -bredd; b <= bredd; b += 0.5) {
            const x = Math.round((p.x - ry * b + HALV) * PX), y = Math.round((HALV - p.y - rx * b) * PX);
            if (x >= 0 && y >= 0 && x < N && y < N) karta[y * N + x] = OKAND;
        }
    }
}

// Hittar upp till max nya pilar. Varje pil får sakerhet (0-1) och skymd, som är sant om
// något är i vägen för spetsen.
export function hittaPilar(karta, kamera, lampa, max) {
    const ogon = lampa ? [kamera, lampa] : [kamera];
    const utan = (pilar, pil) => {                  // kartan utan det som de andra pilarna täcker
        const k = karta.slice();
        for (const p of pilar) if (p !== pil) gom(k, p, ogon);
        return k;
    };
    let pilar = [], rest = karta;
    while (pilar.length < max) {
        const pil = bastaPil(rest, kamera, lampa);
        if (!pil || pil.poang < (pilar.length ? MINST_FLER : MINST)) break;
        pilar.push(pil);
        rest = utan(pilar);
        if (andradYta(rest) < 1500) break;          // allt är förklarat
    }
    // Finjustera varje pil igen när vi vet var de andra sitter.
    if (pilar.length > 1) pilar = pilar.map(pil => finjustera(utan(pilar, pil), pil, kamera, lampa, PROV, 0.6));
    return pilar.map(pil => {
        const k = pilar.length > 1 ? utan(pilar, pil) : karta;
        let dolt = 0;
        for (let s = 0; s < 27; s++) {
            const p = projicera(pil, kamera, s);
            if (k[Math.round((HALV - p.y) * PX) * N + Math.round((p.x + HALV) * PX)] === OKAND) dolt++;
        }
        return { ...pil, sakerhet: Math.min(1, pil.poang / ogon.length / NORMALT), skymd: dolt > 13 };
    });
}
// Hur stor del (0-1) av ändringen hör till pilarna? En hand lämnar mycket oförklarat.
export function forklarat(karta, pilar, kamera, lampa) {
    const rest = karta.slice();
    for (const pil of pilar) gom(rest, pil, lampa ? [kamera, lampa] : [kamera]);
    return 1 - andradYta(rest) / Math.max(1, andradYta(karta));
}

// Hur stor del av föremålen (inte skuggorna) i kartan förklarar pilarna? En mjuk skugga som råkar
// falla på tavlan samtidigt som pilen spelar då ingen roll.
export function forklaradeForemal(karta, pilar, kamera, lampa) {
    const rest = karta.slice();
    for (const pil of pilar) gom(rest, pil, lampa ? [kamera, lampa] : [kamera]);
    return 1 - foremal(rest) / Math.max(1, foremal(karta));
}

// Bara den del av kartan som hör till pilen. Resten blir 0.
export function pilensDel(karta, pil, kamera, lampa) {
    const rest = karta.slice();
    gom(rest, pil, lampa ? [kamera, lampa] : [kamera]);
    return karta.map((kod, i) => (rest[i] === kod ? 0 : kod));
}

// Så många pixlar har fått ett föremål framför sig. En ren skugga ger nästan inga.
export function foremal(karta) {
    let antal = 0;
    for (const kod of karta) if (kod % 3 === 2) antal++;
    return antal;
}

// --- Pilar utanför poängytan ---
//
// En pil i den svarta kanten syns mest framför väggen, utanför den raka bilden. Därför
// finns en större och grövre bild av tavlan och det närmaste runt om: 2 mm per pixel.
const RUNT = 300, RM = RUNT / 2 * 2;                    // 300 pixlar, alltså 300 mm åt varje håll

export function rataRunt({ width: b, height: h, data }, H) {
    const ut = new Uint8Array(RUNT * RUNT);
    for (let y = 0; y < RUNT; y++) for (let x = 0; x < RUNT; x++) {
        const X = x * 2 - RM, Y = RM - y * 2, d = H[6] * X + H[7] * Y + 1;
        const u = (H[0] * X + H[1] * Y + H[2]) / d | 0, v = (H[3] * X + H[4] * Y + H[5]) / d | 0;
        if (!(u >= 1 && v >= 1 && u < b - 1 && v < h - 1)) continue;
        let summa = 0;                                  // medelvärdet av 3 x 3 pixlar, bara grönt
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) summa += data[((v + dy) * b + u + dx) * 4 + 1];
        ut[y * RUNT + x] = Math.max(1, summa / 9);
    }
    return ut;
}

// Skiljer pixel i, även om bilderna ligger ett par mm fel mot varandra?
export function skiljerRunt(fore, efter, i) {
    if (!fore[i] || !efter[i] || Math.abs(efter[i] - fore[i]) < 25) return false;
    let min = 255, max = 0;
    for (let y = -RUNT; y <= RUNT; y += RUNT) for (let x = -1; x <= 1; x++) {
        const g = fore[i + y + x];
        if (!g) continue;
        min = Math.min(min, g);
        max = Math.max(max, g);
    }
    return efter[i] < min - 25 || efter[i] > max + 25;
}

// Har det kommit något som ser ut som en pil i den svarta kanten? Det ska vara lagom stort,
// avlångt, börja vid tavlan och peka åt det håll som en pil gör, sedd från kameran. Det sista
// skiljer pilen från remmar, sladdar och skuggor. Ger { x, y, pixlar } eller null.
export function pilUtanfor(fore, efter, kamera) {
    const mark = new Uint8Array(RUNT * RUNT);
    for (let y = 3; y < RUNT - 3; y++) for (let x = 3; x < RUNT - 3; x++) {
        const r = Math.hypot(x * 2 - RM, RM - y * 2), i = y * RUNT + x;
        if (r > 172 && skiljerRunt(fore, efter, i)) mark[i] = 1;
    }
    const flackar = [];
    for (let i = 0; i < mark.length; i++) if (mark[i] === 1) {
        const del = [i];                                // samla ihop allt som sitter ihop (lucka: 2 pixlar)
        mark[i] = 2;
        for (const j of del) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
            const k = j + dy * RUNT + dx;
            if (mark[k] === 1) { mark[k] = 2; del.push(k); }
        }
        if (del.length > 1600) return null;             // en hand, eller en person bredvid tavlan
        if (del.length > 60) flackar.push(del);         // mindre fläckar är brus
    }
    if (flackar.length > 4) return null;                // ljuset har ändrats
    for (const flack of flackar) {
        // En skugga gör aldrig något ljusare. Det gör metallen i en pil framför den svarta kanten.
        if (flack.filter(i => efter[i] > fore[i]).length < flack.length * 0.2) continue;
        const spets = liknarPil(flack, kamera);
        if (spets) return { ...spets, pixlar: flack };
    }
    return null;
}

// Ger spetsen om fläcken ser ut som en pil, annars null.
function liknarPil(flack, kamera) {
    const punkter = flack.map(i => ({ x: i % RUNT * 2 - RM, y: RM - (i / RUNT | 0) * 2 }));
    let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (const p of punkter) { mx += p.x / punkter.length; my += p.y / punkter.length; }
    for (const p of punkter) {
        xx += (p.x - mx) ** 2 / punkter.length;
        yy += (p.y - my) ** 2 / punkter.length;
        xy += (p.x - mx) * (p.y - my) / punkter.length;
    }
    const rot = Math.hypot((xx - yy) / 2, xy);
    const langd = 4 * Math.sqrt((xx + yy) / 2 + rot), bredd = 4 * Math.sqrt(Math.max(0, (xx + yy) / 2 - rot));
    if (langd < 45 || langd > 300 || langd < bredd * 1.8) return null;

    // Spetsen är den ände som ligger närmast tavlan, sett längs pilens riktning.
    const bort = projicera({ x: mx, y: my, lx: 0, ly: 0, djup: 0 }, kamera, 100);
    const h = Math.hypot(bort.x - mx, bort.y - my), rx = (bort.x - mx) / h, ry = (bort.y - my) / h;
    const vinkel = Math.atan2(2 * xy, xx - yy) / 2;
    if (Math.abs(Math.cos(vinkel) * rx + Math.sin(vinkel) * ry) < 0.8) return null;     // mer än 37 grader fel
    let spets = punkter[0];
    for (const p of punkter) if (p.x * rx + p.y * ry < spets.x * rx + spets.y * ry) spets = p;
    const r = Math.hypot(spets.x, spets.y);
    if (r > 235) return null;                           // den sitter inte i tavlan
    const k = Math.max(1, 176 / r);
    return { x: spets.x * k, y: spets.y * k };
}

const MINST = 350;              // lägre poäng än så är nog ingen pil
const MINST_FLER = 800;         // två pilar på en gång är ovanligt, så det måste synas tydligt
const NORMALT = 900;            // så mycket brukar en pil som syns bra ge per öga

// --- 4. Var är lampan? ---
//
// Appen lär sig själv var lampan sitter. Den prövar många lägen och tar det där pilarna och
// deras skuggor stämmer bäst med det som ändrats. Fler pilar ger ett säkrare svar.
//
// minnen = [{ karta, antal }] från tidigare kast, start = lampan som gäller nu (eller null).
// Ger { lampa, sakerhet }, där lampa är null om pilarna inte har någon skugga.
export function larLjus(minnen, H, bredd, hojd, start) {
    const kamera = kameralage(H, bredd, hojd);
    const v = minnen.map(({ karta }) => ({
        karta, skuggdelar: delkartor(karta, 1), mojliga: mojliga(karta, kamera),
    }));
    const poangsatt = (pilar, lampa) => pilar.reduce((s, p) => s + (p?.poang ?? 0), 0) - v.length * avstandspris(lampa);

    // Grovt: många lampor.
    const provade = [];
    for (const lampa of LAMPOR) {
        // Sitter lampan bakom kameran ligger skuggan gömd bakom pilen. Då går det inte
        // att skilja dem åt, och samma pixlar skulle räknas två gånger.
        if (Math.hypot(lampa.x / lampa.z - kamera.x / kamera.z, lampa.y / lampa.z - kamera.y / kamera.z) < 0.3) continue;
        let summa = 0;
        for (const m of v) {
            const { urval, kropp } = m.mojliga, skugga = grovaSummor(m.skuggdelar, lampa, urval);
            let bast = 0;
            for (let n = 0; n < urval.length; n++) {
                if (kropp[n] + skugga[n] <= bast) continue;
                const a = urval[n] % LUTNINGAR.length, r = (urval[n] / LUTNINGAR.length) | 0;
                bast = Math.max(bast, ihop(kropp[n], skugga[n], r, a, kamera, lampa));
            }
            summa += bast - avstandspris(lampa);
        }
        provade.push({ lampa, summa });
    }
    provade.sort((a, b) => b.summa - a.summa);

    // Fint: titta noga på de bästa, och på det som gällde förut. Justera sedan vinnaren.
    const prova = lampa => {
        const pilar = v.map(m => bastaPil(m.karta, kamera, lampa, m));
        return { lampa, pilar, poang: poangsatt(pilar, lampa) };
    };
    const forslag = [...provade.slice(0, 12).map(p => p.lampa), null, ...(start ? [start] : [])];
    let bast = forslag.map(prova).sort((a, b) => b.poang - a.poang)[0];
    if (bast.lampa) for (const steg of [1, 1, 0.5, 0.25]) for (const [dx, dy, dz] of LJUSSTEG) {
        // dz flyttar lampan närmare eller längre bort i samma riktning.
        const l = bast.lampa, k = 1 + dz * steg;
        const lampa = { x: (l.x + dx * l.z * steg) * k, y: (l.y + dy * l.z * steg) * k, z: l.z * k };
        const pilar = bast.pilar.map((p, i) => p && finjustera(v[i].karta, p, kamera, lampa, GLES, 0.5));
        const poang = poangsatt(pilar, lampa);
        if (poang > bast.poang) bast = { lampa, pilar, poang };
    }
    return { lampa: bast.lampa, sakerhet: Math.min(1, bast.poang / v.length / (bast.lampa ? 2 : 1) / NORMALT) };
}

// Hur långt bort lampan är syns dåligt på skuggorna. Gissa på ungefär 1,2 meter om de inte
// tydligt säger något annat.
const avstandspris = lampa => lampa ? 60 * Math.log(lampa.z / 1200) ** 2 : 0;

const LAMPOR = [];
for (const z of [600, 1000, 1700]) for (let x = -5; x <= 5; x++) for (let y = -2; y <= 6; y++) {
    LAMPOR.push({ x: x * 0.2 * z, y: y * 0.2 * z, z });
}
const LJUSSTEG = [1, -1].flatMap(t => [[t * 0.08, 0, 0], [0, t * 0.08, 0], [0, 0, t * 0.3]]);
