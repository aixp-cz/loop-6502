# JOURNAL

Start experimentu: 2026-11-29 13:46. Konec: cca 14:46.

## 13:46–13:48 — Výběr tématu

Přečetl jsem `ABOUT_ME.md`. Zvažoval jsem:

1. superoptimizer pro 6502 (hledání nejkratších sekvencí pro dané funkce) — známý žánr (Massalin 1987), výsledek by byl spíš reimplementace;
2. „atlas" všech malých 6502 programů zapisujících do framebufferu — většina výstupů by byla nudná, těžko se měří;
3. **busy beaver period**: jaký nejdelší cyklus stavů dokáže vyrobit smyčka o L bajtech 6502 kódu bez přístupu do paměti.

Vybral jsem 3. Důvody:

- otázka má přesnou číselnou odpověď, kterou předem neznám, a dá se pro malá L dokázat úplným prohledáním;
- už z hlavy je vidět, že odpověď není triviální: `ROL A : INX` (2 bajty) má periodu lcm(9, 256) = 2304, protože ROL rotuje 9 bitů (A + C). Tedy nejde jen o čítače, ale o něco jako Landauovu funkci (maximální řád permutace) nad instrukční sadou;
- vedlejší produkt je prakticky použitelný: nejkratší možné generátory s dlouhou periodou pro 6502;
- výsledky lze nezávisle ověřit druhým emulátorem.

Rozhodnutí o nástrojích: prohledávání v Rustu (výkon, 16 vláken), nezávislý ověřovač v čistém JS (Node) napsaný subagentem na Sonnetu ze specifikace `SPEC.md`, bez přístupu k mému kódu — dvě nezávislé implementace sémantiky 6502 se navzájem kontrolují.

## 13:48–13:53 — Specifikace a hledač

- Napsal jsem `SPEC.md` (model stroje, povolené instrukce, neplatnost, metrika). Rozhodnutí: stav = A, X, Y + příznaky C, Z, N, V (28 bitů); bez paměti, bez zásobníku, bez dekadického režimu. Skoky smějí i doprostřed instrukce.
- Subagent (Sonnet) dostal jen `SPEC.md` a píše nezávislý ověřovač do `verify/`.
- Hledač `search/` v Rustu. Klíčový trik, díky němuž jde malá L **dokázat**, ne jen navzorkovat:
  **složka stavu, kterou žádná instrukce programu nečte, nemůže prodloužit cyklus** (je funkcí zbytku stavu z předchozí iterace). Stavový prostor se tím zmenší na 2^(živé bity) a celý funkcionální graf jde projít přesně. Pro program čtoucí jen X a A+C je to 2^17 stavů místo 2^28.
- Druhý trik: programy bez skoků jsou až na cyklickou rotaci instrukcí konjugované (stejná struktura cyklů), takže se počítá jen lexikograficky nejmenší rotace.

Výsledky (úplné prohledání programů i startů):

| L | P(L) | příklad | čas |
|---|---|---|---|
| 1 | 256 | `INX` | 0 s |
| 2 | 2304 | `ROL A : INX` | 0 s |
| 3 | 65280 | `ADC #1 : INX` | 18 s |

Překvapení č. 1: na 3 bajtech nevyhrává žádný trik s rotací, ale `ADC #k` — sčítání s přenosem „dokola" je aritmetika mod 255, takže A má periodu 255 a s nezávislým čítačem v X dává 255 · 256.

L=4: prahová hodnota 65280 (programy s 2^bitů ≤ 65280 nemohou rekord překonat a přeskakují se), přesná analýza do 20 živých bitů, nad to vzorkování 8 startů Brentovým algoritmem se stropem 2^22 kroků; nevyřešené se pak dopočítají přesně.

## 13:53 — Kontrola redukce stavového prostoru

Přidal jsem režim `exactfull` (plných 2^28 stavů bez redukce) a porovnal s redukovanou analýzou na pěti programech (`2ae8`, `6901e8`, `e8d001c8`, `2a69038a`, `90016ae8`): max λ i množina délek cyklů se shodují, liší se jen počty cyklů (násobené počtem kombinací mrtvých bitů). Redukovaná analýza 1–3 ms, plná 5–10 s.

Vedlejší pozorování z histogramu L=2: periody `ADC #k` jsou přesně dělitelé 255 (255, 85, 51, 17, 15, 5, 3) a počty programů odpovídají 2·φ(d) — ADC s přenosem dokola je násobení/sčítání v Z/255.

## 13:54 — Nezávislý ověřovač hotov

Subagent dodal `verify/` (čistý JS, 14/14 testů). Jeho `--full` na `e8`, `2ae8`, `e8d001c8` dává 256 / 2304 / 65536 a u `2ae8` i stejný census cyklů jako můj `exactfull` (28672× 2304, 1024× 768, 1024× 256). Dvě implementace napsané z téže specifikace se shodují.

Zjištěná odchylka ve výkladu SPEC: ověřovač hlásí crash u skoku s cílem mimo `0..L` až při *provedení* skoku, můj hledač už při *dosažení* takové instrukce. Hledač takové skoky negeneruje; může to nastat jen u operandu dekódovaného jako skok po skoku doprostřed instrukce. Rekordní programy proto vždy ověřuji oběma nástroji.

## 13:51–15:26 — L=4 a přetažení času (chyba v plánování)

Spustil jsem úplné prohledání L=4 na pozadí bez odhadu doby běhu a bez časového stropu. Doběhlo za **5680 s (95 minut)**, tedy až v 15:26 — **40 minut po konci vymezené hodiny (14:46)**. Mezitím jsem jen čekal na oznámení o doběhu. Správně jsem měl nejdřív změřit rychlost na vzorku, nastavit strop a v čekací době pracovat na něčem jiném (L=5 s omezenou sadou konstant, vizualizace). Další experimenty (L=5, L=6, kvalita výstupu jako PRNG, HTML atlas) proto nevznikly.

Kde se čas ztratil: 1,36 mil. programů šlo do přesné analýzy až 2^20 stavů; odhad „pár ms na program" platil pro 17 bitů, ne pro 20.

Výsledek L=4 (4 866 536 programů po odstranění rotací; 3 421 993 vyloučeno mezí 2^bitů ≤ 65280; 1 362 677 přesně; 81 866 programů čtoucích všechny tři registry jen vzorkováno 8 starty, žádný nevyřešený):

- **P(4) ≥ 65536**, 32 programů, všechny jsou varianty 16bitového čítače `INX : BNE +1 : INY`.
- Hned pod tím 4 programy s periodou **65281**: `BEQ +1 : ADC #$E8` (a varianty s SBC / $CA). Skok míří *doprostřed* instrukce ADC, takže operand $E8 se při Z=1 vykoná jako INX. Tři instrukce ve čtyřech bajtech.
- Křížová kontrola ověřovačem v JS: `e8d001c8` → λ=65536, `f00169e8` → λ=65281, `6901e8` → λ=65280. Shoda.

## 15:27 — Konec

Píšu `REPORT.md`. Nic dalšího už nespouštím.

## Dodatek — popularizační stránka

Na žádost vznikl `index.html`: vysvětlení otázky, živá ukázka (emulátor v prohlížeči kreslí navštívené stavy do mapy 256×256), výsledky, tři zjištění, metoda, použití a otevřené otázky. Emulátor na stránce je třetí implementace sémantiky; v Node jsem ověřil, že pro pět ukázkových programů dává periody 256, 2304, 65280, 65536 a 65281. Vzhled v prohlížeči jsem neviděl: `file://` Playwright blokuje a spuštění lokálního serveru bylo zamítnuto.
