// A patch is plain data: { v, name, modules: [{ id, type, x, y, on, knobs, choices, steps, code }], cables: [[from, port, to, port]] }.
// These functions never change the patch they get; each returns a new one. Nothing here touches the page or the sound.
import { MODULES, clamp, layout } from './modules.js';
import { specOf } from './faust.js';

export const LIMITS = { modules: 40, cables: 160, code: 6000, link: 24_000, json: 120_000, board: 6000 };
const FAUST_KNOB = /^\/[\w/-]{1,80}$/; // the address of a control in Faust code, known for sure only once it is compiled

// ---------- cables ----------
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
const takes = (m, port) => { const s = specOf(m); return s.ins.includes(port) || Object.hasOwn(s.knobs, port) || (m.type === 'faust' && FAUST_KNOB.test(port)); };

/** Why this cable cannot be made, or null when it can. A loop is allowed: the engine gives it a short delay. */
export function cableError(patch, cable) {
  const from = patch.modules.find((m) => m.id === cable[0]), to = patch.modules.find((m) => m.id === cable[2]);
  if (!from || !to) return 'That module is gone.';
  if (!Object.hasOwn(MODULES[from.type].outs, cable[1])) return 'A cable starts at an output.';
  if (!takes(to, cable[3])) return 'A cable ends at an input or a knob.';
  if (patch.cables.some((c) => same(c, cable))) return 'That cable is already there.';
  if (patch.cables.length >= LIMITS.cables) return `That's the limit: ${LIMITS.cables} cables.`;
  return null;
}
export const addCable = (patch, cable) => (cableError(patch, cable) ? patch : { ...patch, cables: [...patch.cables, cable] });
export const cutCable = (patch, cable) => ({ ...patch, cables: patch.cables.filter((c) => !same(c, cable)) });

/** The cables that close a loop, as a set of the patch's own cable arrays. Without them the patch has no loops. */
export function loopCables(patch) {
  const next = new Map(patch.modules.map((m) => [m.id, []])), state = new Map(), loops = new Set();
  for (const c of patch.cables) next.get(c[0])?.push(c);
  for (const m of patch.modules) {
    if (state.has(m.id)) continue;
    const stack = [[m.id, 0]]; // a depth-first walk without recursion, so a long chain cannot overflow
    state.set(m.id, 'open');
    while (stack.length) {
      const top = stack[stack.length - 1], c = next.get(top[0])[top[1]++];
      if (!c) { state.set(top[0], 'done'); stack.pop(); continue; }
      if (state.get(c[2]) === 'open') loops.add(c);
      else if (!state.has(c[2])) { state.set(c[2], 'open'); stack.push([c[2], 0]); }
    }
  }
  return loops;
}

// ---------- modules ----------
export function makeModule(patch, type, more = {}) {
  let n = 1;
  while (patch.modules.some((m) => m.id === `${type}${n}`)) n++;
  const spec = MODULES[type];
  return { id: `${type}${n}`, type, x: 24, y: 24, on: !spec.off,
    knobs: Object.fromEntries(Object.entries(spec.knobs).map(([k, v]) => [k, v.def])),
    choices: Object.fromEntries(Object.entries(spec.choices ?? {}).map(([k, v]) => [k, v[0]])),
    ...(spec.steps && { steps: Array(spec.steps).fill(null) }), ...(spec.code && { code: '' }), ...more };
}
export const addModule = (patch, m) => (patch.modules.length >= LIMITS.modules ? patch : { ...patch, modules: [...patch.modules, m] });
export const dropModule = (patch, id) => ({ ...patch, modules: patch.modules.filter((m) => m.id !== id), cables: patch.cables.filter((c) => c[0] !== id && c[2] !== id) });
export const editModule = (patch, id, fn) => ({ ...patch, modules: patch.modules.map((m) => (m.id === id ? { ...m, ...fn(m) } : m)) });

/** After code is compiled, its knobs are known: values are put in range, and settings and cables of knobs that are gone go too. */
export function fitCode(patch, id) {
  const { knobs, ins } = specOf(patch.modules.find((m) => m.id === id));
  const next = editModule(patch, id, (m) => ({ knobs: Object.fromEntries(Object.entries(knobs).map(([k, v]) => [k, clamp(m.knobs[k] ?? v.def, v.min, v.max)])) }));
  return { ...next, cables: next.cables.filter((c) => c[2] !== id || ins.includes(c[3]) || Object.hasOwn(knobs, c[3])) };
}

