#!/usr/bin/env node
/* Crystal Field Day! equation-markup check (v1.4).
   Usage: ~/.local/node/bin/node tools/check-typeset.js [questionsPerMode]
   Generates questions in every mode and checks every text a student can see (prompt, hint, why, why-nots, dWhy, altWhy, note, Reference):
   tags balanced; each centered equation (.qeq) is non-empty, holds no block content, and has no stray "undefined"/"NaN";
   <i> only wraps a math variable; no why-not shows the solved answer; fractions have both a top and a bottom. Exit code 1 on any failure. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (/\(\?<[=!]/.test(html)) { console.log('FAIL index.html has a regex lookbehind: iOS Safari before 16.4 cannot parse it and the whole script fails'); process.exit(1); }
const core = html.slice(html.indexOf('/*CORE-START*/'), html.indexOf('/*CORE-END*/'));
const settings = html.slice(html.indexOf('const READ='), html.indexOf('/*CORE-START*/'));
const refSrc = html.slice(html.indexOf('const REFERENCE='), html.indexOf('const TOUR_STEPS='));
const N = +process.argv[2] || 400;
const sb = { console, Math, Number, String, Object, Array, Set, Map, JSON, isNaN, window: {} };
const cp = path.join(ROOT, '..', 'games', 'brand', 'chemparse.v2.js');
if (!fs.existsSync(cp)) { console.error('chemparse.v2.js not found next to this repo (../games/brand)'); process.exit(1); }
vm.runInNewContext(fs.readFileSync(cp, 'utf8'), sb);
const CP = sb.window.ChemParse || sb.ChemParse; sb.fmt = (x, s = 3) => CP.fmt(x, s);
vm.runInNewContext(settings + core + '\n' + refSrc + '\n;Object.assign(globalThis,{GEN,REFERENCE});', sb);
let checks = 0, fails = 0; const seen = new Set();
const ok = (c, m) => { checks++; if (!c) { fails++; if (!seen.has(m) && seen.size < 40) { seen.add(m); console.log('FAIL  ' + m); } } };
const VARS = new Set(['x', 'E', 'hc', 'λ', 'h', 'c', 'N', 'μ', 'n']);   /* μ, n: magnetic moment (v1.5) */
function test(t, where) {
  if (typeof t !== 'string' || !t) return;
  const body = t.replace(/<svg[\s\S]*?<\/svg>/g, '');
  const stack = [];
  for (const m of body.matchAll(/<(\/?)([a-z]+)[^>]*>/g)) {
    if (['br', 'img', 'input'].includes(m[2])) continue;
    if (!m[1]) stack.push(m[2]); else ok(stack.pop() === m[2], `${where}: unbalanced </${m[2]}> in ${body.slice(0, 120)}`);
  }
  ok(stack.length === 0, `${where}: unclosed <${stack.join(',')}> in ${body.slice(0, 120)}`);
  for (const m of body.matchAll(/<i>([^<]*)<\/i>/g)) ok(VARS.has(m[1]), `${where}: italic "${m[1]}" is not a variable`);
  const plain = body.replace(/<[^>]+>/g, '');
  ok(!/undefined|NaN|\$\{/.test(plain), `${where}: undefined/NaN in ${plain.slice(0, 120)}`);
  for (const seg of body.split('<span class="qeq">').slice(1)) {
    ok(!/^\s*<\/span>/.test(seg) && seg.replace(/<[^>]+>/g, '').trim().length > 0, `${where}: empty equation`);
    ok(!/^[^]*?(<table|<div|<br)/.test(seg.split('</span></span>')[0]), `${where}: block content inside an equation`);
  }
  for (const m of body.matchAll(/<span class="frac"><span>([^]*?)<\/span><span>([^]*?)<\/span><\/span>/g)) ok(m[1].trim() && m[2].trim(), `${where}: empty fraction part`);
  ok((body.match(/class="frac"/g) || []).length === (body.match(/<span class="frac"><span>[^]*?<\/span><span>[^]*?<\/span><\/span>/g) || []).length, `${where}: malformed fraction`);
}
const modes = Object.keys(sb.GEN);
for (const m of modes) for (let i = 0; i < N; i++) {
  const q = sb.GEN[m]();
  for (const f of ['prompt', 'hint', 'why', 'dWhy', 'altWhy', 'note', 'after']) test(q[f], `${m}.${f}`);
  for (const [o, w] of Object.entries(q.whyNot || {})) { test(w, `${m}.whyNot`); test(o, `${m}.option`); }
  /* v1.4.1: a wrong pick never shows the answer (no solved "x = +3" or "10 − 2 = 8" in a why-not) */
  for (const w of Object.values(q.whyNot || {})) {
    const p = w.replace(/<[^>]+>/g, "");
    if (q.topic === "Oxidation state of the metal") ok(!p.includes("x = " + q.answer), `${m}: why-not gives away ${q.answer}: ${p.slice(0, 100)}`);
    if (/d-electron|configuration/.test(q.topic)) ok(!/ = \d+( d electrons)?\.?$/.test(p), `${m}: why-not gives away the d count: ${p.slice(0, 100)}`);
  }
}
for (const [t, d] of sb.REFERENCE) test(d, `Reference "${t}"`);
console.log(`${modes.length} modes × ${N} questions + Reference: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
