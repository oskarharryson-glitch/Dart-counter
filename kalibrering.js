// Finjusterar kalibreringen. Fyra punkter satta med fingret blir lätt några mm fel. Därför
// letar vi upp tavlans trådar och ringar i bilden och flyttar kalibreringen så att den passar.
//
// Filen använder inget från webbläsaren, så den kan testas med node.

import { radier } from "./poang.js";
import { losEkvationer } from "./homografi.js";

// Kanterna vi letar efter: en punkt på tavlan, riktningen tvärs över kanten (nx, ny) och
// vad som skiljer sidorna åt: ljusstyrka mellan två fält, färg vid ringarnas ytterkanter.
const KANTER = [];
for (let i = 0; i < 20; i++) {
    const v = (9 + i * 18) * Math.PI / 180, sin = Math.sin(v), cos = Math.cos(v);
    for (const r of [32, 42, 52, 62, 72, 82, 92, 114, 124, 134, 144, 154]) {
        // Vartannat fält är svart, med början på 20. Efter tråd nummer 0 kommer ett vitt.
        KANTER.push({ x: r * sin, y: r * cos, nx: cos, ny: -sin, farg: false, tecken: i % 2 ? -1 : 1, bredd: r * 0.13 });
    }
}
for (const r of [radier.yttreBull, radier.trippelYttre, radier.dubbelYttre]) {
    for (let i = 0; i < 100; i++) {
        if (i % 5 === 0) continue;                                      // där är trådarna
        const v = (9 + i * 3.6) * Math.PI / 180, sin = Math.sin(v), cos = Math.cos(v);
        KANTER.push({ x: r * sin, y: r * cos, nx: sin, ny: cos, farg: true, tecken: -1, bredd: r < 20 ? 6 : 14 });
    }
}

// Ringarnas innerkanter sitter lite olika på olika tavlor. Mät var de är på den här.
// Ger { trippelInre, dubbelInre } i mm.
export function matRingar(bild, H) {
    const ut = {};
    for (const [namn, r] of Object.entries(INNERKANTER)) {
        const s = [];
        for (let i = 0; i < 100; i++) {
            if (i % 5 === 0) continue;
            const v = (9 + i * 3.6) * Math.PI / 180, sin = Math.sin(v), cos = Math.cos(v);
            const p = { x: r * sin, y: r * cos, nx: sin, ny: cos, farg: true, tecken: 1 };
            const plats = hittaKant(bild, H, p, 5);
            if (plats !== null) s.push(plats);
        }
        s.sort((a, b) => a - b);
        ut[namn] = s.length > 40 ? r + s[s.length >> 1] : r;
    }
    return ut;
}
const INNERKANTER = { trippelInre: 99, dubbelInre: 162 };

// Ger { H, fel, antal }: rättad homografi (mm -> pixlar), typiskt kvarvarande fel i mm och
// andelen kanter som hittades. Ger null om tavlan inte känns igen.
export function finjusteraKalibrering(bild, H, storstaFel = 14) {
    let bast = null;
    for (const rackvidd of [storstaFel, storstaFel / 2, 5, 3, 3]) {
        const matt = [];
        for (const k of KANTER) {
            const s = hittaKant(bild, H, k, Math.min(rackvidd, k.bredd));
            if (s !== null) matt.push({ ...k, s });
        }
        if (matt.length < KANTER.length * 0.35) return null;
        const flytt = passaIn(matt);
        if (!flytt) return null;
        H = flyttaHomografi(H, flytt);
        const rest = matt.map(m => Math.abs(m.s - avstand(m, flytt))).sort((a, b) => a - b);
        bast = { H, fel: rest[rest.length >> 1], antal: matt.length / KANTER.length };
    }
    return bast.fel < 1.2 ? bast : null;
}

// Letar tvärs över en kant. Ger avståndet i mm från den förväntade platsen, eller null.
function hittaKant({ width: b, height: h, data }, H, k, rackvidd) {
    const STEG = 0.5, KANT = 6;                             // jämför 3 mm på varje sida
    const varden = [];
    for (let s = -rackvidd - KANT * STEG; s <= rackvidd + KANT * STEG; s += STEG) {
        const x = k.x + k.nx * s, y = k.y + k.ny * s, d = H[6] * x + H[7] * y + 1;
        const u = Math.round((H[0] * x + H[1] * y + H[2]) / d), v = Math.round((H[3] * x + H[4] * y + H[5]) / d);
        if (u < 0 || v < 0 || u >= b || v >= h) return null;
        const i = (v * b + u) * 4, R = data[i], G = data[i + 1], B = data[i + 2];
        varden.push(k.farg ? Math.max(R, G, B) - Math.min(R, G, B) : G);
    }
    let bast = 0, plats = null;
    for (let i = KANT; i < varden.length - KANT; i++) {
        let skillnad = 0;
        for (let j = 2; j <= KANT; j++) skillnad += varden[i + j] - varden[i - j];    // hoppa över tråden
        skillnad *= k.tecken / (KANT - 1);
        if (skillnad > bast) { bast = skillnad; plats = i; }
    }
    if (bast < 45) return null;
    // Ligger flera platser lika bra till? Ta mitten av dem.
    let summa = 0, vikt = 0;
    for (let i = Math.max(KANT, plats - 2); i <= Math.min(varden.length - KANT - 1, plats + 2); i++) {
        let skillnad = 0;
        for (let j = 2; j <= KANT; j++) skillnad += varden[i + j] - varden[i - j];
        const w = Math.max(0, skillnad * k.tecken / (KANT - 1) - bast * 0.8);
        summa += w * i;
        vikt += w;
    }
    return (summa / vikt - KANT) * STEG - rackvidd;
}

// En liten homografi nära "ingen ändring": hur långt flyttas punkten tvärs över kanten?
const rad = ({ x, y, nx, ny }) => [nx, nx * x, nx * y, ny, ny * x, ny * y,
    -x * (nx * x + ny * y) / 100, -y * (nx * x + ny * y) / 100];
const avstand = (k, flytt) => rad(k).reduce((s, v, i) => s + v * flytt[i], 0);

// Minsta kvadratmetoden, flera varv. Kanter som inte passar (pilar i vägen) får mindre vikt.
function passaIn(matt) {
    let flytt = null;
    for (const grans of [Infinity, 6, 3, 1.5, 1.5]) {
        const A = Array.from({ length: 8 }, () => new Array(8).fill(0)), b = new Array(8).fill(0);
        for (const m of matt) {
            const fel = flytt ? m.s - avstand(m, flytt) : 0;
            if (Math.abs(fel) >= grans) continue;
            const vikt = grans === Infinity ? 1 / (1 + Math.abs(m.s)) : (1 - (fel / grans) ** 2) ** 2, r = rad(m);
            for (let i = 0; i < 8; i++) {
                for (let j = 0; j < 8; j++) A[i][j] += vikt * r[i] * r[j];
                b[i] += vikt * r[i] * m.s;
            }
        }
        flytt = losEkvationer(A.map((r, i) => [...r, b[i]]));
        if (!flytt || !flytt.every(Number.isFinite)) return null;
    }
    return flytt;
}

// Gör den lilla flytten först och den gamla homografin sedan (två matriser gånger varandra).
function flyttaHomografi(H, [a, b, c, d, e, f, g, h]) {
    const M = [1 + b, c, a, e, 1 + f, d, g / 100, h / 100, 1], K = [...H, 1], ut = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        ut.push(K[i * 3] * M[j] + K[i * 3 + 1] * M[3 + j] + K[i * 3 + 2] * M[6 + j]);
    }
    return ut.slice(0, 8).map(v => v / ut[8]);
}