/** Lays the modules out in columns that follow the cables from left to right. */
export function tidy(patch, gap = 56) {
  const loops = loopCables(patch), cables = patch.cables.filter((c) => !loops.has(c)), col = new Map(patch.modules.map((m) => [m.id, 0]));
  for (let i = 0, moved = true; moved && i <= patch.modules.length; i++) {
    moved = false;
    for (const c of cables) if (col.get(c[2]) < col.get(c[0]) + 1) { col.set(c[2], col.get(c[0]) + 1); moved = true; }
  }
  // A source sits just left of the first module it feeds, not at the far edge.
  for (const m of patch.modules) {
    const outs = cables.filter((c) => c[0] === m.id), ins = cables.some((c) => c[2] === m.id);
    if (!ins && outs.length) col.set(m.id, Math.min(...outs.map((c) => col.get(c[2]))) - 1);
  }
  const spot = new Map(), cols = [];
  for (const m of patch.modules) (cols[col.get(m.id)] ??= []).push(m);
  let x = 24;
  for (const list of cols) {
    if (!list) continue;
    const want = new Map(list.map((m) => { // next to what feeds it
      const ys = cables.filter((c) => c[2] === m.id && spot.has(c[0])).map((c) => spot.get(c[0])[1]);
      return [m.id, ys.length ? ys.reduce((a, b) => a + b) / ys.length : Infinity];
    }));
    list.sort((a, b) => want.get(a.id) - want.get(b.id) || 0);
    let y = 24;
    for (const m of list) { spot.set(m.id, [x, y]); y += layout(specOf(m)).h + 28; }
    x += Math.max(...list.map((m) => layout(specOf(m)).w)) + gap;
  }
  return { ...patch, modules: patch.modules.map((m) => ({ ...m, x: spot.get(m.id)[0], y: spot.get(m.id)[1] })) };
}

// ---------- pedals: the last effects in a row before the output ----------
export function chainOf(patch) {
  const out = patch.modules.find((m) => m.type === 'out'), ids = [];
  if (!out) return { out: null, ids, heads: [] };
  for (let at = out.id; ;) {
    const into = patch.cables.filter((c) => c[2] === at && c[3] === 'in');
    const m = into.length === 1 && patch.modules.find((x) => x.id === into[0][0]);
    if (!m || !MODULES[m.type].pedal || ids.includes(m.id)) return { out: out.id, ids, heads: into };
    ids.unshift(m.id);
    at = m.id;
  }
}
/** Rewires the pedals into this order: what fed the first one now feeds the new first one. Pedals left out are unplugged. */
export function setChain(patch, ids) {
  const { out, ids: old, heads } = chainOf(patch);
  if (!out) return patch;
  const row = [...old, out], serial = patch.cables.filter((c) => heads.includes(c) || (c[1] === 'out' && c[3] === 'in' && row.indexOf(c[0]) >= 0 && row.indexOf(c[2]) === row.indexOf(c[0]) + 1));
  const line = [...ids, out];
  let next = { ...patch, cables: patch.cables.filter((c) => !serial.includes(c)) };
  for (const h of heads) next = addCable(next, [h[0], h[1], line[0], 'in']);
  for (let i = 0; i < ids.length; i++) next = addCable(next, [ids[i], 'out', line[i + 1], 'in']);
  return next;
}
/**
 * Adds a module as the last pedal, but before the drums, which nothing should bend or loop; a tuner goes first, where
 * the guitar is clean. It takes the place of the output on the board, and the output moves one column right. A tuner
 * stands below what plays.
 */
