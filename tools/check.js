#!/usr/bin/env node
/* Crystal Field Day! answer check.
   Usage: ~/.local/node/bin/node tools/check.js [questionsPerKind]
   Loads the CORE block of index.html (data + question makers) in Node, then re-derives every keyed answer with
   independent code written here, not the game's own helpers:
     · names, formulas, charges, coordination numbers, oxidation states and d counts from its own tables (atomic numbers)
     · unpaired electrons from an energy model (orbital energies vs. pairing energy), electron by electron
     · geometric isomers and chirality by brute force over the symmetry operations of the octahedron / square / tetrahedron
     · colors, wavelengths and Δ from its own constants
   and checks every generated question: answer among the options, no duplicate options, a why-not for every wrong
   option, a hint and a why, a known video / OpenStax section. Exit code 1 on any failure. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const core = html.slice(html.indexOf('/*CORE-START*/'), html.indexOf('/*CORE-END*/'));
const settings = html.slice(html.indexOf('const READ='), html.indexOf('/*CORE-START*/'));
const N = +process.argv[2] || 3000;

/* fmt + sf counting from the shared chemparse.v2.js when the clone is next door, else a local copy */
const sandbox = { console, Math, Number, String, Object, Array, Set, Map, JSON, isNaN, window: {} };
const cpPath = path.join(ROOT, '..', 'games', 'brand', 'chemparse.v2.js');
if (fs.existsSync(cpPath)) { vm.runInNewContext(fs.readFileSync(cpPath, 'utf8'), sandbox); }
const CP = sandbox.window.ChemParse || sandbox.ChemParse;
if (!CP) { console.error('chemparse.v2.js not found next to this repo (../games/brand)'); process.exit(1); }
sandbox.fmt = (x, s = 3) => CP.fmt(x, s);
vm.runInNewContext(settings + core + '\n;Object.assign(globalThis,{CX,LIG,MET,CTR,SALTS,ITEMS,GEN,LEVELS,SERIES,COLORS,NM,READ,VIDEO_FOR,OCT,SQ,itemF,ionF,isoSVG,fillKey,spinUsed,kJfromNm,nmFromkJ,sfAmbigOK,sfTip,MU});', sandbox);
const G = sandbox;

let fails = 0, checks = 0; const seenFail = new Set();
function ok(cond, msg) { checks++; if (!cond) { fails++; if (!seenFail.has(msg) && seenFail.size < 60) { seenFail.add(msg); console.log('FAIL  ' + msg); } } }

/* ---------------- independent tables ---------------- */
const Z = { Ti: 22, V: 23, Cr: 24, Mn: 25, Fe: 26, Co: 27, Ni: 28, Cu: 29, Zn: 30, Pd: 46, Ag: 47, Pt: 78, Au: 79, Sn: 50, Pb: 82 };
const dOf = (m, ox) => (Z[m] < 37 ? Z[m] - 18 : Z[m] < 55 ? Z[m] - 36 : Z[m] - 68) - ox;   /* valence electrons beyond the noble-gas (+4f) core, all counted as d in the ion */
const L2 = {   /* charge, donor atoms, root name, everyday name */
  NH3: [0, 1, 'ammine'], H2O: [0, 1, 'aqua'], Cl: [-1, 1, 'chloro'], F: [-1, 1, 'fluoro'], Br: [-1, 1, 'bromo'], I: [-1, 1, 'iodo'], CN: [-1, 1, 'cyano'],
  CO: [0, 1, 'carbonyl'], OH: [-1, 1, 'hydroxo'], NO2: [-1, 1, 'nitro'], en: [0, 2, 'ethylenediamine'], ox: [-2, 2, 'oxalato'], EDTA: [-4, 6, 'ethylenediaminetetraacetato'] };
const MN = { Ti: ['titanium', 'titanate'], V: ['vanadium', 'vanadate'], Cr: ['chromium', 'chromate'], Mn: ['manganese', 'manganate'], Fe: ['iron', 'ferrate'], Co: ['cobalt', 'cobaltate'],
  Ni: ['nickel', 'nickelate'], Cu: ['copper', 'cuprate'], Zn: ['zinc', 'zincate'], Pd: ['palladium', 'palladate'], Ag: ['silver', 'argentate'], Pt: ['platinum', 'platinate'], Au: ['gold', 'aurate'], Sn: ['tin', 'stannate'], Pb: ['lead', 'plumbate'] };
