# Dartpoäng

Webbapp som ska räkna dartpoäng med mobilens kamera. All bildbehandling sker i mobilen.

**Version 7:** inga falska missar från skuggor på väggen, en felaktig miss ger plats åt riktiga
pilar, tydlig röd bust, och konfetti när någon vinner. Sedan tidigare: huvudmeny, 501, 301, 701, Cricket, Around the Clock, Killer och fri träning,
kast närmast bull om vem som börjar, och tangentbord för att rätta poäng.
Senare: ljud och poängtavla på annan skärm.

## Spela

1. Tryck på **Spela** i huvudmenyn och välj spel. Ställ in spelare, leg eller liv, och vem som
   börjar. Tryck på **Starta spelet**.
2. Ställ upp mobilen och kalibrera med **tom tavla**. Det räcker att punkterna hamnar ungefär rätt:
   när den fjärde är satt letar appen upp trådarna och flyttar linjerna dit. Tryck på **Klar**.
3. Vänta på "Redo. Kasta!". Poängen visas när pilen sitter och bilden är stilla.
   Efter allra första pilen räknar appen ut var lampan sitter, så
   vänta på poängen innan du kastar nästa. Läget sparas och blir säkrare under de första kasten.
4. Dra ut pilarna. När tavlan är tom är det nästa spelares tur. Annars finns **Nästa**.
5. **Meny** pausar spelet. Det sparas, så **Fortsätt spelet** finns kvar även om sidan laddas om.

**Fel poäng?** Tryck på pilens ruta och välj rätt poäng på tangentbordet, eller **Sikta i bilden**
och tryck där spetsen sitter. Förra turens pilar går också att ändra, och allt räknas om.
Ett **?** betyder att appen är osäker: spetsen är skymd eller sitter precis vid en tråd.

**Miss:** en pil som sitter på tavlan men utanför poängen, till exempel mitt på en siffra, blir en miss.
Appen letar bara på själva tavlan, inte på väggen runt om. Där är det för lätt att ta en skugga för en
pil. En pil längst ut i kanten kan därför missas, precis som en pil som studsar. Då räcker det att dra
ut pilarna: turen byts ändå. Sitter ingen av turens pilar i tavlan trycker du på **Nästa**. Vill du att
missen ska synas i turen trycker du på den tomma rutan och väljer **Miss**.

**Bust och vinst:** vid bust blir spelarens ruta röd tills nästa spelare kastar. Detsamma gäller ett
förlorat liv i Killer. Den som vinner får namnet stort på skärmen och konfetti i fem sekunder. Tryck på
skärmen för att hoppa över det. Resultatet visas när pilarna är utdragna. Har du slagit på
**Minska rörelse** i mobilen visas bara texten.

## De två nya spelen

**Around the Clock:** träffa 1, 2, 3 och så vidare till 20, sedan 25 och sist bullseye. Enkel, dubbel
och trippel räknas lika, och varje pil tar dig högst ett steg. Mitten av bullen duger också som 25.

**Killer:** den första måste få över 21 på tre pilar. Nästa måste få över det den första fick, och så
vidare. Den som inte klarar det förlorar ett liv, och nästa spelare börjar om från 21. Lika räcker
inte. Sist kvar med liv vinner. (Det finns ett annat spel med samma namn, där man siktar på
varandras dubblar. Den här varianten kallas ibland Knockout eller Overs.)

**Närmast bull:** alla kastar en pil var, och appen mäter avståndet till mitten. Närmast börjar, och
resten kastar i ordning efter avstånd. Skiljer det mindre än 3 mm, eller sitter två i bullseye,
kastar de om. Pilarna får sitta kvar eller dras ut mellan kasten. Spelet börjar när tavlan är tom.

## Så håller appen sig i fas

- **Tavlan är facit.** Efter varje händelse jämförs pilarna som sitter i tavlan med pilarna i turen
  (`match.js`). Appen räknar alltså inte händelser, för då skulle ett enda fel följa med för alltid.
- **Riktiga pilar går före en miss.** Har appen gissat på en miss som inte fanns, och tre pilar sedan
  träffar, tas missen bort. En miss som du själv har matat in rörs aldrig.
- **Skuggor och ljus hamnar i bakgrunden.** Det som är stilla länge utan att likna en pil räknas som
  en del av tavlan. Appen minns också hur tavlan såg ut när den säkert var tom, så att det går att
  komma tillbaka när skuggan försvinner.
- **Fel lampa rättar sig själv.** Ser appen något pilstort som inte passar ihop med lampans läge
  räknar den ut läget på nytt.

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
4. Kasta. Stämmer poängen, och hur lång tid tar det? Rätta de pilar som blir fel **innan** du
   sparar testbilden. Då står det i filnamnet, till exempel `20fel-T20rätt`.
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
| `match.js` | Håller ihop spelet med pilarna som sitter i tavlan. |
| `spel.js` | Listan med spel och deras regler, och förslag på utgång. |
| `bull.js` | Kast närmast bull: vem börjar? |
| `meny.js` | Huvudmenyn, listan med spel och valen inför ett spel. |
| `stallning.js` | Ritar ställningen och skriver texterna om vad som händer. |
| `firande.js` | Visar vinnarens namn och konfetti. |
| `app.js` | Kopplar ihop allt med skärmen, knapparna och fingret. |
| `test.js`, `test-spel.js`, `test-match.js`, `test-bull.js` | Testar matematiken, spelreglerna, turerna och bullkasten. Kör `node --test`. |
| `test-bilder.js` | Testar detekteringen på foton i `testbilder/`, som bara finns lokalt. |

Testbildernas filnamn innehåller kalibreringen: `_kal_x-y_x-y_x-y_x-y` är de fyra
punkterna i pixlar, i ordningen 20/1, 6/10, 3/19, 11/14. Sedan följer `_pilar_` och det
appen trodde att pilarna träffade, eller det du har rättat dem till.