export function addLast(patch, type, more) {
  const { out, ids, heads } = chainOf(patch), { first, last } = MODULES[type], at = patch.modules.find((m) => m.id === out), src = first && patch.modules.find((m) => m.id === heads[0]?.[0]);
  const m = makeModule(patch, type, { ...more, ...(src ? { x: src.x, y: Math.min(LIMITS.board, src.y + layout(specOf(src)).h + 28) } : { x: at.x, y: at.y }) }), tail = !last && patch.modules.some((o) => o.id === ids.at(-1) && MODULES[o.type].last) ? 1 : 0;
  return setChain(addModule(src ? patch : editModule(patch, out, () => ({ x: Math.min(LIMITS.board, at.x + 240) })), m), ids.toSpliced(first ? 0 : ids.length - tail, 0, m.id));
}
/** Plugs a new source of this type (the built-in guitar or the sound card) into the first pedal. */
export function setSource(patch, type) {
  const { out, ids, heads } = chainOf(patch);
  if (!out) return patch;
  const old = heads.map((h) => patch.modules.find((m) => m.id === h[0]));
  if (old.some((m) => m.type === type)) return patch;
  let next = { ...patch, cables: patch.cables.filter((c) => !heads.includes(c)) };
  for (const m of old) if (m.type === 'guitar' || m.type === 'input') next = dropModule(next, m.id);
  const spot = old.find((m) => m.type === 'guitar' || m.type === 'input'), m = makeModule(next, type, spot && { x: spot.x, y: spot.y });
  return addCable(addModule(next, m), [m.id, 'out', ids[0] ?? out, 'in']);
}
/** The one guitar that feeds the pedals, the built-in one or the visitor's own, alone or next to a synth; or null. */
export function sourceOf(patch) {
  const list = patch.modules.filter((m) => (m.type === 'guitar' || m.type === 'input') && chainOf(patch).heads.some((h) => h[0] === m.id));
  return list.length === 1 ? list[0] : null;
}
const BACK = 0.2; // how loud a synth stays under a guitar: at full level it is 4 to 17 dB louder than one that is plugged in
/** Plugs this guitar into the first pedal: in place of the other guitar, or next to a synth, which plays on more quietly through an amplifier of its own. */
export function joinGuitar(patch, type) {
  const { out, ids, heads } = chainOf(patch), old = sourceOf(patch), into = ids[0] ?? out;
  if (!out || patch.modules.some((m) => m.type === type)) return patch;
  let rest = old ? dropModule(patch, old.id) : patch;
  const low = Math.min(LIMITS.board, 40 + Math.max(0, ...rest.modules.map((o) => o.y + 200))), m = makeModule(rest, type, old ? { x: old.x, y: old.y } : { y: low });
  if (!old && heads.length && rest.modules.length + 2 <= LIMITS.modules) {
    const amp = makeModule(rest, 'amp', { x: 264, y: low, knobs: { level: BACK } });
    rest = heads.reduce((p, h) => addCable(cutCable(p, h), [h[0], h[1], amp.id, 'in']), addModule(rest, amp));
    rest = addCable(rest, [amp.id, 'out', into, 'in']);
  }
  return addCable(addModule(rest, m), [m.id, 'out', into, 'in']);
}
/** The same board with this guitar in place of the other one. A board that no guitar feeds stays as it is. */
export const swapGuitar = (patch, type) => (sourceOf(patch) ? joinGuitar(patch, type) : patch);

// ---------- links: a patch from a link is untrusted, so it is rebuilt from nothing, field by field ----------
const fail = (why) => { throw new Error(why); };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const number = (v, lo, hi, what) => (typeof v === 'number' && v >= lo && v <= hi ? v : fail(`${what} is out of range.`)); // NaN fails both tests
const text = (v, max, what) => (typeof v === 'string' && v.length <= max ? v : fail(`${what} is not valid text.`));

