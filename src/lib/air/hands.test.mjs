import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHORDS, ROOT, SCALE, STEPS, createPlayer, handOf, noteAt, notesOf, rake } from './hands.js';

const SIZE = 0.2, ASPECT = 16 / 9; // a hand's length in the picture, and the picture's shape
// A hand with its wrist at x, y and its thumb `thumb` hands below that. It points along the neck: 1 is to the right of the picture, -1 to the left.
function hand(x, y, { along = 0.8, thumb = 0 } = {}) {
  const p = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  p[3] = p[4] = { x, y: y + thumb * SIZE, z: 0 };
  p[9] = { x: x + along * SIZE / ASPECT, y: y - SIZE * Math.sqrt(1 - along * along), z: 0 };
  return { points: p };
}
const FRAME = 1000 / 30;
const noise = () => { let seed = 7; return () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2; };
const swing = (hz, size = 0.5) => (t) => -size * Math.cos(2 * Math.PI * hz * t / 1000); // starts above the strings

/** Feeds a strumming hand whose height follows path(ms), in hands; returns what was played. */
function strum(path, ms, { x = 0.3, other, shake = 0, drop = () => false, from = 0, ...settings } = {}) {
  const player = createPlayer(settings), out = [], rand = noise();
  for (let i = 0, t = 0; t <= ms; t = ++i * FRAME) {
    const hands = drop(t) ? [] : [hand(x, 0.6 + SIZE * (path(t) + shake * rand()))];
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
  assert.deepEqual(strum(() => 0, 10_000, { shake: 0.01 }), []);
  assert.deepEqual(strum(() => 0, 10_000, { shake: 0.01, other: { x: 0.8 } }), []);
});

test('a slow way back is silent, so down strums can be played alone', () => {
  const path = (t) => { const p = t % 1000; return p < 100 ? -0.6 + 1.2 * p / 100 : 0.6 - 1.2 * (p - 100) / 900; }; // 100 ms down, 900 ms up
  const got = strum(path, 6000);
  assert.ok(got.length >= 5 && got.length <= 6, `${got.length} strums`);
  assert.ok(got.every((s) => s.dir === 'down'));
});

test('a down stroke is heard before the hand reaches the strings, an up stroke within 45 ms of them', () => {
  for (const hz of [1.5, 2, 3, 4]) {
    const half = 500 / hz, got = strum(swing(hz), 6000, { from: 2 * half });
    for (const s of got) {
      const off = (s.at % half) - half / 2;
      assert.ok(s.dir === 'down' ? off < 0 : Math.abs(off) <= 45, `${hz} Hz, ${s.dir}: ${off.toFixed()} ms`);
    }
  }
});

test('two lost pictures do not lose the beat, a long gap does not make a strum', () => {
  const whole = strum(swing(2), 4000).length, blink = strum(swing(2), 4000, { drop: (t) => Math.round(t / FRAME) % 15 < 2 }).length;
  assert.ok(Math.abs(whole - blink) <= 2, `${whole} and ${blink}`);
  assert.deepEqual(strum((t) => (t < 1000 ? -1 : 1), 3000, { drop: (t) => t > 900 && t < 1500 }), []);
});

test('a hand that blurs away in the middle of every stroke is heard on time', () => {
  const half = 250, lost = (t) => t > 600 && t % half > 95 && t % half < 185; // away while it crosses
  const got = strum(swing(2), 4000, { drop: lost, from: 750 }), off = got.map((s) => (s.at % half) - half / 2);
  assert.ok(got.length >= 12 && got.length <= 14, `${got.length} strums`);
  assert.ok(Math.max(...off) <= 60, `${Math.min(...off).toFixed()} to ${Math.max(...off).toFixed()} ms`);
});

test('one wrong picture does not make a strum', () => {
  assert.deepEqual(strum((t) => (Math.round(t / FRAME) % 20 === 7 ? 1 : 0), 5000), []);
});

test('the way both hands point tells the strumming hand, left or right, and nobody has to say so', () => {
  const player = createPlayer(), sides = [];
  for (let i = 0, t = 0; t <= 9000; t = ++i * FRAME) { // left-handed first, then someone right-handed takes over
    const y = 0.6 + SIZE * swing(2)(t), left = t < 4000, along = left ? -0.8 : 0.8;
    sides.push(player.frame([hand(0.2, left ? 0.5 : y, { along }), hand(0.7, left ? y : 0.5, { along })], t).lefty);
  }
  assert.deepEqual(sides.filter((s, i) => s !== sides[i - 1]), [false, true, false]);
  assert.ok(sides.indexOf(true) * FRAME < 800, 'a left-handed player is known within a second');
});

