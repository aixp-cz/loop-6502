// Busy beaver period pro 6502 — viz ../SPEC.md
use std::arch::x86_64::{_pdep_u32, _pext_u32};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

const CRASH: u32 = u32::MAX;
const MAXL: usize = 12;

// druhy instrukcí
const ASL: u8 = 0;
const LSR: u8 = 1;
const ROL: u8 = 2;
const ROR: u8 = 3;
const TAX: u8 = 4;
const TXA: u8 = 5;
const TAY: u8 = 6;
const TYA: u8 = 7;
const INX: u8 = 8;
const DEX: u8 = 9;
const INY: u8 = 10;
const DEY: u8 = 11;
const CLC: u8 = 12;
const SEC: u8 = 13;
const CLV: u8 = 14;
const ADC: u8 = 15;
const SBC: u8 = 16;
const AND: u8 = 17;
const ORA: u8 = 18;
const EOR: u8 = 19;
const LDA: u8 = 20;
const LDX: u8 = 21;
const LDY: u8 = 22;
const CMP: u8 = 23;
const CPX: u8 = 24;
const CPY: u8 = 25;
const BPL: u8 = 26;
const BMI: u8 = 27;
const BVC: u8 = 28;
const BVS: u8 = 29;
const BCC: u8 = 30;
const BCS: u8 = 31;
const BNE: u8 = 32;
const BEQ: u8 = 33;
const BAD: u8 = 255;

const IMPLIED: [(u8, u8); 15] = [
    (0x0A, ASL), (0x4A, LSR), (0x2A, ROL), (0x6A, ROR), (0xAA, TAX), (0x8A, TXA), (0xA8, TAY),
    (0x98, TYA), (0xE8, INX), (0xCA, DEX), (0xC8, INY), (0x88, DEY), (0x18, CLC), (0x38, SEC),
    (0xB8, CLV),
];
const IMMEDIATE: [(u8, u8); 11] = [
    (0x69, ADC), (0xE9, SBC), (0x29, AND), (0x09, ORA), (0x49, EOR), (0xA9, LDA), (0xA2, LDX),
    (0xA0, LDY), (0xC9, CMP), (0xE0, CPX), (0xC0, CPY),
];
const BRANCH: [(u8, u8); 8] = [
    (0x10, BPL), (0x30, BMI), (0x50, BVC), (0x70, BVS), (0x90, BCC), (0xB0, BCS), (0xD0, BNE),
    (0xF0, BEQ),
];

// bity čtených složek stavu
const RA: u8 = 1;
const RX: u8 = 2;
const RY: u8 = 4;
const RC: u8 = 8;
const RZ: u8 = 16;
const RN: u8 = 32;
const RV: u8 = 64;

fn reads(kind: u8) -> u8 {
    match kind {
        ASL | LSR | TAX | TAY | AND | ORA | EOR | CMP => RA,
        ROL | ROR | ADC | SBC => RA | RC,
        TXA | INX | DEX | CPX => RX,
        TYA | INY | DEY | CPY => RY,
        BPL | BMI => RN,
        BVC | BVS => RV,
        BCC | BCS => RC,
        BNE | BEQ => RZ,
        _ => 0,
    }
}

fn opcode_table() -> [(u8, u8); 256] {
    // (kind, len)
    let mut t = [(BAD, 0u8); 256];
    for (op, k) in IMPLIED { t[op as usize] = (k, 1); }
    for (op, k) in IMMEDIATE { t[op as usize] = (k, 2); }
    for (op, k) in BRANCH { t[op as usize] = (k, 2); }
    t
}

#[derive(Clone, Copy)]
struct Ins {
    kind: u8,
    arg: u8,
    next: u8, // pc po instrukci (bez skoku)
    tgt: u8,  // cíl skoku
}

#[derive(Clone)]
struct Prog {
    len: usize,
    dec: [Ins; MAXL + 1],
    mask: u32, // živé bity stavu
    bits: u32,
}

