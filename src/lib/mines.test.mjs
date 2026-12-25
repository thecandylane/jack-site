import assert from 'node:assert/strict';
import test from 'node:test';
import { LEVELS, dig, draw, flag, newGame, readMove } from './mines.js';

let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('the first dig is safe and opens some ground, on every level', () => {
  for (const level of Object.keys(LEVELS)) for (let n = 0; n < 60; n++) {
    const g = newGame(level), at = Math.floor(random() * g.size ** 2);
    dig(g, at, random);
    assert.equal(g.mines.size, LEVELS[level].bombs);
    assert.notEqual(g.over, 'lost');
    assert.ok(g.dug.size >= 4);
  }
});
test('digging all that is free wins, and a mine ends it', () => {
  const g = newGame('beginner');
  dig(g, 0, random);
  for (let i = 0; i < 64; i++) if (!g.mines.has(i)) dig(g, i);
  assert.equal(g.over, 'won');
  const h = newGame('beginner');
  dig(h, 0, random);
  const mine = [...h.mines][0];
  flag(h, mine); dig(h, mine);
  assert.equal(h.over, null, 'a flag protects the cell');
  flag(h, mine); dig(h, mine);
  assert.equal(h.over, 'lost');
  assert.equal(draw(h).split('X').length, 2);
  assert.equal(draw(h).split('*').length, 10);
});
test('moves are read row first, and nonsense is refused', () => {
  assert.deepEqual(readMove('3,4', 8), { act: 'dig', at: 28 });
  assert.deepEqual(readMove('dig 3 4', 8), { act: 'dig', at: 28 });
  assert.deepEqual(readMove('F 7, 7', 8), { act: 'flag', at: 63 });
  for (const bad of ['', '3', '8 0', '0 8', '-1 2', 'help', '1 2 3']) assert.equal(readMove(bad, 8), null, bad);
});
test('the drawing keeps its columns', () => {
  for (const level of Object.keys(LEVELS)) { const g = newGame(level), rows = draw(dig(g, 0, random)).split('\n'); assert.equal(rows.length, g.size + 3); assert.equal(new Set(rows.slice(2, -1).map((r) => r.length)).size, 1); }
});
