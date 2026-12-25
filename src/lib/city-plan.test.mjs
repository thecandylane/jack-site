import assert from 'node:assert/strict';
import test from 'node:test';
import { LOTS, PITCH, pack, planCity } from './city-plan.mjs';
import { along } from '../components/city/paths.js';
import { heaven, phaseOf, weather } from '../components/city/sky.js';
import { shapes } from '../components/city/lens.js';

const now = Date.parse('2026-12-24T00:00:00Z');
const topics = [['agents', 'ai'], ['robots', 'ai'], ['recon', 'cybersecurity'], ['soil', 'earth'], ['paint', 'creative']];
const taxonomy = { nodes: topics.map(([key, discipline]) => ({ key, label: key, level: 'domain', discipline })) };
const refs = Array.from({ length: 900 }, (_, i) => ({
  id: `gh:a/r${i}`, stars: (i * 7919) % 60000, maturity: i % 3 ? 'stable' : 'quiet', accepted_at: new Date(now - i * 3_600_000).toISOString(),
  stats: { star_delta_7d: i % 4 }, keys: { lanes: [topics[i % 5][0], ...(i % 6 ? [] : [topics[(i + 1) % 5][0]])] },
}));
const plan = planCity({ generated_at: new Date(now).toISOString(), refs }, taxonomy);

test('every ref has a lot of its own, and none stands on a street', () => {
  assert.equal(plan.buildings.length, refs.length);
  assert.equal(new Set(plan.buildings.map((b) => `${b.x},${b.z}`)).size, refs.length);
  for (const b of plan.buildings) for (const v of [b.x, b.z]) assert.ok(v % PITCH >= 1 && v % PITCH <= LOTS, `${v} is on a street`);
});

test('no building stands in the town, and each block has one owner', () => {
  const { town } = plan;
  assert.ok(!plan.buildings.some((b) => b.x >= town.x && b.x < town.x + town.w * PITCH && b.z >= town.z && b.z < town.z + town.d * PITCH));
  assert.equal(new Set(plan.blocks.map(([x, z]) => `${x},${z}`)).size, plan.blocks.length);
});

test('the same catalog gives the same city, and dark windows are the quiet refs', () => {
  const again = planCity({ generated_at: new Date(now).toISOString(), refs }, taxonomy);
  assert.deepEqual(pack(again.buildings), pack(plan.buildings));
  for (const b of plan.buildings) assert.equal(b.lit, b.r.maturity !== 'quiet');
});

test('a car stands for a ref that gained stars and keeps to land', () => {
  const land = new Set(plan.blocks.map(([x, z]) => `${x},${z}`));
  for (const [i, x0, z0, x1, z1] of plan.cars) {
    assert.ok(plan.buildings[i].r.stats.star_delta_7d > 0);
    for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) assert.ok(land.has(`${x},${z}`));
  }
});