test('a neck hand that jumps about in a solo does not become the strumming hand', () => {
  const player = createPlayer(), out = [];
  for (let i = 0, t = 0; t <= 6000; t = ++i * FRAME) out.push(player.frame([hand(0.1, 0.6, { thumb: 0.06 * Math.sin(2 * Math.PI * 3 * t / 1000) }), hand(0.6, 0.6 + SIZE * 0.4 * Math.sin(2 * Math.PI * 1.5 * t / 1000))], t));
  assert.ok(out.every((f) => !f.lefty));
  assert.ok(out.filter((f) => f.played?.kind === 'pick').length >= 15, 'and the thumb alone picks the notes'); // three a second, seen by the thumb while the hand rests
});

test('fast strokes are chords and slow ones single notes', () => {
  const kinds = (half) => new Set(strum(swing(2, half), 4000, { other: { x: 0.8 }, from: 1100 }).map((p) => p.strings ?? p.kind));
  assert.deepEqual([...kinds(0.5)], [6]);
  assert.deepEqual([...kinds(0.25)], [3]); // a light strum rings a part of the chord
  assert.deepEqual([...kinds(0.12)], ['pick']);
});

test('a chord comes back at once after a solo', () => {
  const got = strum((t) => (t < 3000 ? swing(2, 0.12)(t) : swing(2)(t)), 5000, { other: { x: 0.8 }, from: 3000 }); // its first stroke starts like a note
  assert.equal(got.slice(0, 2).filter((p) => p.kind === 'strum').length > 0, true, got.map((p) => p.kind).join(' '));
  assert.ok(got.slice(2).every((p) => p.kind === 'strum'), got.map((p) => p.kind).join(' '));
});

/** A strumming hand at x 0.1 whose neck hand goes from one place to the next every `every` ms; places are parts of its longest reach. */
function band(half, hz, places, every, ms) {
  const player = createPlayer(), out = [];
  for (let i = 0, t = 0; t <= ms; t = ++i * FRAME) {
    const at = t < 700 ? 1 : places[Math.floor((t - 700) / every) % places.length];
    const f = player.frame([hand(0.1, 0.6 + SIZE * swing(hz, half)(t)), hand(0.1 + 0.6 * at, 0.6)], t);
    if (f.played && t > 1000) out.push(f.played);
  }
  return out;
}

test('chord changes stay chords, and a hand that travels with small picks plays a solo', () => {
  const song = band(0.4, 2, [0.92, 0.82, 0.63, 0.53], 1000, 12_000).filter((p) => p.kind !== 'slur');
  assert.ok(song.length >= 40 && song.every((p) => p.kind === 'strum'), song.map((p) => p.kind).join(' '));
  const lead = band(0.12, 3, [0.92, 0.88, 0.83, 0.79, 0.74, 0.7, 0.65, 0.61], 333, 12_000);
  assert.ok(lead.every((p) => p.kind !== 'strum'), lead.map((p) => p.kind).join(' '));
});

test('small picks over a chord that is still held play its strings one by one', () => {
  const player = createPlayer(), got = [];
  for (let i = 0, t = 0; t <= 7000; t = ++i * FRAME) {
    const y = t < 2000 ? swing(2)(t) : -0.12 * Math.cos(2 * Math.PI * 2 * t / 1000);
    const { played } = player.frame([hand(0.1, 0.6 + SIZE * y), hand(0.7, 0.6)], t);
    if (played && t > 4000) got.push(played.note);
  }
  const em = notesOf(CHORDS[0]);
  assert.ok(got.length >= 5 && got.every((n) => em.includes(n)), got.join(' '));
  assert.ok(new Set(got).size >= 5, got.join(' '));
});

