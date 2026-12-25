import assert from 'node:assert/strict';
import test from 'node:test';
import { CRAFT, JET, step, street } from './city-craft.mjs';

// one house of 5 x 5 at 20..25, 6 high, on flat ground
const world = { w: 100, d: 100, floor: (x, z) => (x >= 20 && x < 25 && z >= 20 && z < 25 ? 6 : 0.3) };
const start = (kind, more) => ({ kind, x: 22.5, y: 0.3, z: 40, yaw: 0, v: 0, side: 0, vy: 0, turn: 0, roll: 0, nose: 0, ...more });
const run = (s, held, seconds, seen) => { for (let t = 0; t < seconds; t += 1 / 60) { step(s, (c) => +held.includes(c), 1 / 60, world); seen?.(s); } return s; };
const inside = (s) => s.x > 20 && s.x < 25 && s.z > 20 && s.z < 25 && s.y < 5.8;

test('nobody gets into a house', () => {
  for (const kind of Object.keys(CRAFT)) for (const yaw of [0, 0.3, -0.5]) run(start(kind, { yaw, v: kind === 'jet' ? 44 : 0, y: kind === 'jet' ? 5 : 0.3 }), ['f', 'run'], 8, (s) => assert.ok(!inside(s), `${kind} at ${s.x} ${s.y} ${s.z}`));
});
test('a helicopter climbs over the house and lands on its roof', () => {
  const s = run(start('helicopter', { z: 28 }), ['u'], 2); assert.ok(s.y > 10);
  run(s, ['f'], 0.9); run(s, [], 6); s.x = 22.5; s.z = 22.5; run(s, ['d'], 6); assert.equal(s.y, 6);
});
test('a helicopter crashes when it flies into the house or drops on it, and not when it touches it or lands', () => {
  const hits = (s, held, n) => { let most = 0; run(s, held, n, (q) => { most = Math.max(most, q.hit); assert.ok(!inside(q)); }); return most; };
  assert.ok(hits(start('helicopter', { y: 3 }), ['f'], 3) > 9); assert.equal(hits(start('helicopter', { y: 3, z: 27 }), ['f'], 0.6), 0);
  assert.ok(hits(start('helicopter', { y: 40, z: 22.5 }), ['d', 'run'], 4) > 14); assert.equal(hits(start('helicopter', { y: 40, z: 22.5 }), ['d'], 6), 0);
});
test('the jet flies over what stands ahead, stays under the ceiling and turns back at the edge', () => {
  run(start('jet', { v: 44, y: 3 }), [], 3, (s) => assert.ok(!inside(s))); run(start('jet', { v: 44, y: 200 }), ['u'], 20, (s) => assert.ok(s.y <= 250));
  for (const v of JET) run(start('jet', { v, y: 3, z: 95 }), [], 8, (s) => assert.ok(!inside(s), `at ${v}`));
  let far = 0; run(start('jet', { v: 44, y: 60 }), ['more'], 120, (s) => { far = Math.max(far, -s.x, -s.z, s.x - 100, s.z - 100); }); assert.ok(far < 400, `${far}`);
});
test('the jet: W climbs, S dives, Z and X set a speed that stays', () => {
  const s = start('jet', { v: 44, y: 60, z: 90 }), was = (held, n) => { const { y, v } = s; run(s, held, n); return { up: s.y - y, faster: s.v - v }; };
  assert.ok(was(['f'], 1).up > 5); was([], 1); assert.ok(was(['b'], 1).up < -5);
  Object.assign(s, { x: 50, z: 50 }); was(['more'], 4); assert.equal(s.pace, JET[1]); was(['less'], 5); assert.equal(s.pace, JET[0]); Object.assign(s, { x: 50, z: 50 }); was([], 3); assert.ok(s.v < 13, `${s.v}`);
});
test('a walker walks, strafes, jumps and comes down again', () => {
  const s = run(start('foot'), ['f'], 2); assert.ok(s.z < 36.5 && s.z > 35); run(s, ['r'], 1); assert.ok(s.x > 24 && s.yaw === 0);
  let top = 0; run(s, ['u'], 0.1); run(s, [], 2, (q) => { top = Math.max(top, q.y); }); assert.ok(top > 0.8 && s.y === 0.3); assert.equal(step(s, () => 0, 1 / 60, world), false);
});
test('one whom a car drives into is not lifted on its roof, and can walk away', () => {
  let car = 0.3; const street = { w: 100, d: 100, floor: (x, z) => (Math.abs(x - 50) < 0.6 && Math.abs(z - 50) < 0.6 ? car : x > 51 ? 6 : 0.3) }, go = (s, held, n) => { for (let i = 0; i < n; i++) step(s, (c) => +held.includes(c), 1 / 60, street); return s; };
  const s = go(start('foot', { x: 50, z: 50 }), [], 10); car = 0.66; go(s, [], 30); assert.equal(s.y, 0.3);
  assert.ok(go(s, ['r'], 120).x < 51, 'not into a house'); assert.ok(go(s, ['b'], 60).z > 51 && s.y === 0.3);
});
test('a car does not turn on the spot, and turns the other way when it backs up', () => {
  assert.equal(run(start('car'), ['r'], 1).yaw, 0); assert.ok(run(start('car'), ['f', 'r'], 1).yaw > 0.5); assert.ok(run(start('car'), ['b', 'r'], 1).yaw < -0.3);
});
test('a car drifts while Space is held in a turn, and grips again after it', () => {
  const s = run(start('car', { x: 70, z: 90 }), ['f'], 4), fast = s.v, slip = () => Math.atan2(-s.side, s.v), speed = () => Math.hypot(s.v, s.side);
  run(s, ['f', 'u'], 0.5); assert.equal(Math.abs(s.side), 0); // straight on it only rolls
  run(s, ['f', 'r', 'u'], 1.2, () => assert.ok(speed() < fast + 0.5)); assert.ok(slip() > 0.5 && slip() < 1.3, `${slip()}`);
  run(s, ['f', 'l', 'u'], 1.2); assert.ok(slip() < -0.5, 'and swings over to the other side');
  run(s, ['f'], 1.5); assert.ok(Math.abs(s.side) < 0.2 && s.v > fast * 0.7);
});
test('one lands on a street and looks along it', () => {
  const plan = { pitch: 9, blocks: [[2, 2], [3, 2]] };
  assert.deepEqual(street(plan, 22, 19.5, 0.2, 0), { x: 18, z: 19.5, yaw: 0 });
  const s = street(plan, 90, 90, 1.4, 0.4); assert.ok(Math.abs(s.z - 27.4) < 1e-9 && s.x <= 36.01 && Math.abs(s.yaw - Math.PI / 2) < 1e-9);
});