test('no car and no train ever drives through another', () => {
  assert.ok(plan.lines.length > 1 && plan.cars.length > 60);
  const streets = ({ loop: [x0, z0, x1, z1] }) => { const s = new Set(); for (let x = x0; x <= x1; x++) s.add(`${x},${z0}`).add(`${x},${z1}`); for (let z = z0; z <= z1; z++) s.add(`${x0},${z}`).add(`${x1},${z}`); return s; };
  for (const [i, a] of plan.lines.entries()) for (const b of plan.lines.slice(0, i)) if (a.level === b.level) { // on one level: no street and no crossing in common
    const there = streets(b); assert.ok(![...streets(a)].some((p) => there.has(p)), `${a.a}-${a.b} meets ${b.a}-${b.b}`);
  }
  const apart = (p, q) => { // two boxes on the ground, 0.92 by 0.42: is there an axis that keeps them apart?
    const x = q.x - p.x, z = q.z - p.z, c = Math.abs(p.dx * q.dx + p.dz * q.dz), s = Math.abs(p.dx * q.dz - p.dz * q.dx), long = 0.46, wide = 0.21;
    return [p, q].some((a) => Math.abs(x * a.dx + z * a.dz) > long + long * c + wide * s || Math.abs(z * a.dx - x * a.dz) > wide + wide * c + long * s);
  };
  for (let s = 0; s < 1500; s += 1.37) {
    const cells = new Map();
    for (const [, x0, z0, x1, z1, start] of plan.cars) {
      const p = along([x0, z0, x1, z1].map((v) => v * PITCH), -0.42, start + s, 0.9), i = Math.floor(p.x / 2), j = Math.floor(p.z / 2);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of cells.get(`${i + a},${j + b}`) ?? []) assert.ok(apart(p, q), `two cars meet at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} after ${s.toFixed(1)}`);
      const key = `${i},${j}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(p);
    }
  }
});

test('a way round a loop has no jumps and comes back to where it began', () => {
  const loop = [9, 18, 36, 45], round = 2 * (27 + 27) - 8 * 0.42;
  let last = along(loop, 0.42, 0, 0.4);
  for (let s = 0.1; s <= round; s += 0.1) {
    const p = along(loop, 0.42, s, 0.4);
    assert.ok(Math.hypot(p.x - last.x, p.z - last.z) < 0.2, `a jump at ${s}`);
    last = p;
  }
  const end = along(loop, 0.42, round, 0.4), first = along(loop, 0.42, 0, 0.4);
  assert.ok(Math.hypot(end.x - first.x, end.z - first.z) < 0.01);
});

test('the newest names fall first, in rows the sky can hold, and never over the town', () => {
  assert.ok(plan.sky[0].startsWith('r0 r1 r2'));
  assert.ok(plan.sky.length <= 128 && plan.sky.every((row) => row.length <= 32 && /^[ -~]+$/.test(row)));
  const { town, pitch } = plan, { falls, slabs } = weather({ ...plan, w: 441, d: 333 });
  assert.ok(falls.length > 0 && falls.length % 6 === 0 && slabs.length % 10 === 0);
  for (let i = 0; i < falls.length; i += 6) assert.ok(falls[i] < town.x || falls[i] > town.x + town.w * pitch || falls[i + 1] < town.z || falls[i + 1] > town.z + town.d * pitch);
});

test('the moon has its real phase, and a full one is up at night', () => {
  const near = (a, b) => Math.abs(((a - b + 1.5) % 1) - 0.5) < 0.035;
  assert.ok(near(phaseOf(new Date('2024-04-08T18:21:00Z')), 0)); // the eclipses of April 2024 and March 2025
  assert.ok(near(phaseOf(new Date('2025-03-14T06:55:00Z')), 0.5));
  const full = new Date('2025-03-14T06:55:00Z'), up = (v) => v[1] > 0;
  assert.ok(up(heaven(full, 23).moon) && !up(heaven(full, 23).sun) && up(heaven(full, 12).sun) && !up(heaven(full, 12).moon));
});

test('the light comes from above at every hour', () => {
  for (let hour = 0; hour < 24; hour++) {
    const { light } = heaven(new Date(now), hour);
    assert.ok(Math.abs(Math.hypot(...light) - 1) < 1e-9 && light[1] > 0.5 && Math.hypot(light[0], light[2]) > 0.05, `${hour}: ${light}`);
  }
});

test('the view in letters takes the letter that fills the same parts of its cell', () => {
  // 64 made-up letters of 12 x 12 pixels, one for each way to fill 2 x 3 parts: bit 0 is at the lower left, as on the screen
  const width = 8 * 12, data = new Uint8ClampedArray(width * 8 * 12 * 4);
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    const letter = Math.floor(y / 12) * 8 + Math.floor(x / 12), part = (2 - Math.floor((y % 12) / 4)) * 2 + Math.floor((x % 12) / 6);
    if ((letter >> part) & 1) data[(y * width + x) * 4] = 255;
  }
  const table = shapes({ data, width }, 8, 8);
  for (let letter = 0; letter < 64; letter++) assert.equal(table[[0, 1, 2, 3, 4, 5].reduce((n, i) => n | (((letter >> i) & 1) * 3) << (2 * i), 0)], letter);
});
