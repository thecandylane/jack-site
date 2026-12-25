import assert from 'node:assert/strict';
import test from 'node:test';
import { TALK, life, touch } from './city-life.mjs';
import { planCity } from './city-plan.mjs';

const now = Date.parse('2026-12-24T00:00:00Z'), topics = [['agents', 'ai'], ['recon', 'cybersecurity'], ['soil', 'earth'], ['paint', 'creative']];
const refs = Array.from({ length: 1600 }, (_, i) => ({ id: `gh:a/r${i}`, stars: (i * 7919) % 60000, maturity: 'stable', accepted_at: new Date(now - i * 3_600_000).toISOString(), stats: { star_delta_7d: i % 7 }, keys: { lanes: [topics[i % 4][0], ...(i % 6 ? [] : [topics[(i + 1) % 4][0]])] } }));
const plan = planCity({ generated_at: new Date(now).toISOString(), refs }, { nodes: topics.map(([key, discipline]) => ({ key, label: key, level: 'domain', discipline })) });
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647, start = (seed, people = 300) => life(plan, { people, random: seeded(seed) });
const middle = (v) => Math.abs(((v + 4.5) % 9) - 4.5); // how far from the middle of the nearest street
const on = (c, p, air = 0) => Math.abs((p.x - c.x) * c.dx + (p.z - c.z) * c.dz) < 0.46 + air && Math.abs((p.z - c.z) * c.dx - (p.x - c.x) * c.dz) < 0.21 + air;

test('for two minutes no two cars touch, nobody is run over, and no car stands for long', () => {
  const all = start(7), { cars, folk } = all, stood = cars.map(() => 0), streets = cars.map(() => new Set()), tastes = JSON.stringify(cars.map((c) => c.taste));
  assert.ok(cars.length > 60 && plan.bridges.length > 2);
  for (let t = 0, i = 0; t < 120; i++) {
    const dt = i % 200 < 100 ? 1 / 60 : 1 / 20, was = cars.map((c) => [c.x, c.z]); all.step(dt); t += dt; // on a fast computer and on a slow one
    for (const [k, c] of cars.entries()) {
      const far = Math.hypot(c.x - was[k][0], c.z - was[k][1]); assert.ok(far < 5 * dt + 0.02, `a jump of ${far} at ${t}`); assert.ok(Math.min(middle(c.x), middle(c.z)) < 0.5 || Math.max(middle(c.x), middle(c.z)) < 1, 'off the street');
      stood[k] = c.v > 0.05 || c.stay ? 0 : stood[k] + dt; assert.ok(stood[k] < 30, `a car stands for half a minute at ${c.x}, ${c.z}`); streets[k].add(`${c.n},${c.d}`);
      for (let o = 0; o < k; o++) assert.ok(Math.abs(c.x - cars[o].x) + Math.abs(c.z - cars[o].z) > 2 || !touch(c, cars[o]), `two cars meet at ${c.x}, ${c.z} after ${t}`);
    }
    if (i % 5 === 0) for (const p of folk) { assert.ok(Math.min(middle(p.x), middle(p.z)) < 1.06, 'in a house'); for (const c of cars) assert.ok(!on(c, p, 0.03), `run over at ${p.x}, ${p.z} after ${t}`); }
  }
  assert.ok(streets.every((s) => s.size > 5), 'every car sees many streets'); assert.notEqual(JSON.stringify(cars.map((c) => c.taste)), tastes);
});

test('a car stops for the visitor and goes on when the lane is free', () => {
  const all = start(3, 0), car = all.cars.find((c) => c.u < 0 && c.s < 3 && all.cars.every((o) => o === c || Math.hypot(o.x - c.x, o.z - c.z) > 5)), v = { x: car.x + car.dx * 2.4, y: 0.3, z: car.z + car.dz * 2.4, r: 0.14 };
  for (let t = 0; t < 8; t += 1 / 60) { all.step(1 / 60, v); assert.ok(!on(car, v, 0.1)); }
  assert.ok(car.v < 0.05 && Math.hypot(car.x - v.x, car.z - v.z) < 1.2); let far = 0; for (let t = 0; t < 8; t += 1 / 60) { const { x, z } = car; all.step(1 / 60); far += Math.hypot(car.x - x, car.z - z); }
  assert.ok(far > 3, `${far}`);
});

