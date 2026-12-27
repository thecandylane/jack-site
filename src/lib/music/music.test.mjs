import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODULES, NOTES, layout, fromTurn, nearC, show, toTurn } from './modules.js';
import { LIMITS, addCable, addLast, addModule, cableError, chainOf, dropModule, loopCables, makeModule, packPatch, readPatch, joinGuitar, setChain, setSource, sourceOf, swapGuitar, unpackPatch } from './patch.js';
import { CODE, STARTERS, board } from './starters.js';
import { knobsFrom } from './faust.js';
import { pdFolder, toPd } from './pd.js';
import { wav } from './wav.js';

const packed = async (json) => {
  const bytes = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  return Buffer.from(bytes).toString('base64url');
};

test('the module table is whole: every jack has a place, and no port shares a name with a knob', () => {
  for (const [type, spec] of Object.entries(MODULES)) {
    const ports = [...spec.ins, ...Object.keys(spec.outs), ...Object.keys(spec.knobs)];
    assert.equal(new Set(ports).size, ports.length, type);
    const { w, h, at } = layout(spec);
    for (const p of ports) assert.ok(at[p][0] >= 0 && at[p][0] <= w && at[p][1] > 0 && at[p][1] < h, `${type}.${p}`);
    for (const [name, k] of Object.entries(spec.knobs)) {
      assert.ok(k.min < k.max && k.def >= k.min && k.def <= k.max, `${type}.${name}`);
      assert.ok(Math.abs(fromTurn(k, toTurn(k, k.def)) - k.def) < 1e-6, `${type}.${name} survives a turn`);
    }
  }
});

test('the Key shows the note it holds, and moves the whole chord of Slow weather', () => {
  assert.deepEqual(NOTES.map((_, i) => show(MODULES.key.knobs.note, nearC(i))), NOTES);
  const p = STARTERS.find((s) => s.name === 'Slow weather').make(), oscs = p.modules.filter((m) => m.type === 'osc'), { note } = p.modules.find((m) => m.type === 'key').knobs;
  assert.deepEqual(oscs.map((m) => m.knobs.tune + note), [-15, -8, -3, 11]); // A, E, A, B, as before the Key
  for (const m of oscs) assert.ok(p.cables.some((c) => c.join() === `key1,pitch,${m.id},pitch`));
});

test('a patch survives the trip through a link', async () => {
  for (const s of STARTERS) {
    const p = s.make(), link = await packPatch(p), back = await unpackPatch(link);
    assert.ok(link.length < LIMITS.link, `${s.name}: ${link.length}`);
    assert.deepEqual(back.cables, p.cables);
    assert.deepEqual(back.modules.map(({ x, y, ...m }) => m), p.modules.map(({ x, y, ...m }) => m));
  }
  const coded = addModule({ v: 1, name: '', modules: [], cables: [] }, makeModule({ modules: [] }, 'faust', { code: CODE[0].code }));
  assert.equal((await unpackPatch(await packPatch(coded))).modules[0].code, CODE[0].code);
});

