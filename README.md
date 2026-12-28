# Dartpoäng

Webbapp som ska räkna dartpoäng med mobilens kamera. All bildbehandling sker i mobilen.

**Version 3:** kalibrering som rättar sig själv, automatisk pildetektering, ny runda när pilarna dras ut,
rättning för hand och testbilder. Senare: 501, ljud och poängtavla på annan skärm.

## Spela

1. Ställ upp mobilen, starta kameran och kalibrera med **tom tavla**. Det räcker att punkterna
   hamnar ungefär rätt: när den fjärde är satt letar appen upp trådarna och flyttar linjerna dit.
   Tryck på **Klar**.
2. Vänta på "Redo. Kasta!". Poängen visas när pilen sitter och bilden är stilla.
   Efter allra första pilen räknar appen ut var lampan sitter, så
   vänta på poängen innan du kastar nästa. Läget sparas och blir säkrare under de första kasten.
3. Fel poäng? Tryck på pilens ruta och sedan där spetsen sitter, eller ta bort pilen.
   Missades en pil trycker du direkt på spetsen i bilden.
   Ett **?** efter poängen betyder att spetsen är skymd, svår att se eller
   sitter precis vid en tråd. Kontrollera den.
4. Dra ut pilarna. När tavlan är tom börjar nästa runda. Annars finns **Ny runda**.

## Så hittas spetsen

Pilen och dess skugga möts alltid i spetsen. Skuggan är pilen "sedd" från lampan, så lampan
fungerar som en andra kamera. Appen provar tusentals tänkta pilar, räknar ut var varje pil och
dess skugga borde synas, och väljer den som stämmer bäst med det som har ändrats. Därför kan
den hitta en spets som är gömd bakom en annan pils fjäder.

Hur väl det stämmer räknas ut med sannolikheter från riktiga foton (`pilform.js`): hur mycket
vanligare är det att just den här pixeln ändras om en pil sitter så, än om den inte gör det?

Innan två bilder jämförs letar appen upp trådarna i båda och lägger bilderna exakt på varandra.
Därför gör det inget att tavlan gungar lite efter ett kast.

Bäst fungerar det med **en** stark lampa som ger tydliga skuggor åt sidan från pilen, eller
med en ljusring runt tavlan som inte ger några skuggor alls. Flera lampor ger flera skuggor,
och det klarar appen inte än. Flyttar du lampan lär sig appen det nya läget efter några kast.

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
| `kalibrering.js` | Letar upp trådarna i bilden och finjusterar kalibreringen, även när tavlan gungar. |
| `detektering.js` | Bildbehandlingen: rätar upp bilden, jämför före och efter, hittar spetsen. |
| `pilform.js` | Uppmätta sannolikheter för hur en pil och dess skugga ser ut. |
| `ljus.js` | Räknar ut var lampan sitter, i en egen tråd så att sidan inte fryser. |
| `pilvakt.js` | Avgör när något har hänt: ny pil, pilar som dras ut eller något i vägen. |
| `app.js` | Kopplar ihop allt med skärmen, knapparna och fingret. |
| `test.js` | Testar matematiken. Kör `node --test`. |
| `test-bilder.js` | Testar detekteringen på foton i `testbilder/`, som bara finns lokalt. |

Testbildernas filnamn innehåller kalibreringen: `_kal_x-y_x-y_x-y_x-y` är de fyra
punkterna i pixlar, i ordningen 20/1, 6/10, 3/19, 11/14. Sedan följer `_pilar_` och det
appen trodde att pilarna träffade.
