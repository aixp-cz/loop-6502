import { parseHex, makeStepper } from './cpu.mjs';

const args = process.argv.slice(2);
const si = args.indexOf('--start');
const hex = args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1));
if (hex === undefined) { console.error('usage: verify.mjs <hex> (--start N | --full)'); process.exit(2); }
const bytes = parseHex(hex);
const f = makeStepper(bytes);

if (args.includes('--full')) {
  const N = 1 << 28;
  const mark = new Uint8Array(N); // 0 nenavštíveno, 1 v procházce, 2 hotovo (OK), 3 hotovo (crash)
  let maxLambda = 0, maxLambdaStart = -1, crashStates = 0;
  const cyc = new Map();
  for (let st = 0; st < N; st++) {
    if (mark[st] !== 0) continue;
    let s = st, end = 2;
    for (;;) {
      if (mark[s] === 1) { // nový cyklus: spočti délku
        let l = 1, u = f(s);
        while (u !== s) { u = f(u); l++; }
        cyc.set(l, (cyc.get(l) || 0) + 1);
        if (l > maxLambda) { maxLambda = l; maxLambdaStart = s; }
        break;
      }
      if (mark[s] >= 2) { end = mark[s]; break; }
      mark[s] = 1;
      const n = f(s);
      if (n < 0) { end = 3; break; }
      s = n;
    }
    // druhý průchod: přemaluj na výslednou barvu
    s = st;
    while (s >= 0 && mark[s] === 1) {
      mark[s] = end;
      if (end === 3) crashStates++;
      s = f(s);
    }
  }
  const cycles = [...cyc.entries()].sort((a, b) => b[0] - a[0]);
  console.log(JSON.stringify({ hex, maxLambda, maxLambdaStart, cycles, crashStates }));
} else {
  if (si < 0) { console.error('need --start or --full'); process.exit(2); }
  const start = Number(args[si + 1]);
  if (!Number.isInteger(start) || start < 0 || start >= 1 << 28) { console.error('bad start'); process.exit(2); }
  // Brent
  let power = 1, lam = 1, tortoise = start, hare = f(start);
  while (hare >= 0 && tortoise !== hare) {
    if (power === lam) { tortoise = hare; power *= 2; lam = 0; }
    hare = f(hare); lam++;
  }
  let mu = 0;
  if (hare < 0) { // crash: mu = počet platných iterací před pádem
    let s = start;
    while (f(s) >= 0) { s = f(s); mu++; }
    console.log(JSON.stringify({ hex, start, mu, lambda: 0 }));
  } else {
    let t = start, h = start;
    for (let k = 0; k < lam; k++) h = f(h);
    while (t !== h) { t = f(t); h = f(h); mu++; }
    console.log(JSON.stringify({ hex, start, mu, lambda: lam }));
  }
}