test('a hand that points at the camera is as long as one that does not', () => {
  const p = hand(0.5, 0.6, { along: 0 }).points, world = p.map(({ x, y }) => ({ x: (x - 0.5) * 0.095 / SIZE, y: (y - 0.6) * 0.095 / SIZE, z: 0 }));
  assert.ok(Math.abs(handOf({ points: p, world }, ASPECT) - SIZE) < 1e-9);
  // turned away by 60 degrees: half as long in the picture, and just as long in metres
  const short = p.map((q) => ({ x: q.x, y: 0.6 + (q.y - 0.6) / 2, z: 0 })), deep = world.map((q) => ({ x: q.x, y: q.y / 2, z: q.y * Math.sqrt(3) / 2 }));
  assert.ok(Math.abs(handOf({ points: short, world: deep }, ASPECT) - SIZE) < 1e-9);
});

test('close to the body the place on the neck picks the chord, however long the arms are', () => {
  for (const reach of [0.3, 0.45, 0.6]) {
    const player = createPlayer(), names = [];
    for (let i = 0, t = 0; t <= 6000; t = ++i * FRAME) names.push(CHORDS[player.frame([hand(0.1, 0.6), hand(0.1 + reach * (1 - 0.6 * Math.max(0, t - 1000) / 5000), 0.6)], t).chord].name);
    assert.deepEqual(names.filter((n, i) => n !== names[i - 1]), ['Em', 'C', 'D']);
  }
});

test('a strum sounds with one hand in view, and both hands gone ends the song', () => {
  assert.equal(strum(swing(2), 3000).at(-1).chord.name, 'Em');
  const player = createPlayer(), at = (x, t) => player.frame(x ? [hand(0.1, 0.6), hand(x, 0.6)] : [], t);
  for (let t = 0; t < 1000; t += FRAME) at(0.8, t);
  for (let t = 1000; t < 2000; t += FRAME) at(0.5, t);
  assert.equal(CHORDS[at(0.5, 2000).chord].name, 'D');
  assert.equal(at(null, 2500).away, false);
  assert.equal(at(null, 3100).away, true);
  assert.equal(at(0.5, 3200).zone, 0); // the next player has shorter arms
});

