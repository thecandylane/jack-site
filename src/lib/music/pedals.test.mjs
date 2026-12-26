import { test } from 'node:test';
import assert from 'node:assert/strict';

// The pedals run in the browser's audio thread. These few stand-ins let them run here.
const kinds = {};
Object.assign(globalThis, { sampleRate: 48000, AudioWorkletProcessor: class { port = { postMessage() {} }; }, registerProcessor: (name, Kind) => { kinds[name] = Kind; } });
await import('./worklet.js');

const sine = (hz, size, n = 48000) => Float32Array.from({ length: n }, (_, i) => size * Math.sin(2 * Math.PI * hz * i / 48000));
/** What a pedal makes of a sound. The first half second is left out: a filter needs a moment to settle. */
function through(kind, x, knobs) {
  const unit = new kinds[kind]({ processorOptions: {} }), out = new Float32Array(x.length), p = Object.fromEntries(Object.entries(knobs).map(([k, v]) => [k, [v]]));
  for (let i = 0; i + 128 <= x.length; i += 128) unit.process([[x.subarray(i, i + 128)]], [[out.subarray(i, i + 128)]], p);
  assert.ok(out.every(Number.isFinite));
  return out.subarray(24000);
}
/** How strong one pitch is in a sound. */
function part(x, hz) {
  let a = 0, b = 0;
  x.forEach((v, i) => { a += v * Math.cos(2 * Math.PI * hz * i / 48000); b += v * Math.sin(2 * Math.PI * hz * i / 48000); });
  return 2 * Math.hypot(a, b) / x.length;
}

test('the octave pedal sounds an octave below and an octave above the note', () => {
  for (const hz of [110, 196, 330]) {
    const low = through('octave', sine(hz, 0.3), { dry: 0, down: 1, up: 0 }), high = through('octave', sine(hz, 0.3), { dry: 0, down: 0, up: 1 });
    assert.ok(part(low, hz / 2) > 3 * part(low, hz), `${hz} Hz, below`);
    assert.ok(part(high, hz * 2) > 3 * part(high, hz), `${hz} Hz, above`);
  }
});

test('the envelope filter opens when you play harder', () => {
  const bright = (size) => part(through('wah', sine(1500, size), { sense: 0.4, low: 250, peak: 4, level: 1 }), 1500) / size;
  assert.ok(bright(0.4) > 3 * bright(0.02), `${bright(0.4)} against ${bright(0.02)}`);
});

test('the phaser moves a notch through the sound, and stays quiet enough at full feedback', () => {
  const swept = through('phaser', sine(700, 0.3, 48000 * 3), { rate: 1, depth: 1, back: 0 }), sizes = [];
  for (let i = 0; i + 480 <= swept.length; i += 480) sizes.push(Math.max(...swept.subarray(i, i + 480).map(Math.abs)));
  assert.ok(Math.min(...sizes) < 0.25 * Math.max(...sizes), 'the note dips as the notch passes');
  assert.ok(Math.max(...through('phaser', sine(700, 0.3, 48000 * 3), { rate: 1, depth: 1, back: 0.8 }).map(Math.abs)) < 1);
});

test('the wah sweeps from the heel to the toe', () => {
  const at = (hz, pedal) => part(through('wah', sine(hz, 0.3), { sense: 0, low: pedal, peak: 5, level: 1 }), hz);
  assert.ok(at(450, 450) > 3 * at(2000, 450), 'heel');
  assert.ok(at(2000, 2000) > 3 * at(450, 2000), 'toe');
});

