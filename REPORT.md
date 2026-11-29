# REPORT

## Co jsem si vybral

Otázku: **jak dlouhý cyklus stavů dokáže vyrobit smyčka o L bajtech strojového kódu 6502, která nesmí sáhnout do paměti?** Obdoba busy beavera, jen se neměří počet kroků do zastavení, ale délka periody. Přesná definice je v `SPEC.md`.

## Proč

- Odpověď je číslo, které jsem předem neznal, a pro malá L se dá získat úplným prohledáním, ne odhadem.
- Není triviální: `ROL A : INX` má na dvou bajtech periodu 2304 = lcm(9, 256), protože ROL rotuje devět bitů (A a C).
- Výsledek lze zkontrolovat druhou, nezávislou implementací.

## Co vzniklo

| soubor | obsah |
|---|---|
| `SPEC.md` | model stroje, povolené instrukce, metrika |
| `search/` | hledač v Rustu (enumerace programů, přesná analýza funkcionálního grafu, Brent) |
| `verify/` | nezávislý ověřovač v čistém JS + 14 testů, napsaný subagentem (Sonnet) jen ze `SPEC.md` |
| `results/L1.txt` … `L4.txt` | výstupy prohledávání |
| `JOURNAL.md` | průběh a rozhodnutí |

## Výsledky

| L | nejdelší cyklus | příklad | stav důkazu |
|---|---|---|---|
| 1 | 256 | `INX` | úplné, přesné |
| 2 | 2 304 | `ROL A : INX` | úplné, přesné |
| 3 | 65 280 | `ADC #1 : INX` | úplné, přesné |
| 4 | ≥ 65 536 | `INX : BNE +1 : INY` | úplné přes programy; 81 866 programů čtoucích A, X i Y jen vzorkováno 8 starty |

„Úplné, přesné" znamená: všechny programy dané délky a u každého všechny startovní stavy.

Pozorování:

- **Na 3 bajtech vyhrává `ADC`, ne rotace.** `ADC #k` s přenosem dokola je aritmetika modulo 255. Periody všech `ADC #k` na dvou bajtech jsou přesně dělitelé 255 a počty programů odpovídají 2·φ(d).
- **Čtvrtý bajt přidá jen 256 stavů** (65 280 → 65 536). Skok z 2 na 3 bajty je přitom 28násobný.
- **Druhý nejlepší výsledek na 4 bajtech je `BEQ +1 : ADC #$E8`** s periodou 65 281. Skok míří doprostřed instrukce, operand `$E8` se při Z=1 vykoná jako `INX`. Hledač to našel sám; povolení skoků doprostřed instrukcí jsem do specifikace dal bez očekávání, že na to dojde.

## Co bylo ověřeno

- Redukce stavového prostoru (složka stavu, kterou žádná instrukce nečte, nemůže prodloužit cyklus) porovnána s plnou analýzou 2^28 stavů na pěti programech: shoda.
- Ověřovač v JS a hledač v Rustu se shodují na `e8`, `2ae8`, `e8d001c8` (včetně počtů cyklů) a na rekordních programech `6901e8`, `f00169e8`.
- Testy ověřovače: 14/14 podle hlášení subagenta; sám jsem je znovu nespouštěl.

## Co nefungovalo

- **Přetáhl jsem čas o 40 minut.** Prohledání L=4 jsem spustil bez odhadu doby a bez stropu; běželo 95 minut a já na něj čekal. Hodina skončila ve 14:46, výsledek přišel v 15:26.
- Kvůli tomu nevzniklo nic z dalšího plánu: L=5 a L=6, hodnocení výstupu jako generátoru náhodných čísel ani vizualizace.
- P(4) není úplný důkaz. Programy čtoucí všechny tři registry (až 2^28 stavů) jsem jen vzorkoval.
- Výklad specifikace se mezi oběma nástroji liší v jednom okrajovém případě (skok s cílem mimo program, který se neprovede). Na uvedené výsledky nemá vliv, hledač takové skoky negeneruje.

## Další hodina

1. Dokázat P(4): přesná analýza 81 866 vzorkovaných programů, s časovým stropem.
2. L=5 a L=6 s omezenou sadou konstant jako dolní odhady. Zajímá mě, kdy poprvé padne 2^24 a jestli se rotace přes více registrů vyplatí víc než čítače.
3. Zrychlit přesnou analýzu (specializace pro programy bez skoků), aby L=5 šlo projít úplně.
4. Praktická stránka: které z rekordních programů dávají v A použitelnou pseudonáhodnou posloupnost.
5. Rozšířit model o zero page a ukazatel zásobníku (`TXS`/`TSX` jako čtvrtý registr).