test('chords hold the right notes and a rake runs the right way', () => {
  assert.deepEqual(notesOf(CHORDS[1]), [43, 47, 50, 55, 59, 67]);
  assert.deepEqual(notesOf(CHORDS[3]), [null, 48, 52, 55, 60, 64]);
  const down = rake(notesOf(CHORDS[0]), { dir: 'down', speed: 10 }), up = rake(notesOf(CHORDS[0]), { dir: 'up', speed: 10 });
  assert.deepEqual(down.map((s) => s.string), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(up.map((s) => s.string), [5, 4, 3, 2]); // the way back hardly reaches the low strings
  assert.equal(down[0].after, 0);
  assert.deepEqual(rake(notesOf(CHORDS[4]), { dir: 'down', speed: 5, strings: 3 }).map((s) => s.string), [2, 3, 4]); // a light strum of D
});

test('every note of the scale fits every chord: none lies a semitone above one of its notes', () => {
  const scale = SCALE.map((s) => (ROOT + s) % 12), clash = CHORDS.flatMap((c) => notesOf(c).filter((n) => n !== null).filter((n) => scale.includes((n + 1) % 12) && !notesOf(c).some((m) => m !== null && m % 12 === (n + 1) % 12)).map((n) => `${c.name} ${n % 12}`));
  assert.deepEqual([...new Set(clash)], ['D 6']); // G over the F# in D: the scale's own third, which passes
  assert.equal(noteAt(STEPS - 1) - noteAt(0), 29);
});

// ---------- solo ----------
const BODY = 0.05;
/** A picking hand at 3 Hz that stops after `stop` ms, and a fretting hand that follows where(ms) => { apart, y }: hands along the neck and across it. `tilt` lifts the neck, in degrees. */
function solo(where, ms, { stop = Infinity, shake = 0, tilt = 0 } = {}) {
  const c = Math.cos(tilt * Math.PI / 180), s = Math.sin(tilt * Math.PI / 180);
  const player = createPlayer(), out = [], rand = noise();
  for (let i = 0, t = 0; t <= ms; t = ++i * FRAME) {
    const { apart, y = 0 } = where(t);
    const pick = hand(BODY, 0.6 + SIZE * swing(3, 0.13)(Math.min(t, stop)));
    const a = apart + shake * rand(), b = y + shake * rand();
    const fret = hand(BODY + (a * c - b * s) * SIZE / ASPECT, 0.6 - SIZE * (a * s + b * c));
    out.push({ t, ...player.frame([pick, fret], t) });
  }
  return out;
}
const notes = (frames, kind) => frames.filter((f) => f.played?.kind === kind).map((f) => f.played.note);

test('slow picks are single notes, one for each stroke down', () => {
  const picked = strum(swing(3, 0.13), 3000, { x: BODY, other: { x: BODY + 4 * SIZE / ASPECT }, from: 500 });
  assert.ok(picked.length >= 7 && picked.length <= 8 && picked.every((p) => p.kind === 'pick' && p.note === ROOT), `${picked.length} picks`);
});

const TWO = [...SCALE, ...SCALE.map((s) => s + 12)].map((s) => ROOT + s); // both octaves
test('sliding down the neck plays every note of the scale in order, over two octaves', () => {
  const got = solo((t) => ({ apart: 6.6 - 4.2 * Math.max(0, t - 1000) / 9000 }), 10_000).map((f) => f.note).filter(Boolean);
  assert.deepEqual(got.filter((n, i) => n !== got[i - 1]), TWO);
});

test('a neck hand that moves on slides the ringing note, and one odd picture does not', () => {
  assert.deepEqual(notes(solo((t) => ({ apart: Math.round(t / FRAME) === 50 ? 5.2 : 6.3 }), 3000, { stop: 1200 }), 'slur'), []);
  const frames = solo((t) => ({ apart: t < 1500 ? 6.3 : t < 2200 ? 5.2 : 6.3 }), 3000, { stop: 1200 });
  assert.equal(notes(frames, 'slur').length, 2);
  assert.equal(notes(frames, 'slur')[1], notes(frames, 'pick').at(-1)); // there and back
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
  const frames = solo(() => ({ apart: 4.6 }), 6000, { shake: 0.03 });
  assert.equal(new Set(frames.filter((f) => f.t > 1000 && f.note).map((f) => f.note)).size, 1);
  assert.ok(Math.max(...frames.map((f) => f.bend)) < 0.05);
});

test('on a neck that is held at an angle, a slide is a slide and a push across it is a bend', () => {
  for (const tilt of [-20, 20, 45]) {
    const slide = solo((t) => ({ apart: 6.6 - 4.2 * Math.max(0, t - 1000) / 9000 }), 10_000, { tilt }).filter((f) => f.t > 1000);
    assert.deepEqual(slide.map((f) => f.note).filter((n, i, all) => n && n !== all[i - 1]), TWO, `${tilt} degrees`);
    assert.ok(Math.max(...slide.map((f) => f.bend)) < 0.3, `${tilt} degrees: ${Math.max(...slide.map((f) => f.bend))}`);
    const push = solo((t) => ({ apart: 5, y: t < 1500 ? 0 : 0.6 }), 2500, { stop: 1200, tilt });
    assert.ok(push.at(-1).bend > 1.8, `${tilt} degrees: ${push.at(-1).bend}`);
  }
});

test('a hand that shakes on the neck gives vibrato at its own speed', () => {
  for (const hz of [4, 5, 6]) {
    const bends = solo((t) => ({ apart: 5, y: t < 1500 ? 0 : 0.2 * Math.sin(2 * Math.PI * hz * (t - 1500) / 1000) }), 4500, { stop: 1200 }).filter((f) => f.t >= 1500).map((f) => f.bend);
    const waves = bends.filter((b, i) => b > 0 && !(bends[i - 1] > 0)).length;
    assert.ok(Math.abs(waves - 3 * hz) <= 1, `${hz} Hz: ${waves} waves in 3 seconds`);
    assert.ok(Math.max(...bends) > 0.3 && Math.max(...bends) < 0.8, `${Math.max(...bends)}`);
  }
});

test('the marks on the picture lie where the hand must be to play them', () => {
  const { neck, note } = solo((t) => ({ apart: t < 500 ? 6.4 : 4.7 }), 3000, { tilt: 30 }).at(-1), at = [4.7 * Math.cos(Math.PI / 6), 4.7 * Math.sin(Math.PI / 6)];
  const near = neck.notes.map((m) => Math.hypot((m.x - BODY) * ASPECT / SIZE - at[0], (0.6 - m.y) / SIZE - at[1])), i = near.indexOf(Math.min(...near));
  assert.equal(neck.notes.length, 10);
  assert.equal(note, TWO[i]);
});