fn decode(bytes: &[u8], tab: &[(u8, u8); 256]) -> Prog {
    let len = bytes.len();
    let bad = Ins { kind: BAD, arg: 0, next: 0, tgt: 0 };
    let mut dec = [bad; MAXL + 1];
    let mut r = 0u8;
    for pc in 0..len {
        let (k, l) = tab[bytes[pc] as usize];
        if k == BAD || pc + l as usize > len { continue; }
        let arg = if l == 2 { bytes[pc + 1] } else { 0 };
        let next = pc + l as usize;
        let mut ins = Ins { kind: k, arg, next: next as u8, tgt: 0 };
        if k >= BPL {
            let t = next as i32 + (arg as i8) as i32;
            if t < 0 || t > len as i32 { continue; } // cíl mimo → neplatná instrukce
            ins.tgt = t as u8;
        }
        r |= reads(k);
        dec[pc] = ins;
    }
    let mut mask = 0u32;
    if r & RA != 0 { mask |= 0xFF; }
    if r & RX != 0 { mask |= 0xFF00; }
    if r & RY != 0 { mask |= 0xFF0000; }
    if r & RC != 0 { mask |= 1 << 24; }
    if r & RZ != 0 { mask |= 1 << 25; }
    if r & RN != 0 { mask |= 1 << 26; }
    if r & RV != 0 { mask |= 1 << 27; }
    Prog { len, dec, mask, bits: mask.count_ones() }
}

#[inline(always)]
fn iterate(p: &Prog, s: u32) -> u32 {
    let mut a = s & 0xFF;
    let mut x = (s >> 8) & 0xFF;
    let mut y = (s >> 16) & 0xFF;
    let mut c = (s >> 24) & 1;
    let mut z = (s >> 25) & 1;
    let mut n = (s >> 26) & 1;
    let mut v = (s >> 27) & 1;
    let mut pc = 0usize;
    let mut steps = 0u32;
    let len = p.len;
    macro_rules! nz { ($r:expr) => {{ let r = $r; z = (r == 0) as u32; n = r >> 7; }}; }
    while pc != len {
        let i = unsafe { *p.dec.get_unchecked(pc) };
        steps += 1;
        if steps > 65536 { return CRASH; }
        let m = i.arg as u32;
        pc = i.next as usize;
        match i.kind {
            ASL => { c = a >> 7; a = (a << 1) & 0xFF; nz!(a); }
            LSR => { c = a & 1; a >>= 1; nz!(a); }
            ROL => { let t = (a << 1) | c; c = a >> 7; a = t & 0xFF; nz!(a); }
            ROR => { let t = (a >> 1) | (c << 7); c = a & 1; a = t; nz!(a); }
            TAX => { x = a; nz!(x); }
            TXA => { a = x; nz!(a); }
            TAY => { y = a; nz!(y); }
            TYA => { a = y; nz!(a); }
            INX => { x = (x + 1) & 0xFF; nz!(x); }
            DEX => { x = x.wrapping_sub(1) & 0xFF; nz!(x); }
            INY => { y = (y + 1) & 0xFF; nz!(y); }
            DEY => { y = y.wrapping_sub(1) & 0xFF; nz!(y); }
            CLC => c = 0,
            SEC => c = 1,
            CLV => v = 0,
            ADC | SBC => {
                let mm = if i.kind == SBC { m ^ 0xFF } else { m };
                let sum = a + mm + c;
                c = sum >> 8;
                v = ((!(a ^ mm)) & (a ^ sum) & 0x80) >> 7;
                a = sum & 0xFF;
                nz!(a);
            }
            AND => { a &= m; nz!(a); }
            ORA => { a |= m; nz!(a); }
            EOR => { a ^= m; nz!(a); }
            LDA => { a = m; nz!(a); }
            LDX => { x = m; nz!(x); }
            LDY => { y = m; nz!(y); }
            CMP => { c = (a >= m) as u32; nz!(a.wrapping_sub(m) & 0xFF); }
            CPX => { c = (x >= m) as u32; nz!(x.wrapping_sub(m) & 0xFF); }
            CPY => { c = (y >= m) as u32; nz!(y.wrapping_sub(m) & 0xFF); }
            BPL => if n == 0 { pc = i.tgt as usize },
            BMI => if n != 0 { pc = i.tgt as usize },
            BVC => if v == 0 { pc = i.tgt as usize },
            BVS => if v != 0 { pc = i.tgt as usize },
            BCC => if c == 0 { pc = i.tgt as usize },
            BCS => if c != 0 { pc = i.tgt as usize },
            BNE => if z == 0 { pc = i.tgt as usize },
            BEQ => if z != 0 { pc = i.tgt as usize },
            _ => return CRASH,
        }
    }
    (a | (x << 8) | (y << 16) | (c << 24) | (z << 25) | (n << 26) | (v << 27)) & p.mask
}

