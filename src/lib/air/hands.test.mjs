import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHORDS, SCALES, createPlayer, fingersUp, notesOf, rake } from './hands.js';

const SIZE = 0.2, ASPECT = 4 / 3; // a hand's length in the picture, and the picture's shape
// A hand pointing up with its wrist at x, y and `up` fingers stretched. A pinched hand holds a pick.
function hand(x, y, { up = 4, pinched = false } = {}) {
  const p = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  p[9] = { x, y: y - SIZE, z: 0 };
  [[6, 8], [10, 12], [14, 16], [18, 20]].forEach(([joint, tip], i) => {
    p[joint] = { x, y: y - SIZE * 1.4, z: 0 };
    p[tip] = { x, y: y - SIZE * (i < up ? 1.9 : 0.8), z: 0 };
  });
  p[4] = { ...p[8], x: p[8].x + (pinched ? 0 : SIZE * 0.7) };
  return { points: p };
}
const FRAME = 1000 / 30;
const noise = () => { let seed = 7; return () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2; };
const swing = (hz, size = 0.5) => (t) => -size * Math.cos(2 * Math.PI * hz * t / 1000); // starts above the strings

/** Feeds a strumming hand whose height follows path(ms), in hands; returns what was played. */
function strum(path, ms, { x = 0.3, other, shake = 0, drop = () => false, pinched, from = 0, ...settings } = {}) {
  const player = createPlayer(settings), out = [], rand = noise();
  for (let i = 0, t = 0; t <= ms; t = ++i * FRAME) {
    const hands = drop(t) ? [] : [hand(x, 0.6 + SIZE * (path(t) + shake * rand()), { pinched })];
    if (other) hands.push(hand(other.x, 0.5, other));
    const { played } = player.frame(hands, t);
    if (played && t >= from) out.push(played);
  }
  return out;
}

test('every swing through the strings is one strum, down and up in turn', () => {
  for (const hz of [1.5, 2, 3, 4, 5]) {
    const got = strum(swing(hz), 4000), want = 4 * hz * 2;
    assert.ok(Math.abs(got.length - want) <= 1, `${hz} Hz: ${got.length} strums, expected ${want}`);
    got.forEach((s, i) => i && assert.notEqual(s.dir, got[i - 1].dir));
  }
});

test('a still hand makes no sound, even when the tracker shakes', () => {
  assert.deepEqual(strum(() => 0, 10_000, { shake: 0.03 }), []);
  assert.deepEqual(strum(() => 0, 10_000, { shake: 0.03, mode: 'solo', other: { x: 0.8, up: 1 } }).filter((p) => p.kind === 'pick'), []);
});

test('a slow way back is silent, so down strums can be played alone', () => {
  const path = (t) => { const p = t % 1000; return p < 100 ? -0.6 + 1.2 * p / 100 : 0.6 - 1.2 * (p - 100) / 900; }; // 100 ms down, 900 ms up
  const got = strum(path, 6000);
  assert.ok(got.length >= 5 && got.length <= 6, `${got.length} strums`);
  assert.ok(got.every((s) => s.dir === 'down'));
});

test('from the second swing on, a strum lands within 45 ms of the hand crossing the strings', () => {
  for (const hz of [1.5, 2, 3, 4]) {
    const half = 500 / hz, off = strum(swing(hz), 6000, { from: 2 * half }).map((s) => (s.at % half) - half / 2);
    assert.ok(Math.max(...off.map(Math.abs)) <= 45, `${hz} Hz: ${Math.min(...off).toFixed()} to ${Math.max(...off).toFixed()} ms`);
  }
});

test('two lost pictures do not lose the beat, a long gap does not make a strum', () => {
  const whole = strum(swing(2), 4000).length, blink = strum(swing(2), 4000, { drop: (t) => Math.round(t / FRAME) % 15 < 2 }).length;
  assert.ok(Math.abs(whole - blink) <= 2, `${whole} and ${blink}`);
  assert.deepEqual(strum((t) => (t < 1000 ? -1 : 1), 3000, { drop: (t) => t > 900 && t < 1500 }), []);
});

test('the right hand strums, and a left-handed player swaps the hands', () => {
  const right = strum(swing(2), 3000, { x: 0.3, other: { x: 0.8, up: 2 } });
  assert.ok(right.length >= 10);
  assert.equal(right.at(-1).chord.name, 'C');
  const left = strum(swing(2), 3000, { x: 0.7, other: { x: 0.2, up: 3 }, lefty: true });
  assert.ok(left.length >= 10);
  assert.equal(left.at(-1).chord.name, 'D');
  assert.equal(strum(swing(2), 3000, { x: 0.7, other: { x: 0.2, up: 3 } }).length, 0); // not lefty: this hand holds the neck
});

test('stretched fingers pick the chord, and one odd picture does not change it', () => {
  for (let up = 0; up <= 4; up++) assert.equal(fingersUp(hand(0.8, 0.5, { up }).points), up);
  const player = createPlayer(), at = (up, t) => player.frame([hand(0.3, 0.6), hand(0.8, 0.5, { up })], t).chord.name;
  for (let t = 0; t <= 200; t += 33) at(1, t);
  assert.equal(at(1, 231), 'G');
  assert.equal(at(3, 264), 'G'); // a single wrong picture
  assert.equal(at(1, 297), 'G');
  at(4, 330); at(4, 363);
  assert.equal(at(4, 396), 'Em');
});