const C2 = { K: [1, 'potassium'], Na: [1, 'sodium'], Cl: [-1, 'chloride'], Br: [-1, 'bromide'], NO3: [-1, 'nitrate'], SO4: [-2, 'sulfate'] };
const R = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const simple = ['', '', 'di', 'tri', 'tetra', 'penta', 'hexa'], multi = ['', '', 'bis', 'tris'];
const CNG = { oct: 6, tet: 4, sq: 4, lin: 2 };
const qOf = c => c.ox + c.L.reduce((s, [k, n]) => s + L2[k][0] * n, 0);
function name2(c) {
  const parts = c.L.map(([k, n]) => { const root = L2[k][2], long = k === 'en' || k === 'EDTA';
    return { root, txt: long ? (n === 1 ? (k === 'EDTA' ? root : '(' + root + ')') : multi[n] + '(' + root + ')') : simple[n] + root }; });
  parts.sort((a, b) => a.root.localeCompare(b.root));
  return parts.map(p => p.txt).join('') + (qOf(c) < 0 ? MN[c.m][1] : MN[c.m][0]) + '(' + R[c.ox] + ')';
}
/* unpaired electrons: place electrons one at a time where the energy cost is lowest (orbital energy, + P if pairing) */
const E = { oct: { high: [[0, 0, 0, 0.5, 0.5], 1], low: [[0, 0, 0, 2, 2], 1] }, tet: { high: [[0, 0, 0.45, 0.45, 0.45], 1] }, sq: { low: [[0, 0, 1.5, 2.5, 6], 0.5] } };
function model(geom, d, spin) { const [en, P] = E[geom][spin], occ = en.map(() => 0);
  for (let e = 0; e < d; e++) { let best = -1, cost = 1e9; en.forEach((x, i) => { if (occ[i] < 2) { const c = x + (occ[i] ? P : 0); if (c < cost - 1e-9) { cost = c; best = i; } } }); occ[best]++; }
  return { occ, unp: occ.filter(v => v === 1).length };
}
/* spin from scratch: 2nd/3rd-row metals low; CN⁻, NO₂⁻, CO, en strong; NH₃ or EDTA⁴⁻ (N + O donors, not strong field) low only toward a 3+ ion; else high */
const strong = new Set(['CN', 'NO2', 'CO', 'en']);
const spin2 = c => Z[c.m] > 36 ? 'low' : c.L.some(([k]) => strong.has(k)) ? 'low' : (c.L.some(([k]) => k === 'NH3' || k === 'EDTA') && c.ox >= 3) ? 'low' : 'high';
const spinFor = c => c.geom === 'tet' ? 'high' : c.geom === 'sq' ? 'low' : (dOf(c.m, c.ox) >= 4 && dOf(c.m, c.ox) <= 7 ? spin2(c) : 'high');
const unp2 = c => c.geom === 'lin' ? 0 : model(c.geom, dOf(c.m, c.ox), spinFor(c)).unp;

/* ---------------- symmetry brute force for isomers ---------------- */
const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], OPS = [];
for (const p of perms) for (let s = 0; s < 8; s++) { const sg = [s & 1 ? -1 : 1, s & 2 ? -1 : 1, s & 4 ? -1 : 1];
  const par = (p[0] > p[1]) + (p[0] > p[2]) + (p[1] > p[2]); OPS.push({ f: v => [sg[0] * v[p[0]], sg[1] * v[p[1]], sg[2] * v[p[2]]], det: (par % 2 ? -1 : 1) * sg[0] * sg[1] * sg[2] }); }
const POS = { oct: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], sq: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]], tet: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function isomers(c) {
  const P = POS[c.geom], idx = v => P.findIndex(w => w[0] === v[0] && w[1] === v[1] && w[2] === v[2]);
  const ops = OPS.map(o => ({ det: o.det, map: P.map(v => idx(o.f(v))) })).filter(o => o.map.every(i => i >= 0));
  const lig = []; c.L.forEach(([k, n]) => { for (let i = 0; i < n; i++) lig.push(k); });
  const chel = lig.filter(k => L2[k][1] === 2), mono = lig.filter(k => L2[k][1] === 1);
  if (lig.some(k => L2[k][1] > 2)) return null;
  const configs = [];
  (function place(ci, used, toks) {
    if (ci < chel.length) { for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) {
      if (used.has(a) || used.has(b)) continue; if (c.geom !== 'tet' && dot(P[a], P[b]) !== 0) continue;   /* a chelate spans two cis positions */
      const u = new Set(used); u.add(a); u.add(b); place(ci + 1, u, toks.concat([[chel[ci], a, b]])); } return; }
    const free = P.map((_, i) => i).filter(i => !used.has(i));
    (function mon(mi, fr, t) { if (mi === mono.length) { configs.push(t); return; } for (const i of fr) mon(mi + 1, fr.filter(j => j !== i), t.concat([[mono[mi], i]])); })(0, free, toks);
  })(0, new Set(), []);
  const key = (cfg, map) => cfg.map(t => t.length === 3 ? t[0] + '@' + [map[t[1]], map[t[2]]].sort().join('-') : t[0] + '@' + map[t[1]]).sort().join('|');
  const canon = (cfg, proper) => ops.filter(o => !proper || o.det === 1).map(o => key(cfg, o.map)).sort()[0];
  const full = new Map();
  for (const cfg of configs) { const kf = canon(cfg, false); if (!full.has(kf)) full.set(kf, { cfg, proper: new Set() }); full.get(kf).proper.add(canon(cfg, true)); }
  return [...full.values()].map(v => { const bs = v.cfg.filter(t => t.length === 2), labels = [...new Set(bs.map(t => t[0]))];
    const minor = labels.find(l => bs.filter(t => t[0] === l).length === 2);   /* the ligand that appears twice: is the pair cis or trans? */
    const pp = minor ? bs.filter(t => t[0] === minor).map(t => P[t[1]]) : null;
    return { chiral: v.proper.size === 2, pair: pp ? (dot(pp[0], pp[1]) < 0 && c.geom !== 'tet' ? 'trans' : 'cis') : null }; });
}