test('the link reader refuses what is not a patch', async () => {
  const m = (more) => ({ v: 1, modules: [{ id: 'osc1', type: 'osc', ...more }], cables: [] });
  assert.ok(readPatch(m({})));
  const bad = [
    null, [], 'x', { v: 2, modules: [], cables: [] }, { v: 1, modules: {}, cables: [] }, { v: 1, modules: [], cables: 7 },
    m({ type: 'laser' }), m({ type: '__proto__' }), m({ type: 'constructor' }), m({ id: 'x' }), m({ id: '<b>1' }), m({ x: -5 }), m({ x: 1e9 }), m({ y: 'NaN' }), m({ on: 1 }),
    m({ knobs: { level: 2 } }), m({ knobs: { level: null } }), m({ knobs: { level: '1' } }), m({ knobs: { gain: 1 } }), m({ knobs: [] }), m({ choices: { wave: 'noise' } }), m({ choices: { toString: 1 } }),
    m({ steps: [] }), m({ code: 'process = _;' }), { v: 1, modules: [{ id: 'seq1', type: 'seq', steps: Array(16).fill(0.5) }], cables: [] }, { v: 1, modules: [{ id: 'faust1', type: 'faust', code: 'x'.repeat(LIMITS.code + 1) }], cables: [] },
    { v: 1, modules: [{ id: 'faust1', type: 'faust', knobs: { __proto__x: 1 } }], cables: [] },
    { ...m({}), modules: [{ id: 'osc1', type: 'osc' }, { id: 'osc1', type: 'osc' }] }, { ...m({}), modules: Array.from({ length: 41 }, (_, i) => ({ id: `osc${i}`, type: 'osc' })) },
    { ...m({}), cables: [['osc1', 'out', 'osc2', 'pitch']] }, { ...m({}), cables: [['osc1', 'pitch', 'osc1', 'pitch']] }, { ...m({}), cables: [['osc1', 'out', 'osc1', 'nose']] }, { ...m({}), cables: [['osc1', 'out', 'osc1']] },
    { ...m({}), cables: [['osc1', 'out', 'osc1', 'pitch'], ['osc1', 'out', 'osc1', 'pitch']] },
  ];
  for (const raw of bad) assert.throws(() => readPatch(raw), /[a-z]\.$/, JSON.stringify(raw)?.slice(0, 120));
  assert.equal(readPatch({ ...m({}), name: '<img src=x>' }).name, 'img srcx');
  assert.deepEqual(Object.keys(readPatch({ ...m({ extra: 1 }), evil: 1 })), ['v', 'name', 'modules', 'cables']);

  for (const link of ['', '%%%', 'abc', 'A'.repeat(LIMITS.link + 1), await packed('not json'), await packed('{"v":1}')]) await assert.rejects(unpackPatch(link), /[a-z]\.$/);
  const bomb = await packed(`{"v":1,"name":"${' '.repeat(15_000_000)}"}`);
  assert.ok(bomb.length < LIMITS.link);
  await assert.rejects(unpackPatch(bomb), /too large/);
});

test('cables: outputs to inputs or knobs, once each, and a loop is found without a crash', () => {
  let p = board('t', { osc1: {}, delay1: {}, filter1: {}, out1: {} }, 'osc1.out>delay1.in delay1.out>filter1.in filter1.out>out1.in');
  assert.equal(loopCables(p).size, 0);
  assert.match(cableError(p, ['osc1', 'out', 'delay1', 'in']), /already/);
  assert.match(cableError(p, ['delay1', 'in', 'osc1', 'pitch']), /output/);
  assert.match(cableError(p, ['osc1', 'out', 'delay1', 'out']), /input/);
  assert.equal(addCable(p, ['osc9', 'out', 'delay1', 'in']), p);
  p = addCable(p, ['filter1', 'out', 'delay1', 'in']);
  p = addCable(p, ['osc1', 'out', 'osc1', 'pitch']); // into itself
  assert.deepEqual([...loopCables(p)].map((c) => c.join(' ')).sort(), ['filter1 out delay1 in', 'osc1 out osc1 pitch']);
  assert.equal(loopCables({ ...p, cables: p.cables.filter((c) => !loopCables(p).has(c)) }).size, 0);
  assert.ok(!dropModule(p, 'delay1').cables.some((c) => c.includes('delay1')));

  // Every module into every other: many loops at once, and still every loop is broken.
  const ids = Array.from({ length: 12 }, (_, i) => `amp${i + 1}`), wild = { v: 1, name: '', modules: ids.map((id) => ({ ...makeModule({ modules: [] }, 'amp'), id })), cables: ids.flatMap((a) => ids.map((b) => [a, 'out', b, 'in'])) };
  const cut = loopCables(wild);
  assert.equal(loopCables({ ...wild, cables: wild.cables.filter((c) => !cut.has(c)) }).size, 0);
  assert.ok(toPd(wild).text.includes('r~ '));
});

