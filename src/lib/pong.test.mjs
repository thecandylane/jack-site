import assert from 'node:assert/strict';
import test from 'node:test';
import { H, PAD, W, WIN, computer, newMatch, step } from './pong.js';

let seed = 11;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const play = (left, right, dt = 1 / 60) => {
  const m = newMatch(random);
  for (let t = 0; m.won === null && t < 60 * 60 * 20; t++) {
    step(m, dt, { left: left(m), right: right(m) }, random);
    assert.ok(m.ball.y >= 0 && m.ball.y <= H && m.ball.x > -40 && m.ball.x < W + 40, 'the ball stays on the field');
    assert.ok(m.left >= PAD / 2 && m.left <= H - PAD / 2);
  }
  return m;
};
const perfect = (m) => ({ to: m.ball.y + (random() - 0.5) * 70 }), asleep = () => 0;

test('a player who never misses beats the computer, so it can be beaten', () => {
  for (let i = 0; i < 5; i++) { const m = play(perfect, computer); assert.equal(m.won, 0); assert.equal(m.score[0], WIN); }
});
test('the computer beats someone who does nothing', () => assert.equal(play(asleep, computer).won, 1));
test('no ball slips through a paddle, at slow frames too', () => {
  for (const dt of [1 / 144, 1 / 60, 1 / 30]) {
    const m = newMatch(random);
    for (let t = 0; t < 60 / dt; t++) step(m, dt, { left: { to: m.ball.y }, right: { to: m.ball.y } }, random);
    assert.deepEqual(m.score, [0, 0]);
  }
});
