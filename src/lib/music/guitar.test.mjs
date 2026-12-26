import { test } from 'node:test';
import assert from 'node:assert/strict';

// The guitar runs in the browser's audio thread. These few stand-ins let it run here.
const kinds = {};
Object.assign(globalThis, { sampleRate: 48000, AudioWorkletProcessor: class { port = { postMessage() {} }; }, registerProcessor: (name, Kind) => { kinds[name] = Kind; } });
await import('./worklet.js');

const knobs = { bpm: [100], tone: [0.6], level: [0.8] };
function guitar() {
  const g = new kinds.guitar({ processorOptions: { first: { riff: 'off' } } });
  return { tell: (data) => g.port.onmessage({ data }), play(seconds) {
    const out = new Float32Array(Math.round(seconds * 375) * 128);
    for (let i = 0; i < out.length; i += 128) g.process([[], []], [[out.subarray(i, i + 128)]], knobs);
    return out;
  } };
}
const loud = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
/** The pitch as a MIDI note: the shift at which the sound is most like itself. */
function pitch(x, near) {
  const like = (lag) => { let sum = 0; for (let i = 0; i < 6000; i++) sum += x[i] * x[i + lag]; return sum; };
  const mid = 48000 / (440 * 2 ** ((near - 69) / 12)), lags = Array.from({ length: Math.round(mid * 0.5) }, (_, i) => Math.round(mid * 0.78) + i);
  const best = lags.reduce((a, b) => (like(b) > like(a) ? b : a)), [a, b, c] = [-1, 0, 1].map((d) => like(best + d));
  return 69 + 12 * Math.log2(48000 / (best + (a - c) / (2 * (a - 2 * b + c))) / 440);
}
const close = (got, want) => assert.ok(Math.abs(got - want) < 0.12, `${got.toFixed(2)}, expected ${want}`);

test('a ringing string bends, comes back, and slurs to a new note without a new pluck', () => {
  const g = guitar();
  g.tell({ pluck: 57, hit: 1 });
  g.play(0.2); close(pitch(g.play(0.2), 57), 57);
  g.tell({ bend: 2, over: 40 }); g.play(0.1); close(pitch(g.play(0.2), 59), 59);
  g.tell({ bend: 0, over: 40 }); g.play(0.1); close(pitch(g.play(0.2), 57), 57);
  const before = loud(g.play(0.05));
  g.tell({ slur: 60, over: 20 }); g.play(0.05); const after = g.play(0.2);
  close(pitch(after, 60), 60);
  assert.ok(loud(after) < before * 1.1, 'a slur adds no new hit');
  g.tell({ pluck: 62, hit: 1 }); g.play(0.1);
  assert.ok(loud(g.play(0.1)) > 0.01);
});

test('a string waits its turn in a strum, and a hand on the strings stops them', () => {
  const g = guitar();
  g.tell({ pluck: 57, hit: 1, wait: 50 });
  assert.equal(loud(g.play(0.045)), 0);
  assert.ok(loud(g.play(0.1)) > 0.01);
  g.tell({ mute: true }); g.play(0.3);
  assert.ok(loud(g.play(0.1)) < 0.001);
});

test('a note can lie between two frets', () => {
  const g = guitar();
  g.tell({ pluck: 55.5, hit: 1 });
  g.play(0.2); close(pitch(g.play(0.2), 55.5), 55.5);
});

test('a slide starts beside the note and glides into it', () => {
  const g = guitar(), s = new kinds.guitar({ processorOptions: { first: { riff: 'slide' } } }), out = new Float32Array(48000 * 2 - (48000 * 2) % 128);
  for (let i = 0; i < out.length; i += 128) s.process([[], []], [[out.subarray(i, i + 128)]], { ...knobs, bpm: [60] }); // the third note, from 69 to 71, begins at 1.5 s
  assert.ok(pitch(out.subarray(72100, 80000), 70) < 70.6, 'on its way');
  assert.ok(Math.abs(pitch(out.subarray(84000), 71) - 71) < 0.3, 'arrived');
  assert.equal(loud(g.play(0.05)), 0);
});