/// Brent; None = nevyřešeno do `cap` kroků, Some(0) = crash
fn brent(p: &Prog, start: u32, cap: u64) -> Option<u32> {
    let mut power = 1u64;
    let mut lam = 1u64;
    let mut tort = start;
    let mut hare = iterate(p, start);
    let mut steps = 1u64;
    while tort != hare {
        if hare == CRASH { return Some(0); }
        if power == lam { tort = hare; power *= 2; lam = 0; }
        hare = iterate(p, hare);
        lam += 1;
        steps += 1;
        if steps > cap { return None; }
    }
    if hare == CRASH { return Some(0); }
    Some(lam as u32)
}

/// Přesná analýza celého (redukovaného) funkcionálního grafu.
/// Vrací (max λ, stav na nejdelším cyklu, census délka→počet, počet crash procházek).
#[target_feature(enable = "bmi2")]
unsafe fn exact(p: &Prog, stamps: &mut Vec<u32>, want_census: bool) -> (u32, u32, BTreeMap<u32, u64>) {
    let n = 1usize << p.bits;
    if stamps.len() < n { stamps.resize(n, 0); }
    stamps[..n].fill(0);
    let mut census = BTreeMap::new();
    let mut best = 0u32;
    let mut best_state = 0u32;
    let mut w = 0u32;
    for idx in 0..n as u32 {
        if *stamps.get_unchecked(idx as usize) != 0 { continue; }
        w += 1;
        let mut s = _pdep_u32(idx, p.mask);
        loop {
            let i = _pext_u32(s, p.mask) as usize;
            let st = *stamps.get_unchecked(i);
            if st == w {
                // nový cyklus
                let mut lam = 1u32;
                let mut t = iterate(p, s);
                while t != s { t = iterate(p, t); lam += 1; }
                if lam > best { best = lam; best_state = s; }
                if want_census { *census.entry(lam).or_insert(0u64) += 1; }
                break;
            }
            if st != 0 { break; }
            *stamps.get_unchecked_mut(i) = w;
            s = iterate(p, s);
            if s == CRASH { break; }
        }
    }
    (best, best_state, census)
}

fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{:02x}", x)).collect() }

fn parse_hex(s: &str) -> Vec<u8> {
    (0..s.len() / 2).map(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).unwrap()).collect()
}

struct Shared {
    hist: BTreeMap<u32, u64>, // P → počet programů
    top: Vec<(u32, Vec<u8>, u32)>, // (P, bajty, stav)
    unresolved: Vec<Vec<u8>>,
    n_total: u64,
    n_skipped: u64,
    n_exact: u64,
    n_sampled: u64,
    n_rot: u64,
}

struct Cfg {
    l: usize,
    threshold: u64, // programy s 2^bits <= threshold se přeskakují
    bexact: u32,
    cap: u64,
    topn: usize,
    imms: Vec<u8>,
}

struct Local {
    stamps: Vec<u32>,
    hist: BTreeMap<u32, u64>,
    top: Vec<(u32, Vec<u8>, u32)>,
    unresolved: Vec<Vec<u8>>,
    n_total: u64,
    n_skipped: u64,
    n_exact: u64,
    n_sampled: u64,
    n_rot: u64,
}

const STARTS: [u32; 8] = [
    0x0000001, 0x1C3175A, 0x0FFFFFF, 0x2A55AA5, 0x5800180, 0x7123456, 0x9FEDCBA, 0xC010203,
];

fn is_rot_canonical(bytes: &[u8], bounds: &[usize]) -> bool {
    // bounds = začátky instrukcí; program bez skoků
    let l = bytes.len();
    for &b in &bounds[1..] {
        for k in 0..l {
            let x = bytes[(b + k) % l];
            if x < bytes[k] { return false; }
            if x > bytes[k] { break; }
        }
    }
    true
}

