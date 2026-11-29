// Nezávislý model 6502 (podmnožina bez paměti) podle SPEC.md.
// Stav: A | X<<8 | Y<<16 | C<<24 | Z<<25 | N<<26 | V<<27

export const MAX_INSTR = 65536;

const IMPLIED = { 0x0a: 'ASL A', 0x4a: 'LSR A', 0x2a: 'ROL A', 0x6a: 'ROR A', 0xaa: 'TAX', 0x8a: 'TXA',
  0xa8: 'TAY', 0x98: 'TYA', 0xe8: 'INX', 0xca: 'DEX', 0xc8: 'INY', 0x88: 'DEY', 0x18: 'CLC', 0x38: 'SEC', 0xb8: 'CLV' };
const IMMEDIATE = { 0x69: 'ADC', 0xe9: 'SBC', 0x29: 'AND', 0x09: 'ORA', 0x49: 'EOR', 0xa9: 'LDA', 0xa2: 'LDX',
  0xa0: 'LDY', 0xc9: 'CMP', 0xe0: 'CPX', 0xc0: 'CPY' };
const BRANCH = { 0x10: 'BPL', 0x30: 'BMI', 0x50: 'BVC', 0x70: 'BVS', 0x90: 'BCC', 0xb0: 'BCS', 0xd0: 'BNE', 0xf0: 'BEQ' };

export function parseHex(hex) {
  const h = hex.replace(/^0x/i, '').replace(/\s+/g, '');
  if (h.length % 2 || /[^0-9a-f]/i.test(h)) throw new Error('bad hex: ' + hex);
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}

// Předdekódování: len[pc] (0 = neplatný), arg[pc] = operand nebo cíl skoku (-1 = cíl mimo 0..L).
function predecode(bytes) {
  const L = bytes.length;
  const op = new Int32Array(L + 1), arg = new Int32Array(L + 1), len = new Int32Array(L + 1);
  for (let pc = 0; pc < L; pc++) {
    const b = bytes[pc];
    if (b in IMPLIED) { op[pc] = b; len[pc] = 1; }
    else if (b in IMMEDIATE || b in BRANCH) {
      if (pc + 1 >= L) continue; // operand přesahuje konec -> neplatné
      op[pc] = b; len[pc] = 2;
      if (b in BRANCH) {
        const o = (bytes[pc + 1] << 24) >> 24;
        const t = pc + 2 + o;
        arg[pc] = (t >= 0 && t <= L) ? t : -1;
      } else arg[pc] = bytes[pc + 1];
    }
  }
  return { L, op, arg, len };
}

// Vrátí funkci f(state) -> nový stav nebo -1.
export function makeStepper(bytes) {
  const { L, op, arg, len } = predecode(bytes);
  return function f(s) {
    let A = s & 255, X = (s >>> 8) & 255, Y = (s >>> 16) & 255;
    let C = (s >>> 24) & 1, Z = (s >>> 25) & 1, N = (s >>> 26) & 1, V = (s >>> 27) & 1;
    let pc = 0, cnt = 0, t = 0, m = 0, r = 0;
    while (pc !== L) {
      if (++cnt > MAX_INSTR) return -1;
      const o = op[pc];
      const l = len[pc];
      if (l === 0) return -1;
      const a = arg[pc];
      let npc = pc + l;
      switch (o) {
        case 0x0a: C = A >> 7; A = (A << 1) & 255; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0x4a: C = A & 1; A = A >> 1; Z = A === 0 ? 1 : 0; N = 0; break;
        case 0x2a: t = A >> 7; A = ((A << 1) | C) & 255; C = t; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0x6a: t = A & 1; A = (A >> 1) | (C << 7); C = t; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0xaa: X = A; Z = X === 0 ? 1 : 0; N = X >> 7; break;
        case 0x8a: A = X; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0xa8: Y = A; Z = Y === 0 ? 1 : 0; N = Y >> 7; break;
        case 0x98: A = Y; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0xe8: X = (X + 1) & 255; Z = X === 0 ? 1 : 0; N = X >> 7; break;
        case 0xca: X = (X - 1) & 255; Z = X === 0 ? 1 : 0; N = X >> 7; break;
        case 0xc8: Y = (Y + 1) & 255; Z = Y === 0 ? 1 : 0; N = Y >> 7; break;
        case 0x88: Y = (Y - 1) & 255; Z = Y === 0 ? 1 : 0; N = Y >> 7; break;
        case 0x18: C = 0; break;
        case 0x38: C = 1; break;
        case 0xb8: V = 0; break;
        case 0xe9: m = a ^ 255; r = A + m + C; V = ((~(A ^ m)) & (A ^ r) & 0x80) !== 0 ? 1 : 0; C = r > 255 ? 1 : 0; A = r & 255; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0x69: m = a; r = A + m + C; V = ((~(A ^ m)) & (A ^ r) & 0x80) !== 0 ? 1 : 0; C = r > 255 ? 1 : 0; A = r & 255; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0x29: A &= a; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0x09: A |= a; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0x49: A ^= a; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0xa9: A = a; Z = A === 0 ? 1 : 0; N = A >> 7; break;
        case 0xa2: X = a; Z = X === 0 ? 1 : 0; N = X >> 7; break;
        case 0xa0: Y = a; Z = Y === 0 ? 1 : 0; N = Y >> 7; break;
        case 0xc9: C = A >= a ? 1 : 0; r = (A - a) & 255; Z = r === 0 ? 1 : 0; N = r >> 7; break;
        case 0xe0: C = X >= a ? 1 : 0; r = (X - a) & 255; Z = r === 0 ? 1 : 0; N = r >> 7; break;
        case 0xc0: C = Y >= a ? 1 : 0; r = (Y - a) & 255; Z = r === 0 ? 1 : 0; N = r >> 7; break;
        case 0x10: if (N === 0) { if (a < 0) return -1; npc = a; } break;
        case 0x30: if (N === 1) { if (a < 0) return -1; npc = a; } break;
        case 0x50: if (V === 0) { if (a < 0) return -1; npc = a; } break;
        case 0x70: if (V === 1) { if (a < 0) return -1; npc = a; } break;
        case 0x90: if (C === 0) { if (a < 0) return -1; npc = a; } break;
        case 0xb0: if (C === 1) { if (a < 0) return -1; npc = a; } break;
        case 0xd0: if (Z === 0) { if (a < 0) return -1; npc = a; } break;
        case 0xf0: if (Z === 1) { if (a < 0) return -1; npc = a; } break;
        default: return -1;
      }
      pc = npc;
    }
    return (A | (X << 8) | (Y << 16) | (C << 24) | (Z << 25) | (N << 26) | (V << 27)) >>> 0;
  };
}

export function step(bytes, state) {
  return makeStepper(bytes)(state);
}

const h2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
const h4 = (n) => n.toString(16).toUpperCase().padStart(4, '0');

export function disasm(bytes) {
  const L = bytes.length, out = [];
  let pc = 0;
  while (pc < L) {
    const b = bytes[pc], ad = h4(pc) + ': ';
    if (b in IMPLIED) { out.push(ad + IMPLIED[b]); pc += 1; }
    else if ((b in IMMEDIATE || b in BRANCH) && pc + 1 < L) {
      const v = bytes[pc + 1];
      if (b in IMMEDIATE) out.push(ad + IMMEDIATE[b] + ' #$' + h2(v));
      else out.push(ad + BRANCH[b] + ' $' + h4(pc + 2 + ((v << 24) >> 24)));
      pc += 2;
    } else { out.push(ad + '.byte $' + h2(b)); pc += 1; }
  }
  return out;
}
