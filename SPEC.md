# SPEC — „Busy beaver period" pro 6502

Otázka: **Jak dlouhý cyklus dokáže vyrobit smyčka o L bajtech strojového kódu 6502, která nesmí sáhnout do paměti?**

## Model stroje

- Program = L bajtů na adresách `0 .. L-1`. Kód je pozičně nezávislý (žádné absolutní skoky).
- Iterace: PC = 0, instrukce se vykonávají, dokud není `PC == L`. Tím iterace končí a PC se vrací na 0
  (jako by za tělem následovalo `JMP start`, které stav nemění).
- Stav = `(A, X, Y, C, Z, N, V)` = 28 bitů. Zabalení do čísla:
  `A | X<<8 | Y<<16 | C<<24 | Z<<25 | N<<26 | V<<27`.
  Všech 2^28 kombinací je legální startovní stav (příznaky nemusí být „konzistentní" s registry).
- Příznak D je trvale 0 (binární aritmetika), I a B se neuvažují, S se neuvažuje.

## Povolené instrukce (dokumentované NMOS 6502, jen registry)

| typ | instrukce (opcode) |
|---|---|
| implied, 1 B | ASL A (0A), LSR A (4A), ROL A (2A), ROR A (6A), TAX (AA), TXA (8A), TAY (A8), TYA (98), INX (E8), DEX (CA), INY (C8), DEY (88), CLC (18), SEC (38), CLV (B8) |
| immediate, 2 B | ADC (69), SBC (E9), AND (29), ORA (09), EOR (49), LDA (A9), LDX (A2), LDY (A0), CMP (C9), CPX (E0), CPY (C0) |
| relativní skok, 2 B | BPL (10), BMI (30), BVC (50), BVS (70), BCC (90), BCS (B0), BNE (D0), BEQ (F0) |

Sémantika příznaků přesně podle 6502:

- ASL: C←bit7, A←A<<1; LSR: C←bit0, A←A>>1; ROL: A←(A<<1)|C, C←původní bit7; ROR: A←(A>>1)|(C<<7), C←původní bit0. Všechny nastavují N, Z podle výsledku.
- Txx, INx, DEx, LDx, AND, ORA, EOR: N, Z podle výsledku.
- ADC: `s = A + M + C`; C←s>255; V←((~(A^M)) & (A^s) & 0x80) != 0; A←s&255; N, Z.
- SBC: totéž co ADC s `M ^ 0xFF`.
- CMP/CPX/CPY: C←(R >= M); N, Z podle `(R - M) & 255`. V se nemění.
- CLC, SEC, CLV.
- Skoky: offset je znaménkový bajt relativně k adrese za instrukcí skoku. Skok se smí trefit kamkoli do `0..L`,
  i doprostřed jiné instrukce (operand se pak dekóduje jako opcode).

## Neplatnost (crash)

Běh z daného startu je **neplatný**, pokud:

- PC ukazuje na bajt, který není povolený opcode,
- instrukce přesahuje konec programu (operand by ležel na adrese ≥ L),
- cíl skoku leží mimo `0..L`,
- jedna iterace vykoná více než 65 536 instrukcí (považuje se za zaseknutí ve vnitřní smyčce).

Neplatný stav je „pohlcující" — orbita, která do něj spadne, nemá cyklus a nepočítá se.

## Metrika

Stavový přechod `f: stav → stav` (jedna iterace). Pro start `s` je `λ(s)` délka cyklu, do něhož orbita `s, f(s), f(f(s)), …` spadne, a `μ(s)` délka předperiody.

**P(program) = max λ(s) přes všech 2^28 startů.**
**P(L) = max P(program) přes všechny programy délky přesně L bajtů.**
