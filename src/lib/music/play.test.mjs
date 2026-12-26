import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoGain, beatOf, noteOf, pitchOf, tap } from './play.js';

/** A string: overtones that fade faster the higher they are, with the second one louder than the note itself. */
const string = (hz, rate, size = 0.2) => Float32Array.from({ length: 4096 }, (_, i) => [0.6, 1, 0.5, 0.35, 0.2].reduce((s, a, k) => s + size * a * Math.sin(2 * Math.PI * hz * (k + 1) * i / rate + k) * Math.exp(-i * (k + 1) / rate / 2), 0));

test('the tuner hears every string to within two cents, also in low tunings', () => {
  for (const rate of [44100, 48000]) for (const midi of [28, 37, 40, 42, 45, 49, 50, 54, 55, 59, 64, 76]) for (const off of [-30, 0, 12]) {
    const hz = 440 * 2 ** ((midi - 69 + off / 100) / 12), heard = pitchOf(string(hz, rate), rate), { name, octave, cents } = noteOf(heard);
    assert.equal(`${name}${octave}`, `${['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][midi % 12]}${Math.floor(midi / 12) - 1}`, `${midi} ${off} at ${rate}`);
    assert.ok(Math.abs(cents - off) <= 2, `${midi}: ${cents} instead of ${off}`);
  }
});

test('the tuner says nothing about silence, hiss and noise', () => {
  assert.equal(pitchOf(new Float32Array(4096), 48000), null);
  assert.equal(pitchOf(string(110, 48000, 0.0005), 48000), null);
  let seed = 1;
  assert.equal(pitchOf(Float32Array.from({ length: 4096 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5)), 48000), null);
});

test('taps give a speed, and a pause starts over', () => {
  let t = [];
  for (const at of [0, 510, 990, 1500]) t = tap(t, at);
  assert.equal(beatOf(t), 0.5);
  t = tap(t, 9000);
  assert.equal(beatOf(t), null);
  assert.equal(beatOf(tap(t, 9300)), 0.3);
});

test('automatic gain sets the knob once from hard strums, then only turns down', () => {
  let state = {}, gain = 1;
  const play = (peak, looks) => { for (let i = 0; i < looks; i++) { state = autoGain(state, peak, gain, 6); gain = state.gain ?? gain; } };
  play(0.001, 100); assert.equal(gain, 1, 'silence teaches nothing');
  play(0.1, 10); play(0.25, 5); play(0.1, 20); assert.equal(gain, 3, 'the hardest strum counts');
  play(0.03, 200); assert.equal(gain, 3, 'a quiet passage stays quiet');
  play(0.5, 1); assert.equal(gain, 1.5, 'too loud goes down at once');
  state = {}; play(0.02, 40); assert.equal(gain, 6, 'never past the end of the knob');
});
