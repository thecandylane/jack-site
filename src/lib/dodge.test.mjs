import test from 'node:test';
import assert from 'node:assert/strict';
import { dodge, thrown } from './dodge.js';

const PAGE = { w: 1440, h: 1500 }, SIZE = 420;
const HOMES = [270, 720, 1170].flatMap((x) => [420, 800, 1300].map((y) => ({ x, y })));

test('a card steps away from the pointer, and only from a near one', () => {
  assert.deepEqual(dodge([0, 0], { x: 500, y: 500 }, SIZE, { x: 400, y: 500 }, PAGE.w), [24, 0]);
  assert.equal(dodge([0, 0], { x: 500, y: 500 }, SIZE, { x: 100, y: 500 }, PAGE.w), null);
});

test('a card pushed against each edge comes back far inside the page', () => {
  for (const home of HOMES) for (const [px, py] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
    let at = [0, 0], throws = 0;
    for (let i = 0; i < 400; i++) {
      const seen = { x: home.x + at[0], y: home.y + at[1] };
      at = dodge(at, seen, SIZE, { x: seen.x - px * 50, y: seen.y - py * 50 }, PAGE.w);
      const back = thrown(at, home, PAGE);
      if (back) { at = back; throws++; }
      const x = home.x + at[0], y = home.y + at[1];
      assert.ok(x >= 0 && x <= PAGE.w && y >= 0 && y <= PAGE.h, `lost at ${x}, ${y}`);
      if (back) assert.equal(thrown(at, home, PAGE), null);
    }
    if (home.x < PAGE.w / 3 && px < 0 && !py) assert.ok(throws > 0, 'the left column does reach the edge');
  }
});