/* ---------------- 1. data ---------------- */
const byF = new Map();
for (const c of Object.values(G.CX)) {
  ok(c.L.reduce((s, [k, n]) => s + L2[k][1] * n, 0) === CNG[c.geom], `${c.id}: donor atoms do not match ${c.geom}`);
  ok(name2(c) === c.name, `${c.id}: name "${c.name}" but the rules give "${name2(c)}"`);
  const d = dOf(c.m, c.ox); ok(d === G.MET[c.m].g - c.ox, `${c.id}: d count`);
  ok(c.unp === unp2(c), `${c.id}: unpaired ${c.unp}, model gives ${unp2(c)}`);
  if (c.geom === 'oct' && d >= 4 && d <= 7) ok(c.spin === spin2(c), `${c.id}: spin ${c.spin}, rule gives ${spin2(c)}`);
  else ok(!c.spin || c.spin === spin2(c) || d < 4 || d > 7, `${c.id}: spin set where it does not matter`);
  if (c.geom !== 'lin' && c.L.every(([k]) => L2[k][1] <= 2)) {
    const iso = isomers(c);
    if (c.geo != null) {
      ok(iso.length === c.geo, `${c.id}: ${c.geo} geometric isomers entered, brute force finds ${iso.length}`);
      const ch = iso.filter(x => x.chiral);
      if (c.chiral === 'cis') ok(ch.length === 1 && ch[0].pair === 'cis', `${c.id}: only the cis isomer should be chiral`);
      else ok(!!ch.length === !!c.chiral, `${c.id}: chiral ${c.chiral}, brute force ${ch.length}`);
    }
  }
  const f = G.ionF(c); ok(!byF.has(f), 'duplicate formula ' + f); byF.set(f, G.ITEMS.find(it => it.c === c && !it.ctr));
}
for (const it of G.ITEMS) if (it.ctr) {
  ok(C2[it.ctr.k][0] * it.ctr.n + qOf(it.c) === 0, `${it.name}: salt is not neutral`);
  const T = C2[it.ctr.k], expect = T[0] > 0 ? T[1] + ' ' + name2(it.c) : name2(it.c) + ' ' + T[1];
  ok(expect === it.name, `salt name "${it.name}" vs "${expect}"`);
  const f = G.itemF(it); ok(!byF.has(f), 'duplicate formula ' + f); byF.set(f, it);
}
ok(G.ITEMS.every(it => it.ctr || it.name === it.c.name + (qOf(it.c) ? ' ion' : '')), 'ion names');
const byName = new Map(G.ITEMS.map(it => [it.name, it]));
/* colors */
const comp2 = { red: 'green', green: 'red', orange: 'blue', blue: 'orange', yellow: 'violet', violet: 'yellow' };
const band = nm => nm < 450 ? 'violet' : nm < 495 ? 'blue' : nm < 570 ? 'green' : nm < 590 ? 'yellow' : nm < 620 ? 'orange' : 'red';
for (const c of Object.values(G.CX)) if (c.seen) ok(['blue', 'green'].includes(c.seen), c.id + ' seen color');
const h = 6.62607e-34, cl = 2.99792e8, NA = 6.02214e23, kJ = nm => h * cl / (nm * 1e-9) * NA / 1000;
for (let nm = 400; nm <= 700; nm += 7) ok(Math.abs(G.kJfromNm(nm) / kJ(nm) - 1) < 5e-4 && Math.abs(G.nmFromkJ(kJ(nm)) / nm - 1) < 5e-4, 'Δ ⇄ λ at ' + nm);
/* isomer drawing: opposite positions must be drawn straight through the metal (120,110) */
for (const geo of ['oct', 'sq']) { const n = geo === 'oct' ? 6 : 4, svg = G.isoSVG(geo, Array(n).fill('A'), 'B');
  const pts = [...svg.matchAll(/<circle cx="(\d+)" cy="(\d+)" r="21"/g)].map(m => [+m[1], +m[2]]), V = geo === 'oct' ? G.OCT : G.SQ;
  ok(pts.length === n, geo + ' drawing has ' + pts.length + ' ligand circles');
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const opp = dot(V[a], V[b]) < 0, mid = (pts[a][0] + pts[b][0]) / 2 === 120 && (pts[a][1] + pts[b][1]) / 2 === 110;
    ok(opp === mid, `${geo} drawing: positions ${a},${b} opposite=${opp} but drawn ${mid ? 'through' : 'not through'} the metal`); } }

/* ---------------- 2. every generated question ---------------- */
const stripTags = s => String(s).replace(/<[^>]+>/g, '');
const SHOW = Object.fromEntries(Object.entries(G.LIG).map(([k, v]) => [v.show, k]));
const supToNum = s => { const sgn = /⁻/.test(s) ? -1 : 1, d = s.replace(/[⁺⁻]/g, '').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)); return sgn * (d ? +d : 1); };
const sgnS = x => x > 0 ? '+' + x : x < 0 ? '−' + (-x) : '0';
const dS = n => 'd' + String(n).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
const OPTC = { '[Co(en)₃]³⁺': ['c23'], 'cis-[Co(en)₂Cl₂]⁺': ['c34', 'cis'], 'trans-[Co(en)₂Cl₂]⁺': ['c34', 'trans'], '[Fe(ox)₃]³⁻': ['c29'], '[Ni(en)₃]²⁺': ['c36'], '[Co(NH₃)₆]³⁺': ['c1'],
  'cis-[Co(NH₃)₄Cl₂]⁺': ['c24', 'cis'], 'trans-[Co(NH₃)₄Cl₂]⁺': ['c24', 'trans'], 'cis-[Pt(NH₃)₂Cl₂]': ['c18', 'cis'], '[Pt(en)Cl₂]': ['c35'], '[Zn(NH₃)₂Cl₂]': ['c54'] };
const chiralOf = s => { const [id, iso] = OPTC[s]; const c = G.CX[id]; ok(G.ionF(c) === s.replace(/^(cis|trans)-/, ''), 'optical list formula ' + s);
  const r = isomers(c); return iso ? r.some(x => x.pair === iso && x.chiral) : r.some(x => x.chiral); };
