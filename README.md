# Dartpoäng

Webbapp som ska räkna dartpoäng med mobilens kamera. All bildbehandling sker i mobilen.

**Version 1:** kameraval, zoom/vidvinkel, kalibrering, tryck för poäng, spara testbild.
Pildetektering finns inte än.

## Lägg ut på GitHub Pages

Kameran fungerar bara på `https`-sidor, så mobilen behöver en riktig adress.

1. Skapa ett nytt publikt repo på github.com.
2. Välj **Add file → Upload files** och dra in alla filer i mappen. Tryck **Commit changes**.
3. Gå till **Settings → Pages**. Välj **Deploy from a branch**, `main` och `/ (root)`. Spara.
4. Efter någon minut finns sidan på `https://<användarnamn>.github.io/<repo>/`.

När du laddar upp en ny version kan mobilen visa den gamla i upp till ungefär tio minuter.

## Testa på mobilen

1. Fäst mobilen i den vinkel du tänker använda. Starta kameran.
2. Prova varje kamera i listan, och zoom under 1× om reglaget finns. Vilka fungerar?
3. Kalibrera. Följer linjerna trådarna **överallt**, även mitt emellan punkterna?
   Om de bara stämmer vid punkterna förvränger vidvinkeln bilden.
4. Tryck på Klar och sedan på T20, D16, bull och några fält nära trådarna. Stämmer poängen?
5. Spara testbilder utan att röra mobilen mellan dem: tom tavla, en pil, två pilar,
   tre pilar, tom tavla igen. Ta gärna en serie i dåligt ljus också.

## Filerna

| Fil | Gör |
| --- | --- |
| `poang.js` | Tavlans mått. Gör om en punkt i mm till poäng. |
| `homografi.js` | Översätter mellan pixlar i bilden och mm på tavlan. |
| `tavla.js` | Kalibreringspunkterna och tavlans linjer. |
| `kamera.js` | Startar, byter och zoomar kameran. |
| `app.js` | Kopplar ihop allt med skärmen, knapparna och fingret. |
| `test.js` | Testar matematiken. Kör `node --test`. |

Testbildernas filnamn innehåller kalibreringen: `_kal_x-y_x-y_x-y_x-y` är de fyra
punkterna i pixlar, i ordningen 20/1, 6/10, 3/19, 11/14.
