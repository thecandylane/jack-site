// Turns a patch into one Pure Data file (main.pd), for a computer without this page, such as a Raspberry Pi with
// Patchbox OS. Every module becomes a subpatch made of Pure Data's own objects. What does not map cleanly passes its
// sound through or keeps its knob where it stood, and is named in `missing`, so the page can say so.
import { MODULES } from './modules.js';
import { loopCables } from './patch.js';
import { specOf } from './faust.js';

const num = (v) => String(+v.toPrecision(6));

/** One window of a Pure Data file: objects get numbers in the order they are written, and cables use those numbers. */
class Canvas {
  lines = []; cables = []; count = 0;
  put(kind, words, x = 20 + (this.count % 8) * 95, y = 60 + Math.floor(this.count / 8) * 45) { this.lines.push(`#X ${kind} ${Math.round(x)} ${Math.round(y)} ${words};`); return this.count++; }
  obj(words, x, y) { return this.put('obj', words, x, y); }
  msg(words, x, y) { return this.put('msg', words, x, y); }
  sub(name, inner, x, y) { this.lines.push(`#N canvas 60 60 820 620 ${name} 0;`, ...inner.lines, ...inner.cables, `#X restore ${Math.round(x)} ${Math.round(y)} pd ${name};`); return this.count++; }
  /** Connects a to b and returns b. */
  join(a, b, inlet = 0, outlet = 0) { this.cables.push(`#X connect ${a} ${outlet} ${b} ${inlet};`); return b; }
  /** Objects in a row, each fed by the one before; returns the last. */
  row(from, ...words) { return words.reduce((a, w) => this.join(a, this.obj(w)), from); }
  /** An object fed by a signal at each inlet. */
  mix(words, ...from) { const o = this.obj(words); from.forEach((a, i) => this.join(a, o, i)); return o; }
}

const wave = (c, kind, hz) => {
  if (kind === 'sine') return c.mix('osc~', hz);
  const p = c.row(hz, 'phasor~', '-~ 0.5');
  if (kind === 'sawtooth') return c.row(p, '*~ 2');
  if (kind === 'square') return c.row(p, '*~ 1e+06', 'clip~ -1 1');
  return c.row(p, 'abs~', '*~ 4', '-~ 1');
};
/** Bangs from a gate: outlet 0 when it opens, outlet 1 when it closes. */
const edges = (c, gate) => c.mix('threshold~ 0.5 0 0.5 0', gate);
/** A message box behind an outlet, and a line that follows it. */
const line = (c, from, words, outlet = 0) => c.row(c.join(from, c.msg(words), 0, outlet), 'vline~');
const lowpass = (c, x, hz, q) => { const f = c.mix(`vcf~ ${num(q)}`, x, hz), g = c.obj(`*~ ${num(q)}`); return c.join(f, g, 0, 1); }; // vcf~ is 1 at its peak; times q makes it 1 in the lows, like the page's filter
const wetDry = (c, x, wet, K, keep) => c.mix('+~', c.mix('*~', x, c.row(K.sig('mix'), `*~ -${keep}`, '+~ 1')), c.mix('*~', wet, K.sig('mix')));