test('pedals: the chain can be read, put in another order, and given another source', () => {
  const p = STARTERS.find((s) => s.name === 'Clean guitar').make(), { ids } = chainOf(p);
  assert.deepEqual(ids, ['comp1', 'chorus1', 'delay1', 'reverb1']);
  const turned = setChain(p, [...ids].reverse());
  assert.deepEqual(chainOf(turned).ids, [...ids].reverse());
  assert.ok(turned.cables.some((c) => c.join(' ') === 'guitar1 out reverb1 in'));
  assert.deepEqual(chainOf(setChain(p, [])).heads, [['guitar1', 'out', 'out1', 'in']]);
  assert.equal(sourceOf(p).type, 'guitar');
  assert.equal(sourceOf(swapGuitar(p, 'input')).type, 'input');
  assert.deepEqual(chainOf(swapGuitar(p, 'input')).ids, ids); // the pedals stay
  const synth = STARTERS.find((s) => s.name === 'Night drive').make();
  assert.equal(swapGuitar(synth, 'input'), synth); // no guitar feeds it
  for (const s of STARTERS) { // the visitor's guitar plays along on every board, nothing but the built-in guitar goes, and a synth steps back behind one new amplifier
    const was = s.make(), mine = joinGuitar(was, 'input'), left = was.modules.filter((m) => m.type !== 'guitar').map((m) => m.id), amps = mine.modules.filter((m) => m.type === 'amp' && !left.includes(m.id));
    assert.deepEqual(amps.map((m) => m.knobs.level), sourceOf(was) ? [] : [0.2], s.name);
    assert.ok(chainOf(mine).heads.every((h) => h[0] === sourceOf(mine).id || h[0] === amps[0]?.id), s.name);
    assert.equal(sourceOf(mine)?.type, 'input', s.name);
    assert.deepEqual(mine.modules.filter((m) => m.type !== 'input' && !amps.includes(m)).map((m) => m.id), left, s.name);
    assert.deepEqual(chainOf(mine).ids, chainOf(was).ids, s.name);
    assert.equal(mine.cables.length, was.cables.length + (sourceOf(was) ? 0 : 2), s.name);
    assert.equal(joinGuitar(mine, 'input'), mine, s.name);
  }
  const live = setSource(p, 'input');
  assert.ok(!live.modules.some((m) => m.type === 'guitar') && live.cables.some((c) => c.join(' ') === 'input1 out comp1 in'));
});

test('knobs are made from the controls of compiled Faust code', () => {
  const slider = (label, o) => ({ type: 'hslider', label, shortname: label, address: `/patch/${label}`, index: 8, init: 1, min: 0, max: 4, step: 0.1, ...o });
  const knobs = knobsFrom([{ type: 'vgroup', items: [slider('gain', { min: 1, meta: [{ scale: 'log' }, { unit: 'Hz' }] }), slider('pitch'), { type: 'button', label: 'gate', address: '/patch/gate', index: 4 }, slider('broken', { max: 0 }), ...Array.from({ length: 20 }, (_, i) => slider(`k${i}`))] }]);
  assert.equal(Object.keys(knobs).length, 12);
  assert.deepEqual([knobs['/patch/gain'].log, knobs['/patch/gain'].unit, knobs['/patch/pitch'].cv, knobs['/patch/gate'].max], [true, 'Hz', 1, 1]);
});

