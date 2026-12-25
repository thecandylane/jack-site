// The bodies of all that lives in the city, as boxes that follow the poses of lib/city-life.mjs, and what each of them
// stands for: a car is a ref that gained stars this week, a train joins two islands that share refs, a boat brings one of
// the newest refs. The people and the birds are only there for company, but a white rabbit and one person in red walk among
// them (WALKERS in town.js draws those two, and engine.js what they do).
import { PART } from './gl';
import { LEVEL, rgb } from './town';

const PAINT = ['#ffffff', '#ffe45c', '#ff6fa8', '#46cdff', '#ff8644', '#a3de54'];
// a saloon, a van and a pick-up: the cabin's length and height, how far ahead it stands, how much its top narrows, and the length of the roof
const SHAPES = [[0.58, 0.15, -0.05, 0.62, 0.34], [0.78, 0.2, -0.06, 0.84, 0.6], [0.38, 0.17, 0.12, 0.7, 0.26]];

/** Gives all one can point at a height and a place for the camera that rides along, and returns them with the boxes that draw
    what moves (gl.js, MOVERS): the solid ones and the light on the road. */
export function traffic(plan, living) {
  const boxes = [], light = [], { first } = living;
  const box = (who, ahead, side, [w, h, d], y, color, { tx = 1, tz = 1, glow = 0, part = PART.plain } = {}, to = boxes) => to.push(who, ahead, side, part, w, h, d, y, ...rgb(color), tx, tz, glow);

  for (const [i, car] of living.cars.entries()) {
    const paint = PAINT[i % PAINT.length], [long, high, at, tx, roof] = SHAPES[i % 7 < 4 ? 0 : i % 7 < 6 ? 1 : 2]; Object.assign(car, { y: 0.6, back: 4, up: 1.7 });
    box(i, 0, 0, [0.92, 0.14, 0.42], 0.36, paint, { part: PART.car }); box(i, at, 0, [long, high, 0.39], 0.5, '#34406e', { tx, tz: 0.8 }); box(i, at, 0, [roof, 0.015, 0.3], 0.5 + high, paint, { part: PART.roof });
    box(i, 0, 0, [1, 0.01, 0.5], 0.29, '#000000'); for (const x of [-0.28, 0.28]) for (const z of [-0.19, 0.19]) box(i, x, z, [0.18, 0.18, 0.06], 0.29, '#05070f', { part: PART.wheel });
    box(i, 1.55, 0, [2.2, 0.01, 0.6], 0.3, '#fff3c4', { part: PART.lamp }, light); box(i, -0.9, 0, [0.9, 0.01, 0.7], 0.3, '#ff2a2a', { part: PART.brake }, light);
  }
  const color = Object.fromEntries(plan.fields.map((f) => [f.key, f.color])); let wagon = first.wagons;
  for (const train of living.trains) {
    const { line } = train, y = 3.95 + line.level * LEVEL; Object.assign(train, { y: y + 0.45, back: 11, up: 3.4 });
    for (const c of train.cars.keys()) { box(wagon, 0, 0, [2.6, 0.85, 0.72], y, c % 2 ? color[line.b] : color[line.a], { tz: 0.8, glow: c === 0 || c === 4 ? 1 : 0.6 }); box(wagon++, 0, 0, [2.1, 0.3, 0.76], y + 0.35, '#fff3c4', { glow: 1.9 }); }
  }
  for (const [n, boat] of living.boats.entries()) {
    const i = first.boats + n; Object.assign(boat, { y: 1, back: 10, up: 4 });
    box(i, 0, 0, [2.9, 0.55, 1.1], 0.05, '#ffffff', { tx: 1.25, tz: 1.25, glow: 1 }); box(i, -0.5, 0, [1, 0.6, 0.8], 0.6, '#ff4a55'); box(i, 0.45, 0, [0.12, 2.9, 0.12], 0.6, '#f6ecd9'); box(i, 0.4, 0, [1.7, 2.4, 0.07], 0.9, PAINT[n % 3], { tx: 0.08, glow: 1.35 }); // low enough for the rails
  }
  for (const n of living.birds.keys()) { const i = first.birds + n; box(i, 0, 0, [0.42, 0.09, 0.12], -0.02, '#ffffff', { part: PART.wing, tx: 0.6, tz: 0.6, glow: 0.5 }); for (const s of [-1, 1]) box(i, 0, s * 0.42, [0.3, 0.05, 0.8], 0, '#ffffff', { part: PART.wing, glow: 0.5 }); }
  for (let n = 0; n < living.folk.length - 2; n++) { // two legs and two arms that swing against each other
    const i = first.folk + n, coat = PAINT[(n * 5) % PAINT.length], skin = n % 3 ? '#f0b48a' : '#7a4a2c', hair = n % 4 ? '#2a140a' : '#c9a46a', own = { part: PART.person };
    for (const [leg, arm, side] of [[PART.legR, PART.legL, 0.034], [PART.legL, PART.legR, -0.034]]) { box(i, 0, side, [0.05, 0.15, 0.05], 0.3, '#1c2450', { part: leg }); box(i, 0, side * 2.6, [0.035, 0.13, 0.035], 0.46, coat, { part: arm }); }
    box(i, 0, 0, [0.075, 0.16, 0.14], 0.44, coat, { ...own, tz: 1.05 }); box(i, 0, 0, [0.08, 0.085, 0.075], 0.61, skin, own); box(i, -0.008, 0, [0.09, 0.04, 0.085], 0.67, hair, own);
  }
  Object.assign(living.rabbit, { size: 0.13, y: 0.4, back: 1.7, up: 0.75, wide: 12 }); Object.assign(living.red, { size: 0.47, y: 0.55, back: 1.7, up: 0.35, wide: 8 });
  return { rides: [...living.cars, ...living.trains, ...living.boats, living.rabbit, living.red], boxes: new Float32Array(boxes), light: new Float32Array(light) };
}
