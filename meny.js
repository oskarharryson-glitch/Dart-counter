// Menyerna: huvudmenyn, listan med spel och valen inför ett spel.
//
// Menyn vet inget om kameran eller tavlan. Den säger till app.js vad användaren vill göra.

import { radier, sektorer } from "./poang.js";
import { arX01, speltyp, speltyper } from "./spel.js";

const $ = id => document.getElementById(id);
const VYER = ["huvudmeny", "valjspel", "spelval"];
const FORSTA = { typ: "501", ut: "dubbel", leg: 1, liv: 3, borjar: "lista", spelare: [""] };
const HOGST = 8;                            // antal spelare

export class Meny {
    // pagaende() ger en text om spelet som pågår, eller null. De andra körs när man trycker.
    constructor({ pagaende, starta, fortsatt, kalibrera }) {
        this.pagaende = pagaende;
        this.starta = starta;
        this.val = { ...FORSTA, ...JSON.parse(localStorage.getItem("dart.spelval")) };
        if (!speltyp(this.val.typ)) this.val.typ = FORSTA.typ;

        ritaTavelbild($("tavelbild"));
        for (const spel of speltyper) {
            const kort = document.createElement("button");
            kort.append(del("strong", spel.namn), del("span", spel.kort));
            kort.addEventListener("click", () => this.valjSpel(spel.typ));
            $("spellista").append(kort);
        }
        $("fortsatt").addEventListener("click", fortsatt);
        $("spela").addEventListener("click", () => this.visa("valjspel"));
        $("kalibreramer").addEventListener("click", kalibrera);
        $("tillhuvudmeny").addEventListener("click", () => this.visa("huvudmeny"));
        $("tillspellista").addEventListener("click", () => {
            const forut = this.val.spelare;
            this.minns();
            // Killer lägger till en andra spelare. Den ska inte följa med till andra spel.
            if (this.val.spelare.join() === forut.concat("").join()) this.val.spelare = forut;
            this.visa("valjspel");
        });
        $("fler").addEventListener("click", () => {
            this.visaNamn([...this.namn, ""]);
            $("namnlista").lastChild.querySelector("input").focus();
        });
        // Närmast bull kräver två spelare, så lägg till en om det behövs.
        $("borjarval").addEventListener("change", h => {
            if (h.target.value === "bull" && this.namn.length < 2) this.visaNamn([...this.namn, ""]);
        });
        $("starta").addEventListener("click", () => {
            this.minns();
            this.starta(this.spel);
        });
    }

    get oppen() { return !$("meny").hidden; }

    visa(vy) {
        $("meny").hidden = false;
        $("scen").inert = $("panel").inert = true;
        for (const id of VYER) $(id).hidden = id !== vy;
        const text = this.pagaende();
        $("fortsatt").hidden = !text;
        $("pagaende").textContent = text ?? "";
        $("spela").classList.toggle("viktig", !text);
        $("ersatter").hidden = !text;
        $("meny").scrollTop = 0;
        $(vy).querySelector("h1, h2").focus({ preventScroll: true });
    }

    stang() {
        $("meny").hidden = true;
        $("scen").inert = $("panel").inert = false;
    }

    // Kameran startar. Då ska inget annat gå att trycka på.
    set upptagen(ja) {
        $("meny").inert = ja;
        $("meny").classList.toggle("upptagen", ja);
    }

    // --- Valen inför ett spel ---

    valjSpel(typ) {
        const { namn, regler, minst = 1 } = speltyp(typ);
        this.val.typ = typ;
        this.minst = minst;
        $("speltitel").textContent = namn;
        $("spelregler").textContent = regler;
        $("utval").hidden = !arX01({ typ });
        $("legval").hidden = typ === "fritt" || typ === "killer";
        $("livval").hidden = typ !== "killer";
        for (const id of ["ut", "leg", "liv", "borjar"]) {
            const knapp = $("spelval").querySelector(`[name=${id}][value="${this.val[id]}"]`);
            if (knapp) knapp.checked = true;
        }
        const spelare = [...this.val.spelare];
        while (spelare.length < minst) spelare.push("");
        this.visaNamn(spelare);
        this.visa("spelval");
    }

