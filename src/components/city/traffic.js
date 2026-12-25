// What moves through the city, and what each of them stands for: a car is a ref that gained stars this week, a train
// joins two islands that share refs, a boat brings one of the newest refs. The people on the pavements are only people,
// but a white rabbit and one person in red walk among them (WALKERS in town.js, and what they do in engine.js).
import { LEVEL, rgb } from './town';

const PAINT = ['#ffffff', '#ffe45c', '#ff6fa8', '#46cdff', '#ff8644', '#a3de54'], pick = (i) => (i * 0.618034) % 1;
const around = ([x0, z0, x1, z1]) => 2 * (x1 - x0 + z1 - z0);

/** Returns the vehicles one can point at, and the boxes that draw all that moves (gl.js, MOVERS): the solid ones and the light in front of the cars. */
export function traffic(plan, people = 1400) {
  const rides = [], boxes = [], beams = [];
  // one box of a vehicle: `ahead` along its way, then its size, the height of its floor, colour, taper and lamps
  const box = (v, ahead, [w, h, d], y, color, tx = 1, tz = 1, glow = 0, to = boxes) => to.push(...v.loop, v.start + ahead, v.speed, v.lane, v.bend, w, h, d, y, ...rgb(color), tx, tz, glow);
  const ride = (v) => { rides.push(v); return v; };

  for (const [n, [ref, x0, z0, x1, z1, start]] of plan.cars.entries()) { // one speed for all: see the timetable in city-plan.mjs
    const loop = [x0, z0, x1, z1].map((b) => b * plan.pitch), v = ride({ kind: 'car', ref, loop, start, speed: 2.2, lane: -0.42, bend: 0.9, y: 0.6, back: 4.5, up: 2 });
    box(v, 0, [0.92, 0.14, 0.42], 0.36, PAINT[n % PAINT.length], 1, 1, 1); box(v, -0.05, [0.62, 0.15, 0.39], 0.5, '#34406e', 0.6, 0.8); box(v, -0.05, [0.36, 0.015, 0.3], 0.65, PAINT[n % PAINT.length]);
    box(v, 0, [1, 0.01, 0.5], 0.3, '#000000'); for (const at of [-0.28, 0.28]) box(v, at, [0.18, 0.17, 0.44], 0.3, '#05070f'); box(v, 1.55, [2.2, 0.01, 0.6], 0.31, '#fff3c4', 1, 1, 0, beams);
  }
  const color = Object.fromEntries(plan.fields.map((f) => [f.key, f.color])), most = Math.max(...plan.lines.map((l) => l.refs));
  for (const line of plan.lines) {
    const count = 1 + Math.round((line.refs / most) * 2); // more shared refs, more trains
    for (let k = 0; k < count; k++) {
      const v = ride({ kind: 'train', line, loop: line.loop, start: (k / count) * around(line.loop), speed: 6.5, lane: 0, bend: 1.4, y: 4.4 + line.level * LEVEL, back: 11, up: 3.4 }), y = v.y - 0.45;
      for (let c = 0; c < 5; c++) { box(v, -c * 2.75, [2.6, 0.85, 0.72], y, c % 2 ? color[line.b] : color[line.a], 1, 0.8, c === 0 || c === 4 ? 1 : 0.6); box(v, -c * 2.75, [2.1, 0.3, 0.76], y + 0.35, '#fff3c4', 1, 1, 1.9); }
    }
  }
  for (const [n, loop] of plan.boats.entries()) for (let k = 0; k < 3; k++) {
    const v = ride({ kind: 'boat', ref: plan.newest[(n * 3 + k) % plan.newest.length], loop, start: ((k + pick(n)) / 3) * around(loop), speed: 1.5 + pick(n + k * 3) * 0.7, lane: 0, bend: 3, y: 1, back: 10, up: 4 });
    box(v, 0, [2.9, 0.55, 1.1], 0.05, '#ffffff', 1.25, 1.25, 1); box(v, -0.5, [1, 0.6, 0.8], 0.6, '#ff4a55'); box(v, 0.45, [0.12, 3.2, 0.12], 0.6, '#f6ecd9'); box(v, 0.4, [1.7, 2.6, 0.07], 0.95, PAINT[(n + k) % 3], 0.08, 1, 1.35);
  }
  for (let n = 0; n < people; n++) {
    const [x, z] = plan.blocks[n < 120 ? plan.blocks.length - 1 - (n % (plan.town.w * plan.town.d)) : (n * 37) % plan.blocks.length], P = plan.pitch, loop = [x * P, z * P, x * P + P, z * P + P];
    const v = { loop, start: pick(n) * around(loop), speed: (n % 2 ? 1 : -1) * (0.22 + pick(n * 3) * 0.2), lane: 0.9 + pick(n * 5) * 0.12, bend: 0.05 };
    const coat = PAINT[(n * 5) % PAINT.length], skin = n % 3 ? '#f0b48a' : '#7a4a2c', hair = n % 4 ? '#2a140a' : '#c9a46a'; // two legs and two arms that swing against each other
    for (const [k, side] of [[-1, 0.034], [-2, -0.034]]) { box(v, 0, [0.05, 0.15, 0.05], 0.3, '#1c2450', 1, side, k); box(v, 0, [0.035, 0.13, 0.035], 0.46, coat, 1, side * 2.6, -3 - k); }
    box(v, 0, [0.075, 0.16, 0.14], 0.44, coat, 1, 1.05); box(v, 0, [0.08, 0.085, 0.075], 0.61, skin); box(v, -0.008, [0.09, 0.04, 0.085], 0.67, hair);
  }
  const { town: t, pitch: P } = plan, all = [t.x, t.z, t.x + t.w * P, t.z + t.d * P];
  const walkers = [
    { kind: 'rabbit', loop: all, start: around(all) * 0.52, speed: 1.2, lane: 0.93, bend: 0.2, size: 0.13, y: 0.4, back: 1.7, up: 0.75, wide: 12 },
    { kind: 'person', loop: [t.x + P, t.z + P, t.x + 3 * P, t.z + 2 * P], start: P * 4, speed: 0.42, lane: 0.98, bend: 0.1, size: 0.47, y: 0.55, back: 1.7, up: 0.35, wide: 8 },
  ].map(ride);
  return { rides, walkers, boxes: new Float32Array(boxes), beams: new Float32Array(beams) };
}
