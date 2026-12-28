// Homografi: översätter punkter mellan två plan som ses ur olika vinklar,
// här mellan kamerabilden (pixlar) och tavlan (mm).
//
//   X = (a*x + b*y + c) / (g*x + h*y + 1)
//   Y = (d*x + e*y + f) / (g*x + h*y + 1)
//
// Divisionen är det som ger perspektiv: det som är längre bort blir mindre.
// Åtta okända tal (a-h) kräver åtta ekvationer. Varje punktpar ger två,
// därför räcker det med exakt fyra punkter.

// Räknar ut [a, b, c, d, e, f, g, h] så att fran[i] hamnar på till[i].
export function beraknaHomografi(fran, till) {
    const rader = [];

    for (let i = 0; i < 4; i++) {
        const { x, y } = fran[i];
        const { x: X, y: Y } = till[i];
        // Formlerna ovan, multiplicerade med nämnaren och omskrivna så att
        // de okända står till vänster. Sista talet är högerledet.
        rader.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X]);
        rader.push([0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
    }

    return losEkvationer(rader);
}

// Flyttar en punkt med homografin.
export function transformera(H, { x, y }) {
    const [a, b, c, d, e, f, g, h] = H;
    const namnare = g * x + h * y + 1;
    return {
        x: (a * x + b * y + c) / namnare,
        y: (d * x + e * y + f) / namnare,
    };
}

// Gausselimination: varje rad är en ekvation, med högerledet sist. Förenklar ekvationerna
// tills varje rad har en enda okänd kvar.
export function losEkvationer(rader) {
    const n = rader.length;

    for (let kol = 0; kol < n; kol++) {
        // Välj raden med störst tal i kolumnen. Det ger minst avrundningsfel.
        let bast = kol;
        for (let rad = kol + 1; rad < n; rad++) {
            if (Math.abs(rader[rad][kol]) > Math.abs(rader[bast][kol])) bast = rad;
        }
        [rader[kol], rader[bast]] = [rader[bast], rader[kol]];

        // Dra bort raden från alla andra så att kolumnen blir 0 där.
        for (let rad = 0; rad < n; rad++) {
            if (rad === kol) continue;
            const faktor = rader[rad][kol] / rader[kol][kol];
            for (let k = kol; k <= n; k++) {
                rader[rad][k] -= faktor * rader[kol][k];
            }
        }
    }

    return rader.map((rad, i) => rad[n] / rad[i]);
}

// Fyra användbara punkter bildar en fyrhörning som svänger åt höger i varje hörn
// (medurs i bilden). Annars är de satta i fel ordning eller ligger på linje.
export function arGiltigFyrhorning(p) {
    for (let i = 0; i < 4; i++) {
        const a = p[i], b = p[(i + 1) % 4], c = p[(i + 2) % 4];
        const svang = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        const langder = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y);
        // svang / langder är sinus för svängens vinkel. 0,05 är ungefär 3 grader.
        if (!(svang > 0.05 * langder)) return false;
    }
    return true;
}
