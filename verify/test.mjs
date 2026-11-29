import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { step, disasm, parseHex } from './cpu.mjs';

const pack = (A = 0, X = 0, Y = 0, C = 0, Z = 0, N = 0, V = 0) =>
  (A | (X << 8) | (Y << 16) | (C << 24) | (Z << 25) | (N << 26) | (V << 27)) >>> 0;
const unpack = (s) => ({ A: s & 255, X: (s >>> 8) & 255, Y: (s >>> 16) & 255,
  C: (s >>> 24) & 1, Z: (s >>> 25) & 1, N: (s >>> 26) & 1, V: (s >>> 27) & 1 });
const run = (hex, s) => { const r = step(parseHex(hex), s); return r < 0 ? -1 : unpack(r); };

test('ASL/LSR/ROL/ROR', () => {
  assert.deepEqual(run('0a', pack(0x81)), { A: 2, X: 0, Y: 0, C: 1, Z: 0, N: 0, V: 0 });
  assert.deepEqual(run('0a', pack(0x80)), { A: 0, X: 0, Y: 0, C: 1, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('0a', pack(0x40)), { A: 0x80, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('4a', pack(0x03, 0, 0, 0, 0, 1)), { A: 1, X: 0, Y: 0, C: 1, Z: 0, N: 0, V: 0 });
  assert.deepEqual(run('4a', pack(0x01)), { A: 0, X: 0, Y: 0, C: 1, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('2a', pack(0x80, 0, 0, 1)), { A: 1, X: 0, Y: 0, C: 1, Z: 0, N: 0, V: 0 });
  assert.deepEqual(run('2a', pack(0x40, 0, 0, 1)), { A: 0x81, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('6a', pack(0x01, 0, 0, 1)), { A: 0x80, X: 0, Y: 0, C: 1, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('6a', pack(0x00, 0, 0, 0)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 });
});

test('transfers, inc/dec', () => {
  assert.deepEqual(run('aa', pack(0x90)), { A: 0x90, X: 0x90, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('8a', pack(0, 0)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('a8', pack(5)), { A: 5, X: 0, Y: 5, C: 0, Z: 0, N: 0, V: 0 });
  assert.deepEqual(run('98', pack(0, 0, 0x80)), { A: 0x80, X: 0, Y: 0x80, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('e8', pack(0, 255)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('ca', pack(0, 0)), { A: 0, X: 255, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('c8', pack(0, 0, 127)), { A: 0, X: 0, Y: 128, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('88', pack(0, 0, 1)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 });
  // INX nemění C ani V
  assert.deepEqual(run('e8', pack(0, 1, 0, 1, 0, 0, 1)), { A: 0, X: 2, Y: 0, C: 1, Z: 0, N: 0, V: 1 });
});

test('CLC SEC CLV', () => {
  assert.equal(run('18', pack(0, 0, 0, 1, 1, 1, 1)).C, 0);
  assert.equal(run('38', pack()).C, 1);
  const r = run('b8', pack(0, 0, 0, 1, 1, 1, 1));
  assert.deepEqual(r, { A: 0, X: 0, Y: 0, C: 1, Z: 1, N: 1, V: 0 });
});

test('logic and loads', () => {
  assert.deepEqual(run('29f0', pack(0x1f)), { A: 0x10, X: 0, Y: 0, C: 0, Z: 0, N: 0, V: 0 });
  assert.deepEqual(run('290f', pack(0xf0)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('0980', pack(1)), { A: 0x81, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('49ff', pack(0xff)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('a980', pack()), { A: 0x80, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('a200', pack(0, 5, 0, 0, 0, 1)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('a07f', pack()), { A: 0, X: 0, Y: 0x7f, C: 0, Z: 0, N: 0, V: 0 });
});

test('ADC incl. V', () => {
  assert.deepEqual(run('6901', pack(0x7f)), { A: 0x80, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 1 });
  assert.deepEqual(run('6980', pack(0x80)), { A: 0, X: 0, Y: 0, C: 1, Z: 1, N: 0, V: 1 });
  assert.deepEqual(run('69ff', pack(0x01)), { A: 0, X: 0, Y: 0, C: 1, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('6900', pack(0xff, 0, 0, 1)), { A: 0, X: 0, Y: 0, C: 1, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('6950', pack(0x50)), { A: 0xa0, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 1 });
  assert.deepEqual(run('6910', pack(0x10, 0, 0, 1, 0, 0, 1)), { A: 0x21, X: 0, Y: 0, C: 0, Z: 0, N: 0, V: 0 });
  assert.deepEqual(run('697f', pack(0x00, 0, 0, 1)), { A: 0x80, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 1 });
  assert.deepEqual(run('69ff', pack(0x80)), { A: 0x7f, X: 0, Y: 0, C: 1, Z: 0, N: 0, V: 1 });
});

test('SBC incl. V', () => {
  assert.deepEqual(run('e901', pack(0x80, 0, 0, 1)), { A: 0x7f, X: 0, Y: 0, C: 1, Z: 0, N: 0, V: 1 });
  assert.deepEqual(run('e901', pack(0x00, 0, 0, 1)), { A: 0xff, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('e901', pack(0x01, 0, 0, 1)), { A: 0, X: 0, Y: 0, C: 1, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('e901', pack(0x01, 0, 0, 0)), { A: 0xff, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('e980', pack(0x7f, 0, 0, 1)), { A: 0xff, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 1 });
  assert.deepEqual(run('e9ff', pack(0x00, 0, 0, 1)), { A: 1, X: 0, Y: 0, C: 0, Z: 0, N: 0, V: 0 });
});

test('CMP/CPX/CPY', () => {
  assert.deepEqual(run('c905', pack(5, 0, 0, 0, 0, 1, 1)), { A: 5, X: 0, Y: 0, C: 1, Z: 1, N: 0, V: 1 });
  assert.deepEqual(run('c906', pack(5)), { A: 5, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('c904', pack(5)), { A: 5, X: 0, Y: 0, C: 1, Z: 0, N: 0, V: 0 });
  assert.deepEqual(run('c901', pack(0x80)), { A: 0x80, X: 0, Y: 0, C: 1, Z: 0, N: 0, V: 0 });
  assert.deepEqual(run('c980', pack(0x01)), { A: 1, X: 0, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('e003', pack(0, 3)), { A: 0, X: 3, Y: 0, C: 1, Z: 1, N: 0, V: 0 });
  assert.deepEqual(run('e004', pack(0, 3)), { A: 0, X: 3, Y: 0, C: 0, Z: 0, N: 1, V: 0 });
  assert.deepEqual(run('c002', pack(0, 0, 3)), { A: 0, X: 0, Y: 3, C: 1, Z: 0, N: 0, V: 0 });
});

test('branches', () => {
  // BNE +1 přeskočí INY (c8) pokud Z=0; INX před tím mění Z
  assert.equal(run('e8d001c8', pack(0, 1)).Y, 0);
  assert.equal(run('e8d001c8', pack(0, 255)).Y, 1);
  // každý skok, taken vs not taken, přeskakuje INY
  const cases = [['10', { N: 0 }, { N: 1 }], ['30', { N: 1 }, { N: 0 }], ['50', { V: 0 }, { V: 1 }],
    ['70', { V: 1 }, { V: 0 }], ['90', { C: 0 }, { C: 1 }], ['b0', { C: 1 }, { C: 0 }],
    ['d0', { Z: 0 }, { Z: 1 }], ['f0', { Z: 1 }, { Z: 0 }]];
  for (const [opc, taken, notTaken] of cases) {
    const mk = (o) => pack(0, 0, 0, o.C ?? 0, o.Z ?? 0, o.N ?? 0, o.V ?? 0);
    // Pozn.: pro 'taken' stavy s výchozími nulami musíme dodat přesně požadované příznaky
    const base = (o) => mk({ C: 0, Z: 0, N: 0, V: 0, ...o });
    assert.equal(run(opc + '01c8', base(taken)).Y, 0, opc + ' taken');
    assert.equal(run(opc + '01c8', base(notTaken)).Y, 1, opc + ' not taken');
  }
  // skok na konec (target == L) je platný, ukončí iteraci
  assert.deepEqual(run('f002c8c8', pack(0, 0, 0, 0, 1)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 });
  assert.equal(run('f001c8', pack(0, 0, 0, 0, 1)).Y, 0);
  // záporný offset: smyčka DEX; BNE -3 (d0 fd) končí s X=0
  const r = run('cad0fd', pack(0, 5));
  assert.equal(r.X, 0); assert.equal(r.Z, 1);
});

test('branch into the middle of an instruction', () => {
  // SEC; BCS +1; LDA #$E8 ... skok míří na operand e8 = INX
  // a9 e8 jako 2B instrukce; skok na adresu 3 = e8 (INX)
  // 38 b0 01 a9 e8 : adresy 0:SEC 1:BCS ->4 ; 4 = e8 INX
  const r = run('38b001a9e8', pack(0x00, 0));
  assert.equal(r.X, 1); assert.equal(r.A, 0);
  // not taken: LDA #$E8 se provede, pak PC=5=L
  const r2 = run('18b001a9e8', pack(0x00, 0, 0, 1));
  assert.equal(r2.A, 0xe8); assert.equal(r2.X, 0);
  // skok doprostřed, kde operand je neplatný opcode -> crash
  assert.equal(run('38b001a900', pack()), -1);
  // skok doprostřed na operand, který je rel. skok
  // 38 b0 01 e0 90 -> skok na adr 4 (0x90 BCC) s operandem chybějícím -> přesahuje konec -> crash
  assert.equal(run('38b001e090', pack()), -1);
});

test('crash cases', () => {
  assert.equal(run('00', pack()), -1);           // neplatný opcode (BRK)
  assert.equal(run('ea', pack()), -1);           // NOP není povoleno
  assert.equal(run('a9', pack()), -1);           // chybí operand
  assert.equal(run('e869', pack()), -1);         // operand přesahuje konec
  assert.equal(run('d010', pack()), -1);         // skok mimo (taken): Z=0, cíl 0x12 > L
  assert.deepEqual(run('d010', pack(0, 0, 0, 0, 1)), { A: 0, X: 0, Y: 0, C: 0, Z: 1, N: 0, V: 0 }); // not taken: OK
  assert.equal(run('d0fc', pack()), -1);         // cíl -2 < 0
});

test('instruction limit 65536', () => {
  // 38 b0 fe : SEC; BCS *-0 -> nekonečná smyčka na adrese 1 -> crash po 65536 instrukcích
  assert.equal(run('38b0fe', pack()), -1);
  // smyčka DEX; BNE -3 z X=0 trvá 256 průchodů * 2 = 512 instrukcí -> OK
  assert.notEqual(run('cad0fd', pack(0, 0)), -1);
  // e8 d0 fd c8 c0 00 d0 f8 : vnitřní smyčka 512 instr + INY + CPY + BNE = 515 instr/průchod
  const prog = 'e8d0fdc8c000d0f8';
  assert.equal(run(prog, pack(0, 0, 128)), -1);   // 128 průchodů = 65920 > 65536
  assert.equal(run(prog, pack(0, 0, 0)), -1);
  const ok = run(prog, pack(0, 0, 129));          // 127 průchodů = 65405
  assert.notEqual(ok, -1); assert.equal(ok.Y, 0); assert.equal(ok.X, 0);
});

test('disasm', () => {
  const d = disasm(parseHex('2ae8d001c8'));
  assert.deepEqual(d, ['0000: ROL A', '0001: INX', '0002: BNE $0005', '0004: INY']);
  assert.deepEqual(disasm(parseHex('69')), ['0000: .byte $69']);
  assert.deepEqual(disasm(parseHex('a9ff10fe')), ['0000: LDA #$FF', '0002: BPL $0002']);
});

const VERIFY = fileURLToPath(new URL('./verify.mjs', import.meta.url));
const full = (hex) => JSON.parse(execFileSync(process.execPath, [VERIFY, hex, '--full'], { encoding: 'utf8' }));
const start = (hex, s) => JSON.parse(execFileSync(process.execPath, [VERIFY, hex, '--start', String(s)], { encoding: 'utf8' }));

test('--start Brent', () => {
  assert.equal(start('e8', 5).lambda, 256);
  assert.equal(start('ff', 5).lambda, 0);
  assert.equal(start('2ae8', '0x0').lambda, 256);
});

test('known periods (--full)', { timeout: 600000 }, () => {
  const a = full('e8');
  assert.equal(a.maxLambda, 256); assert.equal(a.crashStates, 0);
  const b = full('2ae8');
  assert.equal(b.maxLambda, 2304);
  assert.equal(start('2ae8', b.maxLambdaStart).lambda, 2304);
  const c = full('e8d001c8');
  assert.equal(c.maxLambda, 65536);
  assert.equal(start('e8d001c8', c.maxLambdaStart).lambda, 65536);
});