const topics = {};
function itemFromText(t) { const m = stripTags(t).match(/\S*\[[^\]]+\][^\s?.,]*/); return m && byF.get(m[0].replace(/[?.]$/, '')); }

/* v1.7 structural isomers: an atom counter and formula parsing, independent of the game */
const SUBD = t => t.replace(/[₀-₉]/g, d => '₀₁₂₃₄₅₆₇₈₉'.indexOf(d));
function atoms(f) { let s = SUBD(f.replace(/^(cis|trans|fac|mer)-/, '').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, '').replace(/en/g, '(C2H8N2)')).replace(/\[/g, '(').replace(/\]/g, ')'), i = 0;
  function grp() { const m = {}; while (i < s.length && s[i] !== ')') { let sub;
      if (s[i] === '(') { i++; sub = grp(); i++; } else { const e = s.slice(i).match(/^[A-Z][a-z]?/)[0]; i += e.length; sub = { [e]: 1 }; }
      const n = s.slice(i).match(/^\d*/)[0]; i += n.length; for (const [e, c] of Object.entries(sub)) m[e] = (m[e] || 0) + c * (+n || 1); } return m; }
  return grp(); }
const sameAtoms = (a, b) => { const x = atoms(a), y = atoms(b); return Object.keys({ ...x, ...y }).every(k => x[k] === y[k]); };
const outIon = f => { const m = f.match(/\]((?:SO₄|Cl|Br))([₂₃]?)$/); return m && { k: m[1] === 'SO₄' ? 'SO4' : m[1], n: +(SUBD(m[2]) || 1), q: m[1] === 'SO₄' ? 2 : 1 }; };
const oxOf = f => { const o = outIon(f), inner = atoms(f.match(/^\[([^\]]+)\]/)[0]); return o.n * o.q - 0 + (inner.Cl || 0) + (inner.Br || 0) + 2 * (inner.S || 0); };
const linkParts = f => { const m = f.match(/^\[([A-Z][a-z]?)\((NH₃|H₂O)\)₅\(([A-Z]+[₂]?)\)\]²⁺$/); return m && { m: m[1], core: m[2], g: m[3] }; };
const linkDonor = g => g.match(/^[A-Z]/)[0];
const linkLig = g => atoms(g).S ? (linkDonor(g) === 'S' ? 'thiocyanato' : 'isothiocyanato') : (linkDonor(g) === 'N' ? 'nitro' : 'nitrito');
const ROMAN = ['', 'I', 'II', 'III', 'IV'], MNAME = { Co: 'cobalt', Cr: 'chromium', Fe: 'iron' };

