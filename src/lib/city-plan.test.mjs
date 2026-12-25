import assert from 'node:assert/strict';
import test from 'node:test';
import { LOTS, PITCH, pack, planCity } from './city-plan.mjs';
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

test('a car stands for a ref that gained stars and lives on land', () => {
  const land = new Set(plan.blocks.map(([x, z]) => `${x},${z}`));
  for (const [i, x, z, stars] of plan.cars) { assert.ok(stars > 0 && plan.buildings[i].r.stats.star_delta_7d === stars); assert.ok(land.has(`${x},${z}`)); }
});

test('no two train lines share a street on one level', () => {
  assert.ok(plan.lines.length > 1 && plan.cars.length > 20);
  const streets = ({ loop: [x0, z0, x1, z1] }) => { const s = new Set(); for (let x = x0; x <= x1; x++) s.add(`${x},${z0}`).add(`${x},${z1}`); for (let z = z0; z <= z1; z++) s.add(`${x0},${z}`).add(`${x1},${z}`); return s; };
  for (const [i, a] of plan.lines.entries()) for (const b of plan.lines.slice(0, i)) if (a.level === b.level) { // on one level: no street and no crossing in common
    const there = streets(b); assert.ok(![...streets(a)].some((p) => there.has(p)), `${a.a}-${a.b} meets ${b.a}-${b.b}`);
  }
});

test('the bridges join every island to the town, and none of them crosses land', () => {
  const land = new Set(plan.blocks.map(([x, z]) => `${x},${z}`)), near = (x, z) => [[0, 0], [-1, 0], [0, -1], [-1, -1]].map(([a, b]) => `${x + a},${z + b}`).filter((c) => land.has(c));
  const way = new Map([...land].map((c) => { const [x, z] = c.split(',').map(Number); return [c, near(x, z).concat(near(x + 1, z + 1)).filter((o) => o !== c)]; }));
  for (const [x, z, s, n] of plan.bridges) {
    const ends = [near(x, z), near(x + (s ? 0 : n), z + (s ? n : 0))]; assert.ok(ends.every((e) => e.length), 'a bridge ends in the sea'); way.get(ends[0][0]).push(ends[1][0]); way.get(ends[1][0]).push(ends[0][0]);
    for (let i = 1; i < n; i++) assert.equal(near(x + (s ? 0 : i), z + (s ? i : 0)).length, 0);
  }
  const line = [`${plan.town.x / PITCH},${plan.town.z / PITCH}`], seen = new Set(line); for (const c of line) for (const o of way.get(c)) if (!seen.has(o)) { seen.add(o); line.push(o); }
  assert.equal(seen.size, land.size);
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