/** Reads a Pure Data file the way Pure Data does: objects are numbered inside each window, and every cable must meet two. */
function checkPd(text) {
  const windows = [{ n: 0, cables: [] }], names = { sent: [], read: [] };
  for (const l of text.replace(/;\n/g, '\u0000').split('\u0000').filter(Boolean)) {
    assert.match(l, /^#[NX] /, l);
    assert.ok(!/NaN|undefined|Infinity|\n/.test(l), l);
    const w = l.split(' '), top = windows.at(-1);
    if (w[0] === '#N') windows.push({ n: 0, cables: [] });
    else if (w[1] === 'restore' || w[1] === 'connect') {
      if (w[1] === 'connect') { top.cables.push(w.slice(2).map(Number)); continue; }
      windows.pop();
      for (const [a, , b] of top.cables) assert.ok(a < top.n && b < top.n && a !== b, l);
      windows.at(-1).n++;
    } else top.n++;
    if (/^(delwrite|s)~$/.test(w[4])) names.sent.push(w[5]);
    if (/^(delread|vd|r)~$/.test(w[4])) names.read.push(w[5]);
  }
  const top = windows.pop();
  assert.equal(windows.length, 1);
  for (const [a, , b] of top.cables) assert.ok(a < top.n && b < top.n, `${a} ${b}`);
  assert.equal(new Set(names.sent).size, names.sent.length);
  for (const n of names.read) assert.ok(names.sent.includes(n), n);
}
test('the Pure Data file holds every module and cable, and says what it leaves out', () => {
  for (const s of STARTERS) { const { text } = toPd(s.make()); checkPd(text); for (const m of s.make().modules) assert.ok(text.includes(` pd ${m.id};`), m.id); }
  // Every module at once, with each choice it has.
  for (let i = 0; i < 5; i++) {
    let p = { v: 1, name: 'all; of\nit', modules: [], cables: [] };
    for (const [type, spec] of Object.entries(MODULES)) p = addModule(p, makeModule(p, type, { choices: Object.fromEntries(Object.entries(spec.choices ?? {}).map(([k, v]) => [k, v[i % v.length]])) }));
    p = addModule(p, makeModule(p, 'lfo'));
    for (const [type, spec] of Object.entries(MODULES)) for (const k of Object.keys(spec.knobs)) p = addCable(p, ['lfo2', 'out', `${type}1`, k]);
    checkPd(toPd(p).text);
  }
  const { missing } = toPd(STARTERS.find((s) => s.name === 'Loud guitar').make());
  assert.ok(missing.some((x) => /^Compressor/.test(x)) && missing.some((x) => /^Speaker/.test(x)) && missing.some((x) => /^Guitar/.test(x)));
  const loop = toPd(STARTERS.find((s) => s.name === 'Dub echo').make()).text;
  assert.match(loop, /s~ (\S+)[^]*r~ \1/);
});

test('a patch name from a link cannot put anything into a command', () => {
  assert.equal(pdFolder('Long jam'), 'long-jam');
  assert.equal(pdFolder("a'; rm -rf ~ & $(x) ../\nb"), 'a-rm-rf-x-b');
  assert.equal(pdFolder('!?'), 'patch');
});

test('a WAV file has the right header and holds the samples', () => {
  const f = new DataView(wav([[new Float32Array([0, 1]), new Float32Array([-1, 2])]], 48000));
  assert.equal(f.byteLength, 52);
  assert.equal(f.getUint32(24, true), 48000);
  assert.deepEqual([44, 46, 48, 50].map((i) => f.getInt16(i, true)), [0, -32767, 32767, 32767]);
});

test('a tuner goes first and starts off, the drums stay last, and a link keeps both as they are', async () => {
  let p = STARTERS.find((s) => s.name === 'Loud guitar').make();
  const was = chainOf(p).ids;
  for (const type of ['beat', 'tuner', 'loop']) p = addLast(p, type);
  assert.deepEqual(chainOf(p).ids, ['tuner1', ...was, 'loop1', 'beat1']);
  const at = (q, id) => q.modules.find((m) => m.id === id).on;
  assert.deepEqual([at(p, 'tuner1'), at(p, 'beat1')], [false, true]);
  const turned = { ...p, modules: p.modules.map((m) => ({ ...m, on: !m.on })) };
  for (const q of [p, turned]) { const back = await unpackPatch(await packPatch(q)); for (const m of q.modules) assert.equal(at(back, m.id), m.on, m.id); }
});

test('a new last pedal sits between the old one and the output', () => {
  const p = STARTERS.find((s) => s.name === 'Loud guitar').make(), was = chainOf(p).ids, next = addLast(p, 'chorus');
  assert.deepEqual(chainOf(next).ids, [...was, 'chorus1']);
  assert.equal(next.cables.length, p.cables.length + 1);
  assert.equal(loopCables(next).size, 0);
});