function verify(q, mode) {
  const T = q.topic; topics[T] = (topics[T] || 0) + 1;
  ok(q.prompt && q.hint && q.why, `${T}: missing prompt/hint/why`);
  ok(G.READ[q.sec], `${T}: no OpenStax section`); ok(!q.video || G.VIDEO_FOR[q.video], `${T}: unknown video ${q.video}`);
  if (q.type === 'mc') {
    ok(q.options.includes(q.answer), `${T}: answer not in options`); ok(new Set(q.options).size === q.options.length, `${T}: duplicate options ${q.options}`);
    ok(q.options.length >= 2, `${T}: fewer than 2 options`);
    for (const o of q.options) if (o !== q.answer) ok(q.whyNot && q.whyNot[o] && q.whyNot[o].length > 8, `${T}: no why-not for "${o}"`);
  }
  const a = q.answer, P = stripTags(q.prompt);
  /* v1.3: tin and lead (main group) are for naming, CN, charge and counting only: never in d-electron or crystal-field questions */
  if (mode === 'split' || T === 'd-electron count' || T === 'Ion electron configuration') { const txt = P + ' ' + stripTags(q.html || '') + ' ' + (q.options || []).join(' ');
    ok(!/(\[|\b)(Sn|Pb)\b|\[(Sn|Pb)/.test(txt), `${T}: main-group metal in a d/crystal-field question: ${txt.slice(0, 80)}`); }
  switch (T) {
    case 'Naming complexes': {
      if (q.html) { const it = byF.get(stripTags(q.html)); ok(it, 'naming: unknown formula ' + stripTags(q.html)); if (it) ok(a === it.name, `naming: ${stripTags(q.html)} → ${a}`); }
      else { const nm = P.match(/matches (.+)\?/)[1], it = byName.get(nm); ok(it, 'naming: unknown name ' + nm); if (it) ok(byF.get(a) === it, `naming: ${nm} → ${a}`); }
      break; }
    case 'Coordination number': { const it = itemFromText(q.prompt); ok(it && a === String(it.c.L.reduce((s, [k, n]) => s + L2[k][1] * n, 0)), 'CN ' + P); break; }
    case 'Oxidation state of the metal': { const it = itemFromText(q.prompt); let qc = it.ctr ? -C2[it.ctr.k][0] * it.ctr.n : null;
      if (qc == null) { const m = P.match(/\]([⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])?/); qc = m[1] ? supToNum(m[1]) : 0; }
      const lig = it.c.L.reduce((s, [k, n]) => s + L2[k][0] * n, 0); ok(a === sgnS(qc - lig), `ox ${P} → ${a}`);
      /* v1.2: with only neutral ligands, no reason may say the ligands carry negative charge */
      if (lig === 0 && it.c.L.every(([k]) => L2[k][0] === 0)) ok(Object.values(q.whyNot).every(w => !/ligands carry the negative/.test(w)), `ox reason: neutral ligands ${P}`); break; }
    case 'd-electron count': { const it = itemFromText(q.prompt), d = dOf(it.c.m, it.c.ox); ok(a === dS(d), `d count ${P} → ${a}`);
      /* v1.2: the "took from 3d first" distractor is d − (4s electrons): 1 for Cr and Cu (4s¹), 2 for the other first-row metals */
      const s4 = it.c.m === 'Cr' || it.c.m === 'Cu' ? 1 : 2;
      for (const [o, w] of Object.entries(q.whyNot)) if (/from 3d instead of 4s/.test(w)) ok(o === dS(d - s4) && w.includes(s4 === 1 ? '4s¹' : '4s²'), `3d-first distractor ${P} → ${o}`); break; }
    case 'Ion electron configuration': { const m = P.match(/of ([A-Z][a-z]?)([⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])/); ok(a === '[Ar] 3' + dS(dOf(m[1], supToNum(m[2]))), `config ${P} → ${a}`); break; }
    case 'Charge of a complex ion': { const m = P.match(/^A (?:([A-Z][a-z]?)([⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻]) ion|neutral ([A-Z][a-z]?) atom) bonds to (\d+) (.+?) ligands?\./);
      const ox = m[2] ? supToNum(m[2]) : 0, k = SHOW[m[5]]; ok(k, 'charge: ligand ' + m[5]); ok(a === sgnS(ox + (+m[4]) * L2[k][0]), `charge ${P} → ${a}`); break; }
    case "Werner's chloride test": { const it = itemFromText(q.prompt); ok(it.ctr.k === 'Cl' && a === String(it.ctr.n), `AgCl ${P} → ${a}`); break; }
    case 'Ions in solution': { const it = itemFromText(q.prompt); ok(a === String(1 + it.ctr.n), `ions ${P} → ${a}`); break; }
    case 'Denticity': { const nm = P.match(/one (.+) ligand/)[1], k = SHOW[nm], d = k ? L2[k][1] : nm.startsWith('porphyrin') ? 4 : 0; ok(d && a.includes('(' + d + ' bond'), `denticity ${nm} → ${a}`); break; }
    case 'Chelating ligands': ok(L2[SHOW[a]][1] > 1 && q.options.filter(o => o !== a).every(o => L2[SHOW[o]][1] === 1), 'chelate ' + q.options); break;
    case 'cis and trans isomers': case 'fac and mer isomers': {
      const V = q.iso.geo === 'sq' ? POS.sq : POS.oct, vv = q.iso.pos.map(i => (q.iso.geo === 'sq' ? G.SQ : G.OCT)[i]);
      const anyOpp = vv.some((x, i) => vv.some((y, j) => j > i && dot(x, y) === -1)); ok(V, 'iso geo');
      ok(a === (q.iso.pos.length === 3 ? (anyOpp ? 'mer' : 'fac') : (anyOpp ? 'trans' : 'cis')), `isomer picture ${q.iso.pos} → ${a}`);
      const greens = [...q.html.matchAll(/fill="#5cbf6a"/g)].length; ok(greens === q.iso.pos.length, 'isomer picture marks ' + greens + ' ligands'); break; }
    case 'Counting geometric isomers': { const it = itemFromText(q.prompt); ok(a === String(isomers(it.c).length), `geo count ${P} → ${a}`); break; }
    case 'Optical isomers': ok(chiralOf(a) && q.options.filter(o => o !== a).every(o => !chiralOf(o)), 'optical ' + q.options); break;
    case 'Filling d-orbital diagrams': {
      const it = itemFromText(q.prompt); let geom, d, spin;
      if (it) { geom = it.c.geom; d = dOf(it.c.m, it.c.ox); spin = spinFor(it.c); }
      else { const m = P.match(/octahedral d([⁰¹²³⁴⁵⁶⁷⁸⁹]+) ion with a (strong|weak)-field/); geom = 'oct'; d = +m[1].replace(/./g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)); spin = m[2] === 'strong' ? 'low' : 'high'; }
      ok(q.geom === geom && q.d === d, 'fill: geometry/d ' + P);
      const occ = model(geom, d, spin).occ, sizes = G.LEVELS[geom].map(l => l.orbs.length); let i = 0; const lc = sizes.map(z => { const s = occ.slice(i, i + z).reduce((x, y) => x + y, 0); i += z; return s; });
      ok(q.key.join() === lc.join(), `fill ${P}: key ${q.key} model ${lc}`);
      if (q.alt) ok(q.alt.join() !== q.key.join(), 'fill: alt equals key');
      break; }
    case 'Unpaired electrons': { const it = itemFromText(q.prompt); ok(a === String(unp2(it.c)), `unpaired ${P} → ${a}`); break; }
    case 'Magnetism': { const it = itemFromText(q.prompt); ok(a.startsWith(unp2(it.c) ? 'paramagnetic' : 'diamagnetic'), `magnetism ${P} → ${a}`); break; }
    /* v1.5 magnetic moment: μ = √(n(n + 2)) μ_B, re-derived from the independent unpaired count */
    case 'Magnetic moment': { const it = itemFromText(q.prompt), n = unp2(it.c); ok(n > 0 && Math.abs(a - Math.sqrt(n * (n + 2))) < 1e-9, `μ ${P} → ${a}`);
      for (const [r, want] of [[a.toFixed(2), 'right'], [a.toFixed(1), 'right'], [String(n), 'wrong'], [String(n * (n + 2)), 'wrong'], [(a * 1.05).toFixed(2), 'wrong']]) ok(grade(q, r) === want, `μ ${P}: ${r} graded ${grade(q, r)}`);
      ok(q.traps.some(([x, m]) => x === n && /unpaired/.test(m)) && q.traps.some(([x]) => x === n * (n + 2)), `μ traps ${P}`);
      ok(!q.traps.some(([x]) => Math.abs(x - a) <= 0.05), `μ: a trap equals the answer ${P}`); break; }
    case 'Unpaired electrons from μ': { const mu = parseFloat(P.match(/([\d.]+) μ/)[1]), n = +a; ok(Math.abs(Math.sqrt(n * (n + 2)) - mu) < 0.006, `μ→n ${P} → ${a}`);
      for (const o of q.options) if (o !== a) ok(Math.abs(Math.sqrt(o * (+o + 2)) - mu) > 0.3, `μ→n distractor ${o} too close`); break; }
    case 'Spin from magnetic moment': { const it = itemFromText(q.prompt), n = unp2(it.c), mu = parseFloat(P.match(/([\d.]+) μ/)[1]);
      ok(it.c.geom === 'oct' && Math.abs(Math.sqrt(n * (n + 2)) - mu) < 0.006 && a === `${spin2(it.c)} spin (${n} unpaired)`, `μ→spin ${P} → ${a}`); break; }
    /* v1.6 first-row metal properties: independent data (CRC melting points °C, E° M²⁺/M in V) */
    case 'Highest oxidation state': if (/Which first-row/.test(P)) { ok(a === 'manganese (Mn)', 'row max ' + a); break; }
      { const m = P.match(/\(([A-Z][a-z]?), group (\d+)\)/), GRP = { Sc: 3, Ti: 4, V: 5, Cr: 6, Mn: 7 }; ok(m && GRP[m[1]] === +m[2] && a === '+' + GRP[m[1]], `max ox ${P} → ${a}`);
        for (const o of q.options) ok(/^\+[1-8]$/.test(o), 'max ox option ' + o); break; }
    case 'Oxidation state in an oxoanion': { const SUBN = s => +(s || '1').replace(/[₀-₉]/g, d => '₀₁₂₃₄₅₆₇₈₉'.indexOf(d)), SUPN = s => +s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(d));
      const f = (q.prompt.match(/<b>([^<]+)<\/b>/) || [])[1], m = f && f.match(/^([A-Z][a-z]?)([₀-₉]*)O([₀-₉]+)([⁰¹²³⁴⁵⁶⁷⁸⁹]*)([⁺⁻]?)$/);
      if (!m) { ok(false, 'oxo formula ' + f); break; }
      const nm = SUBN(m[2]), no = SUBN(m[3]), chg = m[5] ? (m[5] === '⁻' ? -1 : 1) * (m[4] ? SUPN(m[4]) : 1) : 0, x = (chg + 2 * no) / nm;
      ok(Number.isInteger(x) && a === '+' + x, `oxo ${f} → ${a} (want +${x})`); ok(!/\([IVX]+\)/.test(P), 'oxo prompt gives the Roman numeral: ' + P); for (const o of q.options) ok(/^\+[1-8]$/.test(o), 'oxo option ' + o); break; }
    case 'Common oxidation states': { const want = /\+2/.test(P) ? 'zinc (Zn)' : 'scandium (Sc)', MULTI = new Set(['Fe', 'Cu', 'Co', 'Mn', 'Cr', 'Ti', 'V']);
      ok(a === want, `one ox ${P} → ${a}`); for (const o of q.options) if (o !== a) ok(MULTI.has(o.match(/\((\w+)\)/)[1]), 'one-ox distractor ' + o); break; }
    case 'Melting points across the row': { const MP = { Ti: 1668, V: 1910, Cr: 1907, Mn: 1246, Fe: 1538, Co: 1495, Ni: 1455, Cu: 1085, Zn: 420 };
      if (/lowest/.test(P)) { ok(a === 'zinc (Zn)', 'mp ' + a); for (const o of q.options) { const k = o.match(/\((\w+)\)/)[1]; ok(MP[k] >= MP.Zn, 'mp option ' + o); if (o !== a && k !== 'Cu' && k !== 'Mn') ok(q.whyNot[o].includes(MP[k] + ' °C'), 'mp reason value ' + k); } }
      else ok(/^They rise to a peak/.test(a), 'mp trend ' + a); break; }
    case 'Metals and acid': { const E = { Fe: -0.44, Zn: -0.76, Ni: -0.26, Mn: -1.18, Cr: -0.91, Co: -0.28, Cu: 0.34 };
      ok(a === 'copper (Cu)', 'acid ' + a); for (const o of q.options) if (o !== a) { const k = o.match(/\((\w+)\)/)[1]; ok(E[k] < 0 && q.whyNot[o].includes(Math.abs(E[k]).toFixed(2) + ' V'), 'acid reason ' + o); } break; }
    case 'Oxide acid–base character': { const SUBN = s => +(s || '1').replace(/[₀-₉]/g, d => '₀₁₂₃₄₅₆₇₈₉'.indexOf(d)), ox = f => { const m = f.match(/^([A-Z][a-z]?)([₀-₉]*)O([₀-₉]*)$/); return 2 * SUBN(m[3]) / SUBN(m[2]); };
      const xs = q.options.map(ox), want = /acidic/.test(P) ? Math.max(...xs) : Math.min(...xs); ok(ox(a) === want && xs.filter(x => x === want).length === 1, `oxide ${P} → ${a}`); break; }
    case 'Ferromagnetism': ok(a === 'Fe, Co and Ni', 'ferro ' + a); break;
    case 'Atomic radius across the row': ok(/^They shrink only slightly/.test(a), 'radius ' + a); break;
    case 'High spin vs. low spin': { const it = itemFromText(q.prompt); ok(a === spin2(it.c) + ' spin', `spin ${P} → ${a}`); break; }
    case 'Spectrochemical series': { const ks = q.options.map(o => SHOW[o]), idx = ks.map(k => G.SERIES.indexOf(k)); ok(idx.every(x => x >= 0), 'series options');
      const want = /smallest/.test(P) ? ks[idx.indexOf(Math.min(...idx))] : ks[idx.indexOf(Math.max(...idx))]; ok(SHOW[a] === want, `series ${P} → ${a}`); break; }
    case 'Δ and wavelength': { const its = q.options.map(o => byF.get(o)).filter(Boolean); ok(its.length === 2, 'compare options');
      const [x, y] = its.map(i => i.c); let big;
      if (x.L[0][0] === y.L[0][0]) big = x.ox > y.ox ? x : y; else { ok(x.m === y.m && x.ox === y.ox, 'compare: same metal ion'); big = G.SERIES.indexOf(x.L[0][0]) > G.SERIES.indexOf(y.L[0][0]) ? x : y; }
      ok(a === G.ionF(big), `compare ${q.options} → ${a}`); break; }
    case 'Color wheel': { const col = P.match(/(?:absorbs|looks|appears) (red|orange|yellow|green|blue|violet)/)[1]; ok(a === comp2[col], `wheel ${P} → ${a}`);
      const it = itemFromText(q.prompt); if (it) ok(it.c.seen === col, 'wheel: real complex color'); break; }
    case 'Wavelength and color': { const nm = +P.match(/at (\d+) nm/)[1]; ok(nm % 10 !== 0 && a === comp2[band(nm)], `nm ${nm} → ${a}`); break; }
    case 'Δ from wavelength': { const nm = +P.match(/at (\d+) nm/)[1]; ok(Math.abs(q.answer / kJ(nm) - 1) < 5e-4, 'Δ from λ ' + nm); break; }
    case 'Wavelength from Δ': { const kj = +P.match(/= (\d+) kJ/)[1]; ok(Math.abs(q.answer / (h * cl * NA / (kj * 1000) * 1e9) - 1) < 5e-4, 'λ from Δ ' + kj); break; }
    case 'Why some complexes are colorless': { ok(!/complex ion/.test(P), 'colorless prompt says complex ion'); ok(/spin-forbidden/.test(q.why), 'colorless why lacks the high-spin d⁵ note'); const its = q.options.map(o => byF.get(o)); ok(dOf(byF.get(a).c.m, byF.get(a).c.ox) === 10 && its.filter(i => i !== byF.get(a)).every(i => { const d = dOf(i.c.m, i.c.ox); return d > 0 && d < 10 && unp2(i.c) !== 5; /* high-spin d5 is spin-forbidden: nearly colorless */ }), 'colorless ' + q.options); break; }
    case 'Linkage isomers': {
      if (/can form linkage/.test(P)) { const amb = o => /^(NO₂⁻|SCN⁻)$/.test(o); ok(amb(a) && q.options.filter(o => o !== a).every(o => !amb(o)), 'linkage which ' + q.options); break; }
      const f = P.match(/\[[^\]]+\]²⁺/)[0], L = linkParts(f); ok(L, 'linkage formula ' + f); if (!L) break;
      if (/which atom/.test(P)) { ok(a === linkDonor(L.g), `linkage donor ${f} → ${a}`); break; }
      const ox = 2 - (-1), core = L.core === 'NH₃' ? 'ammine' : 'aqua', lig = [core, linkLig(L.g)].sort((x, y) => x.replace(/^iso/, 'i') < y ? -1 : 1);
      const want = 'penta' + lig[0] + lig[1] + MNAME[L.m] + '(' + ROMAN[ox] + ') ion';
      ok(a === (lig[0] === core ? want : lig[0] + 'penta' + lig[1] + MNAME[L.m] + '(' + ROMAN[ox] + ') ion'), `linkage name ${f} → ${a} (want ${want})`); break; }
    case 'Ionization isomers': {
      const fs = [...P.matchAll(/\[[^\]]+\][A-Za-z₀-₉]+/g)].map(m => m[0]);
      if (/two test tubes/.test(P)) { const o = outIon(fs[0]); ok(a === { Cl: 'A white AgCl precipitate with AgNO₃ only', Br: 'A cream AgBr precipitate with AgNO₃ only', SO4: 'A white BaSO₄ precipitate with BaCl₂ only' }[o.k], `ion test ${fs[0]} → ${a}`);
        ok([3, 4].includes(oxOf(fs[0])), 'ion test ox ' + fs[0]); break; }
      ok(fs.length === 2 && sameAtoms(fs[0], fs[1]) && oxOf(fs[0]) === oxOf(fs[1]) && outIon(fs[0]).k !== outIon(fs[1]).k, 'not ionization isomers: ' + fs);
      const k = /BaCl₂\(aq\) and none/.test(P) ? 'SO4' : /white precipitate with AgNO₃/.test(P) ? 'Cl' : /cream precipitate with AgNO₃/.test(P) ? 'Br' : null;
      ok(k && outIon(a).k === k, `ion which ${P} → ${a}`); break; }
    case 'Kinds of isomers': {
      let want; if (/mirror-image/.test(P)) want = 'optical'; else if (/(cis|fac)-/.test(P)) want = 'geometric';
      else { const fs = [...P.matchAll(/\[[^\]]+\][A-Za-z₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]*/g)].map(m => m[0]); ok(fs.length === 2 && sameAtoms(fs[0], fs[1]), 'isotype pair not isomers ' + fs);
        want = outIon(fs[0]) ? (outIon(fs[0]).k !== outIon(fs[1]).k ? 'ionization' : '?') : 'linkage'; }
      ok(a === want + ' isomers', `isotype ${P} → ${a}`); break; }
    case 'Ligand concepts': case 'Crystal field ideas': break;   /* fixed items, written and reviewed by hand */
    default: ok(false, 'no re-derivation for topic ' + T);
  }
  if (q.type === 'mc' && /shorter wavelength/.test(P)) ok(q.options.every(o => !byF.get(o) || unp2(byF.get(o).c) !== 5), 'shorter-wavelength asked about high-spin d⁵ ' + q.options);
  if (/EDTA⁴⁻ is a strong-field/.test(q.why + Object.values(q.whyNot || {}).join(' '))) ok(false, 'EDTA called strong field');
  if (q.type === 'num' && q.sf) checkSF(q, T);
  if (q.type === 'num' && q.sf) { const sh = CP.fmt(q.answer, q.sf); ok(CP.sfCount(sh) === q.sf && Math.abs(CP.parseValue(sh) / q.answer - 1) < (q.tol || 0.01), `${T}: shown answer ${sh} would not pass`);
    for (const s of P.match(/\d+(?= (nm|kJ))/g) || []) ok(CP.sfCount(s) === 3, `${T}: given value ${s} is not 3 sig figs`); }
  if (q.type === 'split') { ok(q.key.reduce((x, y) => x + y, 0) === q.d, 'split key total'); }
}
/* v1.2 accept-both sig figs: same gate as check() in index.html */
function grade(q, raw) { const v = CP.parseValue(raw); if (isNaN(v)) return 'nan';
  const target = q.sf ? Number(q.answer.toPrecision(q.sf)) : q.answer;
  if (Math.abs(v - q.answer) > Math.max(Math.abs(q.answer) * (q.tol ?? 0.01), q.abs ?? 1e-9) && Math.abs(v - target) > Math.abs(target) * 1e-9) return 'wrong';
  if (!q.sf) return 'right';
  if (CP.sfCount(raw) !== q.sf && !G.sfAmbigOK(raw, q)) return 'sf'; return 'right'; }
