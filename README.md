# Dartpoäng

Webbapp som ska räkna dartpoäng med mobilens kamera. All bildbehandling sker i mobilen.

**Version 2:** kalibrering, automatisk pildetektering, ny runda när pilarna dras ut,
rättning för hand och testbilder. Senare: 501, ljud och poängtavla på annan skärm.

## Spela

1. Ställ upp mobilen, starta kameran och kalibrera med **tom tavla**. Tryck på **Klar**.
2. Vänta på "Redo. Kasta!". Poängen visas när pilen sitter och bilden är stilla.
3. Fel poäng? Tryck på pilens ruta och sedan där spetsen sitter, eller ta bort pilen.
   Missades en pil trycker du direkt på spetsen i bilden.
4. Dra ut pilarna. När tavlan är tom börjar nästa runda. Annars finns **Ny runda**.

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
4. Kasta. Stämmer poängen, och hur lång tid tar det? Skriv upp de pilar som blir fel.
5. Spara testbilder utan att röra mobilen mellan dem: tom tavla, en pil, två pilar,
   tre pilar, tom tavla igen. Ta gärna en serie i dåligt ljus också.
6. Tryck på **Dela testbilder** innan du stänger sidan. Välj OneDrive eller **Spara i Filer**,
   inte Bilder, så att filnamnen med kalibreringen följer med.

## Filerna

| Fil | Gör |
| --- | --- |
| `poang.js` | Tavlans mått. Gör om en punkt i mm till poäng. |
| `homografi.js` | Översätter mellan pixlar i bilden och mm på tavlan. |
| `tavla.js` | Kalibreringspunkterna och tavlans linjer. |
| `kamera.js` | Startar, byter och zoomar kameran. |
| `detektering.js` | Bildbehandlingen: rätar upp bilden, jämför före och efter, hittar spetsen. |
| `pilvakt.js` | Avgör när något har hänt: ny pil, pilar som dras ut eller något i vägen. |
| `app.js` | Kopplar ihop allt med skärmen, knapparna och fingret. |
| `test.js` | Testar matematiken. Kör `node --test`. |
| `test-bilder.js` | Testar detekteringen på foton i `testbilder/`, som bara finns lokalt. |

Testbildernas filnamn innehåller kalibreringen: `_kal_x-y_x-y_x-y_x-y` är de fyra
punkterna i pixlar, i ordningen 20/1, 6/10, 3/19, 11/14. Sedan följer `_pilar_` och det
appen trodde att pilarna träffade.