// Each builder gets the canvas, its inlets, and K for the knobs: K.sig(name) is a signal with its cable added,
// K.box(name) the number box alone, K.at(name) the number itself, for places where Pure Data takes no signal.
const BUILD = {
  osc(c, { pitch }, K, m) {
    const octaves = c.mix('+~', c.mix('+~', pitch, c.row(K.sig('tune'), '/~ 12')), c.row(K.sig('fine'), '/~ 1200'));
    return { out: c.mix('*~', wave(c, m.choices.wave, c.row(octaves, '*~ 0.693147', 'exp~', '*~ 261.626')), K.sig('level')) };
  },
  noise: (c, _, K) => ({ out: c.mix('*~', c.mix('lop~', c.obj('noise~'), K.box('tone')), K.sig('level')) }),
  drum(c, { gate }, K, m) {
    const hit = edges(c, gate), ms = num(K.at('decay') * 2000), ratio = 2 ** (K.at('tune') / 12), kind = m.choices.sound;
    const body = (hz, drop, fall) => c.row(line(c, hit, `${num((hz + drop) * ratio)} \\, ${num(hz * ratio)} ${fall}`), 'osc~');
    const ramp = line(c, hit, kind === 'clap' ? `1 \\, 0 9 \\, 1 0 10 \\, 0 9 10 \\, 1 0 20 \\, 0 ${ms} 20` : `1 \\, 0 ${ms}`), fade = c.mix('*~', ramp, ramp), hiss = (...f) => c.mix('*~', c.row(c.obj('noise~'), ...f), fade);
    let s;
    if (kind === 'kick') s = c.mix('*~', body(48, 170, 60), fade);
    else if (kind === 'snare') s = c.mix('+~', c.row(c.mix('*~', body(185, 60, 40), line(c, hit, '1 \\, 0 110')), '*~ 0.5'), c.row(hiss('hip~ 1500'), '*~ 0.6'));
    else if (kind === 'hat') s = c.row(hiss('hip~ 7000', 'hip~ 7000'), '*~ 0.9');
    else s = c.row(hiss(`bp~ ${num(1200 * ratio)} 1.5`), '*~ 1.5');
    return { out: c.mix('*~', s, K.sig('level')) };
  },
  guitar: (c, _, K) => ({ out: c.mix('*~', c.obj('adc~ 1'), K.sig('level')) }),
  keys(c, _, K) {
    const midi = c.obj('notein'), one = c.join(midi, c.obj('poly 1 1')), hit = c.obj('moses 1'), gate = c.obj('sig~');
    c.join(midi, one, 1, 1);
    c.join(one, hit, 0, 2);
    c.join(c.join(hit, c.msg('0')), gate);
    c.join(c.row(c.join(hit, c.obj('/ 282'), 0, 1), '+ 0.55'), gate); // 0.55 to 1, by how hard the key was hit
    const note = c.row(c.join(one, c.obj('- 60'), 0, 1), '/ 12');
    return { pitch: c.row(c.join(note, c.msg(`\\$1 ${num(K.at('glide') * 1000)}`)), 'line~'), gate };
  },
  key: (c, _, K) => ({ pitch: c.row(K.sig('note'), '/~ 12') }),
  clock(c, _, K) {
    const bar = c.row(K.sig('bpm'), '/~ 240', 'phasor~'), beat = (n) => c.row(bar, `*~ ${n}`, 'wrap~', '*~ -1', '+~ 0.5', '*~ 1e+06', 'clip~ 0 1');
    return { s16: beat(16), s8: beat(8), s4: beat(4), bar: beat(1) };
  },
  seq(c, { clock }, K, m) {
    const n = K.at('length'), now = c.join(edges(c, clock), c.obj('f')), next = c.row(now, '+ 1', `mod ${n}`), pick = c.join(now, c.obj(`sel ${Array.from({ length: n }, (_, i) => i).join(' ')}`));
    const note = c.obj('unpack f f'), sum = c.obj('+'), open = c.obj('sig~');
    c.join(next, now, 1);
    m.steps.slice(0, n).forEach((s, i) => c.join(c.join(pick, c.msg(s === null ? '0' : `${s} 1`), 0, i), s === null ? open : note));
    c.join(note, sum); c.join(K.box('move'), sum, 1); c.join(note, open, 0, 1);
    c.join(clock, c.obj(`delwrite~ ${m.id}-clock 20`)); // the gate waits 5 ms, so the note is already right when it opens
    return { pitch: c.row(sum, '/ 12', 'sig~'), gate: c.mix('*~', c.obj(`delread~ ${m.id}-clock 5`), open) };
  },
  filter(c, { in: x }, K, m) {
    const peak = K.at('res');
    if (m.choices.mode === 'highpass') return { out: c.mix('hip~', c.mix('hip~', x, K.box('cutoff')), K.box('cutoff')) };
    if (m.choices.mode === 'bandpass') return { out: c.mix(`vcf~ ${num(0.5 + peak / 2)}`, x, K.sig('cutoff')) };
    return { out: lowpass(c, lowpass(c, x, K.sig('cutoff'), 1), K.sig('cutoff'), Math.max(1, 10 ** (peak / 20))) };
  },
  env(c, { gate }, K) { // straight lines, squared, so they fade the way ears expect
    const e = edges(c, gate), a = num(K.at('a') * 1000), v = c.obj('vline~');
    c.join(c.join(e, c.msg(`1 ${a} \\, ${num(Math.sqrt(K.at('s')))} ${num(K.at('d') * 1000)} ${a}`)), v);
    c.join(c.join(e, c.msg(`0 ${num(K.at('r') * 1000)}`), 0, 1), v);
    return { out: c.mix('*~', c.mix('*~', v, v), K.sig('amount')) };
  },
  amp: (c, { in: x }, K) => ({ out: c.mix('*~', x, K.sig('level')) }),
  lfo: (c, _, K, m) => ({ out: c.mix('*~', wave(c, m.choices.wave, K.sig('rate')), K.sig('depth')) }),
  mixer: (c, i, K) => ({ out: ['a', 'b', 'c', 'd'].map((k, j) => c.mix('*~', i[`in${j + 1}`], K.sig(k))).reduce((a, b) => c.mix('+~', a, b)) }),
  preamp(c, { in: x }, K) { // each tone knob adds a part of the sound, or takes it away
    const add = (y, k, band) => c.mix('+~', y, c.row(band, `*~ ${num(10 ** (K.at(k) / 20) - 1)}`)), bell = (y, hz, q) => c.mix(`vcf~ ${q}`, y, c.obj(`sig~ ${hz}`));
    let y = add(x, 'bass', c.row(x, 'lop~ 180'));
    y = add(y, 'mid', bell(y, 480, 0.7));
    y = add(y, 'treble', c.row(y, 'hip~ 1600'));
    return { out: c.mix('*~', add(y, 'bright', bell(y, 3200, 0.9)), K.sig('gain')) };
  },
  drive(c, { in: x }, K, m) {
    const push = c.mix('*~', c.row(x, 'hip~ 70'), K.sig('gain'));
    const bent = m.choices.kind === 'soft' ? c.mix('*~', push, c.row(c.mix('*~', push, push), '+~ 1', 'rsqrt~')) // x / sqrt(1 + x * x), close to tanh
      : c.row(push, ...(m.choices.kind === 'hard' ? ['clip~ -0.8 0.8'] : ['*~ 3', 'clip~ -0.7 0.95', 'hip~ 20']));
    return { out: c.mix('*~', c.mix('lop~', bent, K.box('tone')), K.sig('level')) };
  },
  chorus(c, { in: x }, K, m) {
    c.join(x, c.obj(`delwrite~ ${m.id}-line 50`));
    const swing = c.mix('*~', c.mix('osc~', K.sig('rate')), c.row(K.sig('depth'), '*~ 6'));
    return { out: wetDry(c, x, c.row(c.mix('+~', c.row(swing, '+~ 13', `vd~ ${m.id}-line`), c.row(swing, '*~ -1', '+~ 17', `vd~ ${m.id}-line`)), '*~ 0.6'), K, 0.4) };
  },
  wah(c, { in: x }, K, m) {
    // The loudness in Pure Data's own steps of 128 samples: up at once, down by a little each step. vcf~ is twice as wide as the page's filter at the same number.
    const now = c.row(x, 'env~ 512 128', 'dbtorms', 't b f'), top = c.obj('max'), held = c.obj('f');
    c.join(now, top, 1, 1); c.join(now, held); c.join(c.row(held, '* 0.987'), top); c.join(top, held, 1);
    const hz = c.row(c.mix('+~', c.mix('*~', c.row(c.join(top, c.msg('\\$1 3')), 'line~', '*~ 16970'), K.sig('sense')), K.sig('low')), 'clip~ 40 6000');
    const f = c.mix(`vcf~ ${num(K.at('peak') * 2)}`, x, hz), tone = m.choices.mode === 'lowpass' ? c.join(f, c.obj(`*~ ${num(Math.sqrt(K.at('peak')))}`), 0, 1) : f;
    return { out: c.mix('*~', tone, K.sig('level')) };
  },
  foot: (c, { in: x }, K) => ({ out: c.mix('*~', c.mix(`vcf~ ${num(K.at('peak') * 2)}`, x, K.sig('pedal')), K.sig('level')) }),
  phaser(c, { in: x }, K, m) { // Pure Data's own example H15.phaser, with this page's sweep; the numbers fit a card at 48 kHz
    const sweep = c.row(c.mix('*~', c.row(K.sig('rate'), 'phasor~', '-~ 0.5', 'abs~', '*~ 2'), K.sig('depth')), '*~ 2.4953', 'exp~', '*~ -0.023562', 'exp~');
    const back = c.mix('*~', c.obj(`delread~ ${m.id}-back 0`), K.sig('back'));
    let s = c.mix('+~', x, back);
    for (let i = 0; i < 4; i++) s = c.mix('rpole~', c.mix('rzero_rev~', s, sweep), sweep);
    c.join(s, c.obj(`delwrite~ ${m.id}-back 20`));
    return { out: c.row(c.mix('+~', x, c.mix('*~', s, c.row(K.sig('back'), '*~ -0.5', '+~ 1'))), '*~ 0.6') };
  },
  octave(c, { in: x }, K, m) {
    const low = c.row(x, 'lop~ 250', 'lop~ 250'), side = c.mix('samphold~', c.obj(`r~ ${m.id}-side`), c.row(low, '*~ 1e+06', 'clip~ 0 1')); // 0 or 1, changed once in each wave
    c.join(c.row(side, '*~ -1', '+~ 1'), c.obj(`s~ ${m.id}-side`));
    const below = c.mix('*~', c.mix('*~', low, c.row(side, '*~ 4', '-~ 2')), K.sig('down')), above = c.mix('*~', c.row(x, 'abs~', 'hip~ 40', '*~ 1.5'), K.sig('up'));
    return { out: c.mix('+~', c.mix('+~', c.mix('*~', x, K.sig('dry')), below), above) };
  },
  tremolo: (c, { in: x }, K) => ({ out: c.mix('*~', x, c.row(c.mix('*~', c.row(c.mix('osc~', K.sig('rate')), '-~ 1', '*~ 0.5'), K.sig('depth')), '+~ 1')) }),
  delay(c, { in: x }, K, m) {
    const tape = c.join(x, c.obj(`delwrite~ ${m.id}-line 2500`)), wet = c.mix('lop~', c.row(K.sig('time'), '*~ 1000', `vd~ ${m.id}-line`), K.box('tone'));
    c.join(c.row(c.mix('*~', wet, K.sig('repeat')), 'clip~ -4 4'), tape);
    return { out: wetDry(c, x, wet, K, 0.3) };
  },
  reverb(c, { in: x }, K) { // rev3~ comes with Pure Data: level in dB, liveness, crossover in Hz, damping
    const room = c.join(x, c.obj(`rev3~ 100 ${num(75 + 20 * K.at('size'))} 3000 ${num(5 + 45 * K.at('damp'))}`)), both = c.join(room, c.obj('+~'));
    c.join(room, both, 1, 1);
    return { out: wetDry(c, x, c.row(both, '*~ 0.4'), K, 0.6) };
  },
  cab: (c, { in: x }) => ({ out: c.row(x, 'hip~ 80', 'lop~ 4600', 'lop~ 5200', '*~ 1.3') }),
  out(c, { in: x }, K) { const s = c.row(c.mix('*~', x, K.sig('level')), 'clip~ -0.95 0.95'); c.mix('dac~', s, s); return {}; },
};
BUILD.input = BUILD.guitar;
for (const type of ['comp', 'faust', 'scope', 'loop', 'tuner', 'beat']) BUILD[type] = (_, { in: x }) => ({ out: x });