let ambig = 0;
function checkSF(q, T) { const t = Number(q.answer.toPrecision(q.sf)), sh = CP.fmt(q.answer, q.sf);
  ok(grade(q, sh) === 'right', `${T}: course form ${sh} not right`);
  if (t % 10 === 0) { ambig++; const e = String(t).length - 1, sci = (t / 10 ** e).toFixed(q.sf - 1);
    for (const r of [String(t), t + '.', sci + '×10' + String(e).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]), sci + 'E' + e, ' ' + t + ' ']) ok(grade(q, r) === 'right', `${T}: ${r} for ${q.answer} not right`);
    ok(grade(q, (t / 10 ** e) + 'E' + e) === (String(t / 10 ** e).replace('.', '').length === q.sf ? 'right' : 'sf'), `${T}: short sci form graded wrong`);
    const tip = stripTags(G.sfTip(q)); ok(tip.includes(t + '.') && tip.includes(sci + '×10'), `${T}: sf tip ${tip}`);
    for (const m of [1.1, 0.9, 10]) ok(grade(q, String(Math.round(t * m))) === 'wrong', `${T}: wrong value ${Math.round(t * m)} accepted`);
  } else { ok(!G.sfAmbigOK(String(Math.round(t)), q) || String(Math.round(t)) === sh, `${T}: ambiguity used on ${sh}`);
    const r1 = Number(q.answer.toPrecision(q.sf - 1)); if (r1 % 1 === 0 && r1 !== t) ok(grade(q, String(r1)) !== 'right', `${T}: ${r1} (fewer sig figs) accepted for ${sh}`); }
}
const KINDS = { name: ['toName', 'toFormula'], count: ['cn', 'ox', 'd', 'config', 'charge', 'agcl', 'ions', 'maxOx', 'rowMax', 'oxo', 'oneOx', 'mp', 'mpTrend', 'acid', 'oxide', 'ferro', 'radius'], ligand: ['dent', 'chelate', 'iso', 'count', 'optical', 'concept', 'link', 'ioniso', 'isotype'],
  split: ['fill', 'unp', 'spin', 'mag', 'mu', 'muN', 'muSpin', 'series', 'compare', 'wheel', 'nm', 'calc', 'colorless', 'concept'] };
let made = 0;
for (const [mode, kinds] of Object.entries(KINDS)) {
  for (const k of kinds) for (let i = 0; i < Math.ceil(N / 4); i++) { let q; try { q = G.GEN[mode](k); } catch (e) { ok(false, `${mode}/${k} throws ${e.message}`); break; } verify(q, mode); made++; }
  for (let i = 0; i < N; i++) { let q; try { q = G.GEN[mode](); } catch (e) { ok(false, `${mode} throws ${e.message}`); break; } verify(q, mode); made++; }
}
/* coverage: every complex and salt shows up in Name It */
const named = new Set(); for (let i = 0; i < 20000; i++) { const q = G.GEN.name(); named.add(q.answer); }
ok(G.ITEMS.every(it => named.has(it.name) || named.has(G.itemF(it))), 'some items never appear in Name It');
console.log(Object.entries(topics).map(([t, n]) => `  ${t}: ${n}`).join('\n'));
console.log(`  (trailing-zero answers checked for accept-both: ${ambig})`);
console.log(`\n${made} questions, ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