/** A clean copy of a patch someone sent, or an error that says what is wrong with it. */
export function readPatch(raw) {
  if (!isObj(raw) || raw.v !== 1) fail('This is not a patch from this page.');
  if (!Array.isArray(raw.modules) || raw.modules.length > LIMITS.modules) fail(`A patch holds up to ${LIMITS.modules} modules.`);
  if (!Array.isArray(raw.cables) || raw.cables.length > LIMITS.cables) fail(`A patch holds up to ${LIMITS.cables} cables.`);
  const patch = { v: 1, name: text(raw.name ?? '', 60, 'The name').replace(/[^\p{L}\p{N} '&.,!?()-]/gu, ''), modules: [], cables: [] };
  for (const m of raw.modules) {
    if (!isObj(m) || typeof m.type !== 'string' || !Object.hasOwn(MODULES, m.type)) fail('The patch holds a module this page does not know.');
    if (typeof m.id !== 'string' || !/^[a-z]{2,8}\d{1,4}$/.test(m.id) || patch.modules.some((x) => x.id === m.id)) fail('A module has a wrong or repeated id.');
    const spec = MODULES[m.type], clean = makeModule(patch, m.type, { id: m.id, x: number(m.x ?? 24, 0, LIMITS.board, 'A position'), y: number(m.y ?? 24, 0, LIMITS.board, 'A position') });
    if (m.on !== undefined) clean.on = typeof m.on === 'boolean' ? m.on : fail('A switch is neither on nor off.');
    for (const [name, v] of Object.entries(isObj(m.knobs ?? {}) ? m.knobs ?? {} : fail('The knobs are not valid.'))) {
      if (Object.hasOwn(spec.knobs, name)) clean.knobs[name] = number(v, spec.knobs[name].min, spec.knobs[name].max, `The knob ${spec.knobs[name].label}`);
      else if (spec.code && FAUST_KNOB.test(name) && Object.keys(clean.knobs).length < 32) clean.knobs[name] = number(v, -1e6, 1e6, 'A knob');
      else fail('The patch turns a knob that does not exist.');
    }
    for (const [name, v] of Object.entries(isObj(m.choices ?? {}) ? m.choices ?? {} : fail('The choices are not valid.'))) {
      if (!spec.choices || !Object.hasOwn(spec.choices, name) || !spec.choices[name].includes(v)) fail('The patch picks a choice that does not exist.');
      clean.choices[name] = v;
    }
    if (m.steps !== undefined) {
      if (!spec.steps || !Array.isArray(m.steps) || m.steps.length !== spec.steps) fail('The sequencer steps are not valid.');
      clean.steps = m.steps.map((s) => (s === null ? null : Number.isInteger(s) ? number(s, -24, 24, 'A step') : fail('A step is not a note.')));
    }
    if (m.code !== undefined) clean.code = spec.code ? text(m.code, LIMITS.code, 'The code') : fail('Only a code module holds code.');
    patch.modules.push(clean);
  }
  for (const c of raw.cables) {
    if (!Array.isArray(c) || c.length !== 4 || !c.every((s) => typeof s === 'string')) fail('A cable is not valid.');
    const why = cableError(patch, c);
    if (why) fail(why);
    patch.cables.push([...c]);
  }
  return patch;
}

const pipe = async (bytes, stream, max) => {
  const chunks = [], reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(chunks).arrayBuffer());
    if ((size += value.length) > max) { reader.cancel().catch(() => {}); fail('The patch in this link is too large.'); } // a small link can unpack to gigabytes
    chunks.push(value);
  }
};
const round = (v) => +v.toPrecision(5);

/** The patch as text for a link, with every value that is still at its default left out. */
export async function packPatch(patch) {
  const slim = { v: 1, name: patch.name, cables: patch.cables, modules: patch.modules.map((m) => {
    const spec = MODULES[m.type], odd = (o, def) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== def(k)));
    const knobs = odd(m.knobs, (k) => spec.knobs[k]?.def), choices = odd(m.choices, (k) => spec.choices[k][0]);
    for (const k in knobs) knobs[k] = spec.knobs[k] ? clamp(round(knobs[k]), spec.knobs[k].min, spec.knobs[k].max) : round(knobs[k]);
    return { id: m.id, type: m.type, x: Math.round(m.x), y: Math.round(m.y), ...(m.on === Boolean(MODULES[m.type].off) && { on: m.on }), ...(Object.keys(knobs).length && { knobs }),
      ...(Object.keys(choices).length && { choices }), ...(m.steps && { steps: m.steps }), ...(m.code && { code: m.code }) };
  }) };
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(slim)), new CompressionStream('deflate-raw'), LIMITS.json);
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export async function unpackPatch(packed) {
  if (typeof packed !== 'string' || packed.length > LIMITS.link) fail('This link is too long to be a patch.');
  if (!/^[\w-]+$/.test(packed)) fail('This link is damaged.');
  let json;
  try {
    const bytes = Uint8Array.from(atob(packed.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    json = JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'), LIMITS.json)));
  } catch (e) { fail(/too large/.test(e.message) ? e.message : 'This link is damaged.'); }
  return readPatch(json);
}