test('chords hold the right notes and a rake runs the right way', () => {
  assert.deepEqual(notesOf(CHORDS[1]), [43, 47, 50, 55, 59, 67]);
  assert.deepEqual(notesOf(CHORDS[2], 2), [null, 50, 54, 57, 62, 66]);
  const down = rake(notesOf(CHORDS[3]), { dir: 'down', speed: 10 }), up = rake(notesOf(CHORDS[3]), { dir: 'up', speed: 10 });
  assert.deepEqual(down.map((s) => s.string), [2, 3, 4, 5]);
  assert.deepEqual(up.map((s) => s.string), [5, 4, 3, 2]);
  assert.equal(down[0].after, 0);
  assert.deepEqual(rake(notesOf(CHORDS[0]), { dir: 'down', speed: 10 }), []);
});

// ---------- solo ----------
const BODY = 0.05;
/** A picking hand at 3 Hz that stops after `stop` ms, and a fretting hand that follows where(ms) => { apart, y, up }, with `apart` in hands. */
function solo(where, ms, { stop = Infinity, shake = 0, ...settings } = {}) {
  const player = createPlayer(settings), out = [], rand = noise();
  for (let i = 0, t = 0; t <= ms; t = ++i * FRAME) {
    const { apart, y = 0, up = 1 } = where(t);
    const pick = hand(BODY, 0.6 + SIZE * swing(3, 0.25)(Math.min(t, stop)), { pinched: true });
    const fret = hand(BODY + (apart + shake * rand()) * SIZE / ASPECT, 0.5 - SIZE * (y + shake * rand()), { up });
    out.push({ t, ...player.frame([pick, fret], t) });
  }
  return out;
}
const notes = (frames, kind) => frames.filter((f) => f.played?.kind === kind).map((f) => f.played.note);

test('a pinched hand picks single notes, an open one strums chords', () => {
  const picked = strum(swing(3, 0.25), 3000, { x: BODY, pinched: true, other: { x: BODY + 4 * SIZE / ASPECT, up: 1 }, from: 500 });
  assert.ok(picked.length >= 13 && picked.every((p) => p.kind === 'pick'), `${picked.length} picks`);
  assert.ok(strum(swing(3), 3000, { x: BODY, other: { x: BODY + 4 * SIZE / ASPECT, up: 1 } }).every((p) => p.kind === 'strum'));
});

test('sliding down the neck plays every note of every scale in order, over two octaves', () => {
  for (const [scale, steps] of Object.entries(SCALES)) {
    const got = solo((t) => ({ apart: 6.6 - 4.2 * Math.max(0, t - 1000) / 9000 }), 10_000, { scale }).map((f) => f.note).filter(Boolean);
    const run = got.filter((n, i) => n !== got[i - 1]);
    assert.deepEqual(run, [...steps, ...steps.map((s) => s + 12)].map((s) => 45 + s), scale);
  }
});

test('each finger adds the next note, without picking again', () => {
  const frames = solo((t) => ({ apart: 6.3, up: t < 1500 ? 1 : t < 2000 ? 2 : t < 2500 ? 3 : 1 }), 3000, { stop: 1200 });
  assert.equal(notes(frames, 'pick').at(-1), 45);
  assert.deepEqual(notes(frames, 'slur'), [48, 50, 45]); // two hammer-ons, one pull-off
});

test('a push bends the note up a whole step and the note itself stays', () => {
  for (const way of [1, -1]) { // up and down both bend
    const frames = solo((t) => ({ apart: 5, y: way * (t < 1500 ? 0 : t < 2000 ? 0.6 * (t - 1500) / 500 : t < 2500 ? 0.6 : 0) }), 3000, { stop: 1200 });
    const at = (ms) => frames.find((f) => f.t >= ms);
    assert.equal(at(1400).bend, 0);
    assert.ok(at(1750).bend > 0.5 && at(1750).bend < 1.7, `${at(1750).bend}`);
    assert.ok(Math.abs(at(2300).bend - 2) < 0.01);
    assert.equal(at(2700).bend, 0);
    assert.deepEqual(notes(frames, 'slur'), []);
  }
});

test('a shaking hand on the neck holds its note in tune', () => {
  for (const scale of Object.keys(SCALES)) {
    const frames = solo(() => ({ apart: 4.6 }), 6000, { scale, shake: 0.03 });
    assert.equal(new Set(frames.filter((f) => f.t > 1000 && f.note).map((f) => f.note)).size, 1, scale);
    assert.ok(Math.max(...frames.map((f) => f.bend)) < 0.05, scale);
  }
});

test('a fist mutes the string', () => {
  const frames = solo((t) => ({ apart: 5, up: t < 1500 ? 1 : 0 }), 3000);
  assert.ok(frames.filter((f) => f.t > 1700).every((f) => f.note === null && !f.played));
});