fn evaluate(cfg: &Cfg, tab: &[(u8, u8); 256], bytes: &[u8], loc: &mut Local) {
    loc.n_total += 1;
    let p = decode(bytes, tab);
    if p.bits < 63 && (1u64 << p.bits) <= cfg.threshold { loc.n_skipped += 1; return; }
    let (lam, st);
    if p.bits <= cfg.bexact {
        let (b, s, _) = unsafe { exact(&p, &mut loc.stamps, false) };
        lam = b; st = s;
        loc.n_exact += 1;
    } else {
        let mut b = 0u32; let mut s = 0u32; let mut unres = false;
        for &s0 in &STARTS {
            match brent(&p, s0 & p.mask, cfg.cap) {
                Some(l) => if l > b { b = l; s = s0 & p.mask; },
                None => { unres = true; break; }
            }
        }
        loc.n_sampled += 1;
        if unres { loc.unresolved.push(bytes.to_vec()); return; }
        lam = b; st = s;
    }
    *loc.hist.entry(lam).or_insert(0) += 1;
    if lam as u64 > cfg.threshold {
        loc.top.push((lam, bytes.to_vec(), st));
        if loc.top.len() > 4 * cfg.topn {
            loc.top.sort_by(|a, b| b.0.cmp(&a.0));
            loc.top.truncate(cfg.topn);
        }
    }
}

fn rec(cfg: &Cfg, tab: &[(u8, u8); 256], bytes: &mut Vec<u8>, bounds: &mut Vec<usize>, has_branch: bool, loc: &mut Local) {
    let pos = bytes.len();
    if pos == cfg.l {
        if !has_branch && !is_rot_canonical(bytes, bounds) { loc.n_rot += 1; return; }
        evaluate(cfg, tab, bytes, loc);
        return;
    }
    bounds.push(pos);
    for (op, _) in IMPLIED {
        bytes.push(op);
        rec(cfg, tab, bytes, bounds, has_branch, loc);
        bytes.pop();
    }
    if pos + 2 <= cfg.l {
        for (op, _) in IMMEDIATE {
            for &v in &cfg.imms {
                bytes.push(op); bytes.push(v);
                rec(cfg, tab, bytes, bounds, has_branch, loc);
                bytes.pop(); bytes.pop();
            }
        }
        for (op, _) in BRANCH {
            for t in 0..=cfg.l as i32 {
                let off = t - (pos as i32 + 2);
                bytes.push(op); bytes.push(off as i8 as u8);
                rec(cfg, tab, bytes, bounds, true, loc);
                bytes.pop(); bytes.pop();
            }
        }
    }
    bounds.pop();
}