// Knobs that are a plain number in Pure Data here, so a cable into them does nothing there.
const PLAIN = { noise: ['tone'], drum: ['tune', 'decay'], guitar: ['bpm', 'tone'], keys: ['glide'], clock: ['swing'], seq: ['length', 'move'], filter: ['res'], env: ['a', 'd', 's', 'r'], drive: ['tone'], delay: ['tone'], reverb: ['size', 'damp'], wah: ['peak'], foot: ['peak'], loop: ['level'], comp: ['sustain', 'level'], cab: ['bass', 'mid', 'treble'], preamp: ['bass', 'mid', 'treble', 'bright'], beat: ['bpm', 'level'] };
const NOTES = {
  faust: 'Your code: the sound passes through. Faust’s own tool faust2puredata makes a Pure Data object from it.', comp: 'Compressor: the sound passes through.', scope: 'Scope: the sound passes through.', loop: 'Looper: the sound passes through.', tuner: 'Tuner: the sound passes through.', beat: 'Drums: the sound passes through.',
  guitar: 'Guitar: it becomes the input of the sound card, for a real guitar.', cab: 'Speaker: its bass, middle and treble knobs.',
};

/** A folder name from a patch name. It ends up in a shell command, and the name may come from a link: letters, digits and dashes only. */
export const pdFolder = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'patch';