test('the looper repeats what it heard, adds to it on time, and can be cleared', () => {
  const unit = new kinds.loop({ processorOptions: {} }), said = [], none = new Float32Array(128), level = { level: [1] };
  unit.port.postMessage = (m) => said.push(m);
  /** One block; `v` is held through all of it. */
  const block = (v) => { const out = [new Float32Array(128), new Float32Array(128)]; unit.process([[none.map(() => v)]], [out], level); return out[0][64]; };
  const press = (o = {}) => unit.port.onmessage({ data: o }), size = 100;
  assert.equal(block(0.5), 0.5); // passes through
  press(); for (let i = 0; i < size; i++) assert.equal(block(i === 50 ? 0.5 : 0), i === 50 ? 0.5 : 0);
  press(); for (let round = 0; round < 2; round++) for (let i = 0; i < size; i++) assert.equal(block(0), i === 50 ? 0.5 : 0);
  press({ lag: 10 * 128 / 48000 }); for (let i = 0; i < size; i++) block(i === 80 ? 0.25 : 0); // heard ten blocks late, so it belongs at 70
  press(); for (let i = 0; i < size; i++) assert.ok(Math.abs(block(0) - (i === 50 ? 0.5 : i === 70 ? 0.25 : 0)) < 0.001, String(i));
  press({ clear: true }); for (let i = 0; i < size; i++) assert.equal(block(0), 0);
  assert.deepEqual(said, ['record', 'play', 'over', 'play', 'empty']);
});

test('with drums a loop is a whole number of beats, and a late guitar still sounds on the beat', () => {
  // Sizes in blocks of 128 samples: a beat is 100, the guitar arrives 10 late. A note is played on beat 2, one just before the end.
  const beat = 100 * 128 / 48000, lag = 10 * 128 / 48000, none = new Float32Array(128);
  for (const pressed of [397, 400, 404]) {
    const unit = new kinds.loop({ processorOptions: {} }), press = () => unit.port.onmessage({ data: { beat, lag } });
    const block = (v) => { const out = [new Float32Array(128), new Float32Array(128)]; unit.process([[none.map(() => v)]], [out], { level: [1] }); return out[0][64] - v; };
    const play = (t) => (t === 100 + 10 || t === 395 + 10 ? 0.5 : 0); // when it arrives
    press();
    const heard = [];
    for (let t = 0; t < 1200; t++) { if (t === pressed) press(); heard.push(block(play(t))); }
    assert.equal(unit.size, 400 * 128, String(pressed));
    const near = (t) => assert.ok(Math.abs(heard[t] - 0.5) < 0.05, `${pressed}: ${heard[t]} at ${t}`);
    for (const t of [500, 900, 795, 1195]) near(t); // on beat 2 of each round, and just before its end
    assert.ok(heard.filter((v, t) => t > 420 && Math.abs(v) > 0.01).length === 4, String(pressed));
  }
});

test('the drums start on the beat, keep the bar while they are off, and never hit between the steps', () => {
  const unit = new kinds.beat({ processorOptions: { first: { beat: 'rock' } } }), step = 48000 * 60 / 120 / 4; // 120 bpm: 6000 samples a sixteenth
  const run = (n) => { const o = [0, 1, 2].map(() => new Float32Array(n)); for (let i = 0; i + 128 <= n; i += 128) unit.process([], o.map((x) => [x.subarray(i, i + 128)]), { bpm: [120] }); return o; };
  const hits = (x) => [...x.keys()].filter((i) => x[i] > 0.5 && !(x[i - 1] > 0.5));
  assert.deepEqual(hits(run(1280)[0]), []);
  unit.port.onmessage({ data: { going: true, fresh: true } });
  const bars = 128 * 1500, [kick, snare, hat] = run(bars).map((x) => hits(x).map((i) => Math.round(i / step * 10) / 10));
  assert.deepEqual([kick.slice(0, 4), snare.slice(0, 2), hat.slice(0, 3)], [[0, 8, 10, 16], [4, 12], [0, 2, 4]]);
  unit.port.onmessage({ data: { going: false } }); run(128 * 1000);
  unit.port.onmessage({ data: { going: true, fresh: false } });
  const back = (1500 + 1000) * 128 / step;
  assert.ok(hits(run(128 * 1500)[1]).slice(1).every((i) => { const at = (back + i / step) % 8; return Math.abs(at - 4) < 0.01; }), 'the snare is still on two and four');
});

test('a loop that reaches a minute closes by itself, and a sound that is not a number is not kept', () => {
  const unit = new kinds.loop({ processorOptions: {} }), out = [new Float32Array(128), new Float32Array(128)];
  unit.port.onmessage({ data: {} });
  const bad = new Float32Array(128).fill(NaN);
  for (let i = 0; i < 60 * 375 + 10; i++) unit.process([[bad]], [out], { level: [1] });
  assert.equal(unit.state, 'play');
  assert.ok(out[0].every((v) => v === 0));
});