test('no car drives into the one the visitor left at a crossing or behind a bend', () => {
  const all = start(13, 0), { x: x0, z: z0 } = plan.town; let met = 0;
  for (const [x, z, dx, dz] of [[9.42, 7.8, 0, -1], [9.2, 7.3, 0.7, -0.714], [27.42, 7.8, 0, -1], [28.5, 9.42, 1, 0], [34.5, 8.58, 1, 0], [18, 18, 0, -1]]) {
    const v = { x: x0 + x, y: 0.3, z: z0 + z, r: 0.3, l: 0.47, w: 0.21, dx, dz }; for (let t = 0; t < 30 && all.cars.some((c) => Math.hypot(c.x - v.x, c.z - v.z) < 2.5); t += 1 / 30) all.step(1 / 30);
    for (let t = 0; t < 40; t += 1 / 30) { all.step(1 / 30, v); for (const c of all.cars) { assert.ok(!touch(c, v, 0.03, v.l, v.w), `a car in the visitor's at ${x}, ${z} after ${t}`); met += c.v < 0.05 && Math.hypot(c.x - v.x, c.z - v.z) < 1.6; } }
    for (let t = 0; t < 10; t += 1 / 30) all.step(1 / 30);
  }
  assert.ok(met > 100, 'some of them did have to wait');
});

test('people step out of the visitor\'s way, on foot and in a car', () => {
  const all = start(5, 1200), { x: x0, z: z0 } = plan.town, near = (v) => Math.min(...all.folk.map((p) => Math.hypot(p.x - v.x, p.z - v.z)));
  const stands = { x: x0 + 4.5, y: 0.3, z: z0 + 0.84, r: 0.14 }; for (let t = 0; t < 2; t += 1 / 60) all.step(1 / 60, stands); for (let t = 0; t < 40; t += 1 / 60) { all.step(1 / 60, stands); assert.ok(near(stands) > 0.17, `${near(stands)}`); }
  for (let t = 0; t < 5; t += 1 / 60) { const drives = { x: x0 - 1 + t * 9, y: 0.3, z: z0 + 9.42, r: 0.3 }; all.step(1 / 60, drives); assert.ok(near(drives) > 0.25, `${near(drives)} at ${t}`); }
});

test('the rabbit comes to the Forge when it is called, sits there, and hops on when it may', () => {
  const all = start(11), { rabbit } = all; all.step(1 / 60); all.call(); let t = 0; for (; t < 40 && !rabbit.sits; t += 1 / 60) all.step(1 / 60);
  assert.ok(rabbit.sits, 'it never came'); for (let k = 0; k < 300; k++) all.step(1 / 60);
  assert.ok(Math.hypot(rabbit.x - plan.town.x - 4.5, rabbit.z - plan.town.z - 8.1) < 0.2 && rabbit.lift === 0, `${rabbit.x - plan.town.x}, ${rabbit.z - plan.town.z}`);
  rabbit.sits = false; for (let k = 0; k < 600; k++) all.step(1 / 60); assert.ok(Math.hypot(rabbit.x - plan.town.x - 4.5, rabbit.z - plan.town.z - 8.1) > 1);
});

test('trains keep apart, boats stay on the water and birds over the roofs', () => {
  const all = start(2, 0), land = new Set(plan.blocks.map(([x, z]) => `${x},${z}`)), wagons = all.trains.flatMap((t) => t.cars.map((c) => [t, c])); assert.ok(all.trains.length > 1 && all.boats.length === 10);
  for (let t = 0; t < 120; t += 1 / 30) {
    all.step(1 / 30, null, () => 8);
    for (const o of all.boats) for (const [a, b] of [[0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) assert.ok(!land.has(`${Math.floor((o.x + a) / 9)},${Math.floor((o.z + b) / 9)}`), `a boat on land at ${o.x}, ${o.z}`);
    for (const [k, [a, p]] of wagons.entries()) for (const [b, q] of wagons.slice(0, k)) if (a.line === b.line) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 1.9, 'two wagons meet');
    if (t > 5) for (const b of all.birds) assert.ok(b.y > 8, `a bird at ${b.y}`);
  }
});

test('every number for the shader is one', () => { const all = start(9); for (let k = 0; k < 300; k++) all.step(1 / 30, { x: 230, y: 0.3, z: 100, r: 0.3 }, () => 3); assert.ok(all.poses.every(Number.isFinite) && all.poses.length % 512 === 0); });

test('people walk at an even pace or stand, and do not falter', () => {
  const all = start(4), folk = all.folk.slice(2), was = folk.map((p) => [p.x, p.z]); let walks = 0, falters = 0;
  for (let k = 0; k < 1800; k++) { all.step(1 / 30); for (const [i, p] of folk.entries()) { const v = Math.hypot(p.x - was[i][0], p.z - was[i][1]) * 30; was[i] = [p.x, p.z]; if (p.met <= 0 && v > 0.02) { walks++; falters += v < p.stride * 0.7; } } }
  assert.ok(falters / walks < 0.2, `${falters / walks}`);
});

test('two who meet stand face to face while they talk', () => {
  const all = start(6, 600); let talking = 0, faced = 0;
  for (let k = 0; k < 1200; k++) { all.step(1 / 30); if (k > 300) for (const p of all.folk) if (p.met > TALK) { talking++; faced += p.rests && p.look?.look === p; } }
  assert.ok(talking > 500 && faced / talking > 0.8, `${faced} of ${talking}`);
});
