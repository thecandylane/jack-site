import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STARTERS } from '../music/starters.js';
import { chainOf, readPatch } from '../music/patch.js';
import { CHORDS } from './hands.js';
import { BOARDS, DEFAULT, advice, capoOf, chordName, guitarBoard, rootOf } from './guitar.js';

test('every board gets a guitar that the hands can play, and stays a valid patch', () => {
  for (const make of [DEFAULT, ...STARTERS.map((s) => s.make)]) {
    const p = guitarBoard(make()), guitars = p.modules.filter((m) => m.type === 'guitar');
    assert.ok(guitars.length && guitars.every((m) => m.choices.riff === 'off'), p.name);
    assert.ok(p.cables.some((c) => c[0] === guitars[0].id) && !p.cables.some((c) => c[2] === guitars[0].id && c[3] === 'gate'), p.name);
    assert.deepEqual(readPatch(JSON.parse(JSON.stringify(p))), p);
  }
  assert.equal(chainOf(guitarBoard(STARTERS.find((s) => s.name === 'Loud guitar').make())).ids.length, 5); // its pedals stay
  assert.ok(!guitarBoard(STARTERS.find((s) => s.name === 'Keys to play').make()).modules.some((m) => m.type === 'keys'));
});

test('every board to choose from has pedals with the guitar in front of them', () => {
  assert.ok(BOARDS.some((b) => b.name === 'Clean guitar') && BOARDS.some((b) => b.name === 'Loud guitar'));
  for (const b of BOARDS) {
    const p = guitarBoard(b.make()), { ids, heads } = chainOf(p);
    assert.ok(ids.length && heads.length === 1 && /^guitar/.test(heads[0][0]), b.name);
  }
});

test('the chords follow the key', () => {
  assert.deepEqual(['E', 'A', 'D#'].map(rootOf), [40, 45, 51]);
  const names = (key, scale) => CHORDS.map((c) => chordName(c, capoOf(key, scale))).join(' ');
  assert.equal(names('G', 'Major'), 'G C D Em');
  assert.equal(names('A', 'Minor pentatonic'), 'C F G Am');
  assert.equal(names('D', 'Major pentatonic'), 'D G A Bm');
});

test('the advice names the one thing that helps', () => {
  const hand = (size) => ({ points: Array.from({ length: 21 }, (_, i) => ({ x: 0.5, y: i === 9 ? 0.5 - size : 0.5 })) });
  const say = (hands, more) => advice({ hands, aspect: 4 / 3, light: 0.5, every: 33, ...more });
  assert.equal(say([hand(0.12), hand(0.12)]), '');
  assert.match(say([]), /No hands/);
  assert.match(say([hand(0.12)]), /one hand/);
  const off = (x) => ({ points: hand(0.12).points.map((p) => ({ ...p, x })) });
  assert.match(say([off(0.04), hand(0.12)]), /right hand .* to your left/);
  assert.match(say([off(0.97), hand(0.12)]), /left hand .* to your right/);
  assert.match(say([off(0.04), off(0.97)]), /Step back/);
  assert.match(say([hand(0.12), hand(0.12)], { lost: 0.1 }), /blurs/);
  assert.match(say([hand(0.3), hand(0.3)]), /too close/);
  assert.match(say([hand(0.02), hand(0.02)]), /too far/);
  assert.match(say([hand(0.12), hand(0.12)], { every: 100 }), /10 times a second/);
  assert.match(say([], { light: 0.05 }), /too dark/);
});
