// Ritar tavlans linjer och håller reda på kalibreringspunkterna.

import { radier, sektorer } from "./poang.js";
import { transformera } from "./homografi.js";

// Punkt på tavlan i mm. Vinkeln räknas medurs från rakt upp.
function tavelpunkt(grader, radie) {
    const v = grader * Math.PI / 180;
    return { x: radie * Math.sin(v), y: radie * Math.cos(v) };
}

// De fyra punkterna: där en sektortråd möter dubbelringens ytterkant.
// De ligger ett kvarts varv isär, vilket ger en stabil kalibrering.
export const kalibreringspunkter = [
    { namn: "20 och 1", ...tavelpunkt(9, radier.dubbelYttre) },
    { namn: "6 och 10", ...tavelpunkt(99, radier.dubbelYttre) },
    { namn: "3 och 19", ...tavelpunkt(189, radier.dubbelYttre) },
    { namn: "11 och 14", ...tavelpunkt(279, radier.dubbelYttre) },
];

// Ritar tavlan. H är homografin från mm till canvasens pixlar.
export function ritaTavla(ctx, H, { farg, tjocklek, textstorlek }) {
    ctx.strokeStyle = farg;
    ctx.fillStyle = farg;
    ctx.lineWidth = tjocklek;
    ctx.beginPath();

    // En cirkel blir en ellips i sned vinkel. Vi ritar den som många korta streck.
    for (const radie of Object.values(radier)) {
        for (let grader = 0; grader <= 360; grader += 4) {
            const p = transformera(H, tavelpunkt(grader, radie));
            if (grader === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
        }
    }

    // Trådarna mellan sektorerna.
    for (let grader = 9; grader < 360; grader += 18) {
        const inre = transformera(H, tavelpunkt(grader, radier.yttreBull));
        const yttre = transformera(H, tavelpunkt(grader, radier.dubbelYttre));
        ctx.moveTo(inre.x, inre.y);
        ctx.lineTo(yttre.x, yttre.y);
    }
    ctx.stroke();

    // Siffrorna, så att man ser om kalibreringen är vriden. De ritas mellan trippel-
    // och dubbelringen för att inte hamna på tavlans egna siffror.
    ctx.font = `bold ${textstorlek}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    sektorer.forEach((siffra, i) => {
        const p = transformera(H, tavelpunkt(i * 18, 135));
        ctx.fillText(siffra, p.x, p.y);
    });
}