/** @returns {{ text: string, missing: string[] }} the file, and one line for each thing that does not come along */
export function toPd(patch) {
  const main = new Canvas(), at = new Map(), loops = loopCables(patch), missing = new Set(), sends = new Map();
  main.put('text', `${(patch.name || 'A patch').replace(/[^\p{L}\p{N} ]/gu, '')} - made with the music page of schliewesystems.com. The number boxes in each subpatch are its knobs.`, 20, 8);
  main.join(main.obj('loadbang', 20, 50), main.msg('\\; pd dsp 1', 20, 75));

  for (const m of patch.modules) {
    const row = MODULES[m.type], c = new Canvas(), cabled = new Set(patch.cables.filter((x) => x[2] === m.id).map((x) => x[3]));
    const plain = (k) => PLAIN[m.type]?.includes(k) || (m.type === 'filter' && m.choices.mode === 'highpass');
    const inputs = [...row.ins, ...Object.keys(row.knobs).filter((k) => cabled.has(k) && !plain(k))], outs = Object.keys(row.outs);
    const inlets = Object.fromEntries(inputs.map((p, i) => [p, c.obj('inlet~', 20 + i * 95, 15)])), boxes = {}, signals = {};
    const K = {
      at: (k) => m.knobs[k],
      box: (k) => (boxes[k] ??= c.join(c.join(c.obj('loadbang'), c.msg(num(m.knobs[k]))), c.put('floatatom', '7 0 0 0 - - - 0'))),
      sig: (k) => (signals[k] ??= (() => {
        const s = row.knobs[k], base = c.join(K.box(k), c.obj('sig~'));
        if (inlets[k] === undefined) return base;
        return c.row(s.oct ? c.mix('*~', base, c.row(inlets[k], `*~ ${num(s.oct * Math.LN2)}`, 'exp~')) : c.mix('+~', base, c.row(inlets[k], `*~ ${num(s.cv ?? s.max - s.min)}`)), `clip~ ${num(s.min)} ${num(s.oct ? 16000 : s.max)}`);
      })()),
    };
    const past = !m.on && row.pedal, made = past ? { out: inlets.in } : BUILD[m.type](c, inlets, K, m); // a pedal that is off is only a cable
    outs.forEach((p, i) => c.join(made[p], c.obj('outlet~', 20 + i * 95, 560)));
    at.set(m.id, { n: main.sub(m.id, c, 20 + m.x * 0.75, 130 + m.y * 0.5), inputs, outs });

    if (past) continue;
    if (NOTES[m.type]) missing.add(NOTES[m.type]);
    if (m.knobs.swing) missing.add('Clock: its swing.');
    for (const k of cabled) if (!inputs.includes(k) && row.knobs[k]) missing.add(`${row.name}: the cable into ${specOf(m).knobs[k].label}.`);
  }
  for (const x of patch.cables) {
    const a = at.get(x[0]), b = at.get(x[2]), inlet = b.inputs.indexOf(x[3]), outlet = a.outs.indexOf(x[1]);
    if (inlet < 0) continue;
    if (!loops.has(x)) { main.join(a.n, b.n, inlet, outlet); continue; }
    const name = `${x[0]}-${x[1]}`; // Pure Data refuses a loop of sound cables; a named send and receive makes the same loop, one block later
    if (!sends.has(name)) sends.set(name, main.join(a.n, main.obj(`s~ ${name}`), 0, outlet));
    main.join(main.obj(`r~ ${name}`), b.n, inlet);
  }
  return { text: ['#N canvas 40 40 1200 760 12;', ...main.lines, ...main.cables, ''].join('\n'), missing: [...missing] };
}
