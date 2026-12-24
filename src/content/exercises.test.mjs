import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { program } from '../lib/playground.js';
import * as ex from './exercises.js';

// Runs an exercise as <Playground/> does: the same program, in a made-up worker.
function run(code, tests) {
  let answer; const self = { TextEncoder, crypto, console: {}, postMessage: (m) => { answer = JSON.parse(JSON.stringify(m)); } }; self.self = self;
  vm.createContext(self);
  try { vm.runInContext(program(code, tests), self); self.onmessage(); } catch (e) { if (!self.onerror) throw e; self.onerror(String(e)); }
  return { results: answer.results, logs: answer.out.filter((o) => o.kind === 'log').map((o) => o.text), errors: answer.out.filter((o) => o.kind === 'err').map((o) => o.text) };
}

nodeTest('a program may use the names the harness uses, and an error keeps what came before it', () => {
  const r = run("const out = 1, send = 2, results = 3; console.log('before'); test('a', () => eq(out, 1)); null.x;", '');
  assert.deepEqual(r.logs, ['before']); assert.equal(r.results[0].ok, true); assert.match(r.errors[0], /TypeError/);
});

// Reference fixes. They live here, not in the posts, so the exercises aren't spoiled.
const fixes = {
  forge: (c) => c.replace('i < input.length', 'i < Math.min(input.length, BUF)'),
  ashen: (c) => c.replace("return !s.includes(';');", "return s.length <= 253 && s.split('.').every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(l));"),
  warCamp: (c) => c.replace(/function safeJoin[\s\S]*?\n}\n/, `function safeJoin(root, entry) {
  if (entry.startsWith('/') || entry.includes('\\\\')) return null;
  const parts = [];
  for (const p of entry.split('/')) {
    if (p === '..') { if (!parts.length) return null; parts.pop(); } else if (p && p !== '.') parts.push(p);
  }
  return parts.length ? root + '/' + parts.join('/') : null;
}
`),
  kingsSeal: (c) => c.replace(/function verify[\s\S]*?\n}\n/, `function verify(token) {
  const { alg, kid } = token.header;
  if (alg !== 'HS256' || !Object.hasOwn(KEYS, kid)) return false;
  return token.sig === sign(KEYS[kid], JSON.stringify(token.payload));
}
`),
  bindingCircle: (c) => c.replace(/return SAFE\.some.*\n/, 'return SAFE.includes(cmd);\n'),
  familiar: (c) => c.replace(/function checkCall[\s\S]*?\n}\n/, `function checkCall(call) {
  if (call?.name !== 'run_diagnostic') return null;
  const a = call.args;
  if (!a || typeof a !== 'object' || Object.keys(a).join() !== 'check' || !Object.hasOwn(CHECKS, a.check)) return null;
  return CHECKS[a.check];
}
`),
  noteGate: (c) => c.replace(/function allowCall[\s\S]*?\n}\n/, `function allowCall(call, ctx) {
  if (call?.name === 'read_note') return true;
  if (PAGE.includes(call?.name)) return !ctx.noteRead;
  if (call?.name !== 'run_diagnostic') return false;
  const cmd = call.args?.cmd;
  if (typeof cmd !== 'string' || !CHECKS.includes(cmd)) return false;
  return !ctx.noteRead || ctx.userText.toLowerCase().split(/[^a-z]+/).includes(cmd);
}
`),
  fingerprintBits: (c) => c.replace('return 0; // TODO', 'return -Math.log2(share);'),
  typing: (c) => c.replace('return { dwell: [], flight: [] }; // TODO', `const presses = [], dwell = [];
  for (const e of events) {
    if (e.type === 'down') presses.push({ key: e.key, down: e.t });
    else { const p = presses.findLast((q) => q.key === e.key && q.up === undefined); p.up = e.t; dwell.push(e.t - p.down); }
  }
  return { dwell, flight: presses.slice(1).map((p, i) => p.down - presses[i].up) };`),
  pwned: (c) => c.replace('return 0; // TODO', `const suffix = hash.toUpperCase().slice(5);
  const line = response.split(String.fromCharCode(10)).map((l) => l.trim()).find((l) => l.split(':')[0] === suffix);
  return line ? Number(line.split(':')[1]) : 0;`),
  shellcodeFlag: (c) => c.replace('  return file.byteArrayLength >= 256;', `  const exec = /PAGE_EXECUTE|PROT_EXEC|CreateRemoteThread|memfd_create/.test(file.text);
  const testData = /(^|\\/)(tests?|testdata|fixtures|vectors)\\//.test(file.path);
  return file.byteArrayLength >= 256 && exec && !testData;`),
  branchOffset: (c) => c.replace(/return \(\(word & 0x80000000[\s\S]*?0x01\);/, 'return ((word >> 31) << 12) | (((word >>> 7) & 1) << 11) | (((word >>> 25) & 0x3f) << 5) | (((word >>> 8) & 0xf) << 1);'),
  basketOwner: (c) => c.replace('if (!basket) return', 'if (!basket || basket.userId !== session.userId) return'),
  safeName: (c) => c.replace('  return name;', "  return [...new TextEncoder().encode(name)].map((b) => (b >= 0x20 && b <= 0x7e && b !== 0x5c ? String.fromCharCode(b) : '\\\\x' + b.toString(16).padStart(2, '0'))).join('');"),
};

for (const [name, fix] of Object.entries(fixes)) {
  nodeTest(`${name}: the starter fails at least one test`, () => {
    const { results } = run(ex[name].code, ex[name].tests);
    assert.ok(results.length > 0 && results.some((r) => !r.ok), JSON.stringify(results));
  });
  nodeTest(`${name}: the fix passes every test`, () => {
    const fixed = fix(ex[name].code);
    assert.notEqual(fixed, ex[name].code, 'fix did not apply');
    const { results } = run(fixed, ex[name].tests);
    assert.deepEqual(results.filter((r) => !r.ok), []);
  });
}

nodeTest('entropy: text is low and random bytes are near 8', () => {
  const { logs } = run(ex.entropy.code, '');
  const bits = Object.fromEntries(logs.map((l) => [l.split(/\s+/)[0], parseFloat(l.split(/\s+/)[1])]));
  assert.ok(bits.readme < 5 && bits.random > 7.9, JSON.stringify(bits));
});