    get namn() { return [...$("namnlista").querySelectorAll("input")].map(f => f.value); }

    visaNamn(lista) {
        $("namnlista").replaceChildren(...lista.map((namn, i) => {
            const rad = document.createElement("div"), falt = document.createElement("input");
            Object.assign(falt, {
                value: namn, placeholder: `Spelare ${i + 1}`, maxLength: 16, ariaLabel: `Spelare ${i + 1}`,
                autocomplete: "off", enterKeyHint: "done",
            });
            falt.addEventListener("keydown", h => { if (h.key === "Enter") falt.blur(); });
            const bort = Object.assign(del("button", "✕"), { ariaLabel: `Ta bort ${namn || `spelare ${i + 1}`}` });
            bort.disabled = lista.length <= this.minst;
            bort.addEventListener("click", () => this.visaNamn(this.namn.filter((_, k) => k !== i)));
            rad.append(falt, bort);
            return rad;
        }));
        $("fler").disabled = lista.length >= HOGST;
        // Ensam finns det ingen att tävla mot om vem som börjar.
        if (lista.length < 2) $("spelval").querySelector("[name=borjar][value=lista]").checked = true;
    }

    // Sparar valen till nästa gång.
    minns() {
        const varde = id => $("spelval").querySelector(`[name=${id}]:checked`).value;
        Object.assign(this.val, {
            ut: varde("ut"), leg: Number(varde("leg")), liv: Number(varde("liv")), borjar: varde("borjar"),
            spelare: this.namn.map(n => n.trim()),
        });
        localStorage.setItem("dart.spelval", JSON.stringify(this.val));
    }

    // Valen så som spelet vill ha dem. Används också av Spela igen.
    get spel() {
        const { typ, ut, leg, liv, borjar, spelare } = this.val;
        return {
            typ, ut, liv,
            leg: typ === "fritt" || typ === "killer" ? 1 : leg,
            spelare: spelare.map((n, i) => n || `Spelare ${i + 1}`),
            bull: borjar === "bull" && spelare.length > 1,
        };
    }
}

function del(typ, text) {
    return Object.assign(document.createElement(typ), { textContent: text });
}

// Tavlan i huvudmenyn, ritad med samma mått som poängen räknas med.
function ritaTavelbild(duk) {
    const ctx = duk.getContext("2d"), skala = duk.width / 2 / 200, ett = Math.PI / 10;
    ctx.translate(duk.width / 2, duk.height / 2);
    ctx.scale(skala, skala);
    const cirkel = (r, farg) => {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, 2 * Math.PI);
        ctx.fillStyle = farg;
        ctx.fill();
    };
    cirkel(200, "#0c0f11");
    const { bull, yttreBull, trippelInre, trippelYttre, dubbelInre, dubbelYttre } = radier;
    sektorer.forEach((siffra, i) => {
        const mitt = (i - 5) * ett, jamn = i % 2 === 0;
        for (const [r, farg] of [
            [dubbelYttre, jamn ? "#b8322f" : "#1f7f50"], [dubbelInre, jamn ? "#1b1f22" : "#e9dcb8"],
            [trippelYttre, jamn ? "#b8322f" : "#1f7f50"], [trippelInre, jamn ? "#1b1f22" : "#e9dcb8"],
        ]) {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, r, mitt - ett / 2, mitt + ett / 2);
            ctx.closePath();
            ctx.fillStyle = farg;
            ctx.fill();
        }
        ctx.font = "600 19px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f3efe2";
        ctx.fillText(siffra, 185 * Math.cos(mitt), 185 * Math.sin(mitt));
    });
    cirkel(yttreBull, "#1f7f50");
    cirkel(bull, "#b8322f");
}
