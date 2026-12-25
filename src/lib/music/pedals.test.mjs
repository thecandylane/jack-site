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