fn first_units(cfg: &Cfg) -> Vec<Vec<u8>> {
    let mut u = vec![];
    for (op, _) in IMPLIED { u.push(vec![op]); }
    if cfg.l >= 2 {
        for (op, _) in IMMEDIATE { for &v in &cfg.imms { u.push(vec![op, v]); } }
        for (op, _) in BRANCH {
            for t in 0..=cfg.l as i32 { u.push(vec![op, (t - 2) as i8 as u8]); }
        }
    }
    u
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let tab = opcode_table();
    if args.len() >= 3 && (args[1] == "exact" || args[1] == "exactfull") {
        let bytes = parse_hex(&args[2]);
        let mut p = decode(&bytes, &tab);
        if args[1] == "exactfull" { p.mask = 0x0FFFFFFF; p.bits = 28; }
        let mut stamps = vec![];
        let t0 = std::time::Instant::now();
        let (b, s, census) = unsafe { exact(&p, &mut stamps, true) };
        let mut c: Vec<_> = census.into_iter().collect();
        c.reverse();
        let cs: Vec<String> = c.iter().take(40).map(|(l, n)| format!("[{},{}]", l, n)).collect();
        println!(
            "{{\"hex\":\"{}\",\"bits\":{},\"mask\":\"0x{:07x}\",\"maxLambda\":{},\"state\":\"0x{:07x}\",\"cycles\":[{}],\"ms\":{}}}",
            args[2], p.bits, p.mask, b, s, cs.join(","), t0.elapsed().as_millis()
        );
        return;
    }
    if args.len() >= 4 && args[1] == "seq" {
        // výpis prvních n výstupů A z daného stavu
        let bytes = parse_hex(&args[2]);
        let mut p = decode(&bytes, &tab);
        p.mask = 0x0FFFFFFF;
        let mut s = u32::from_str_radix(args[3].trim_start_matches("0x"), 16).unwrap();
        let n: usize = args.get(4).map(|x| x.parse().unwrap()).unwrap_or(32);
        let mut out = vec![];
        for _ in 0..n { s = iterate(&p, s); out.push(format!("{}", s)); }
        println!("{}", out.join(" "));
        return;
    }
    // search L threshold bexact cap [topn] [imms: all | seznam hex oddělený čárkami]
    let l: usize = args[2].parse().unwrap();
    let threshold: u64 = args[3].parse().unwrap();
    let bexact: u32 = args[4].parse().unwrap();
    let cap: u64 = args[5].parse().unwrap();
    let topn: usize = args.get(6).map(|x| x.parse().unwrap()).unwrap_or(200);
    let imms: Vec<u8> = match args.get(7).map(|s| s.as_str()) {
        None | Some("all") => (0..=255).collect(),
        Some(s) => s.split(',').map(|x| u8::from_str_radix(x, 16).unwrap()).collect(),
    };
    let cfg = Arc::new(Cfg { l, threshold, bexact, cap, topn, imms });
    let units = Arc::new(first_units(&cfg));
    let next = Arc::new(AtomicUsize::new(0));
    let shared = Arc::new(Mutex::new(Shared {
        hist: BTreeMap::new(), top: vec![], unresolved: vec![],
        n_total: 0, n_skipped: 0, n_exact: 0, n_sampled: 0, n_rot: 0,
    }));
    let t0 = std::time::Instant::now();
    let nthreads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(8);
    let mut hs = vec![];
    for _ in 0..nthreads {
        let (cfg, units, next, shared) = (cfg.clone(), units.clone(), next.clone(), shared.clone());
        hs.push(std::thread::spawn(move || {
            let tab = opcode_table();
            let mut loc = Local {
                stamps: vec![], hist: BTreeMap::new(), top: vec![], unresolved: vec![],
                n_total: 0, n_skipped: 0, n_exact: 0, n_sampled: 0, n_rot: 0,
            };
            loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                if i >= units.len() { break; }
                let u = &units[i];
                if u.len() > cfg.l { continue; }
                let mut bytes = u.clone();
                let mut bounds = vec![0usize];
                let hb = tab[u[0] as usize].0 >= BPL;
                rec(&cfg, &tab, &mut bytes, &mut bounds, hb, &mut loc);
            }
            let mut sh = shared.lock().unwrap();
            for (k, v) in loc.hist { *sh.hist.entry(k).or_insert(0) += v; }
            sh.top.extend(loc.top);
            sh.unresolved.extend(loc.unresolved);
            sh.n_total += loc.n_total; sh.n_skipped += loc.n_skipped;
            sh.n_exact += loc.n_exact; sh.n_sampled += loc.n_sampled; sh.n_rot += loc.n_rot;
        }));
    }
    for h in hs { h.join().unwrap(); }
    let mut sh = shared.lock().unwrap();
    sh.top.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    sh.top.truncate(topn);
    println!("# L={} threshold={} bexact={} cap={} imms={} time={:.1}s", l, threshold, bexact, cap, cfg.imms.len(), t0.elapsed().as_secs_f64());
    println!("# programs={} rot_dups_skipped={} bound_skipped={} exact={} sampled={} unresolved={}",
        sh.n_total, sh.n_rot, sh.n_skipped, sh.n_exact, sh.n_sampled, sh.unresolved.len());
    println!("# histogram (top 15 hodnot P: počet programů)");
    for (k, v) in sh.hist.iter().rev().take(15) { println!("#   {} : {}", k, v); }
    for (lam, b, st) in &sh.top { println!("{} {} 0x{:07x}", lam, hex(b), st); }
    for b in &sh.unresolved { println!("UNRESOLVED {}", hex(b)); }
}
