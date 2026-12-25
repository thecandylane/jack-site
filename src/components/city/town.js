// The buildings of this site's own town, and the other loose parts of the city: trees, cranes, rails, bridges, beacons.
// A part is a box: where it stands, how large it is, how its top narrows, and what it does (ACT in gl.js).
import { PLACES } from '@/lib/places';
import { ACT } from './gl';

export const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);

/** Collects parts for one buffer. `x, y, z` is the middle of the box's floor, seen from `at`. */
export function parts() {
  const out = [];
  const on = (at) => (x, y, z, w, h, d, color, { tx = 1, tz = 1, yaw = 0, glow = 0, act = 0, k = 0 } = {}) => {
    out.push(...at, x, y, z, w, h, d, tx, tz, yaw, glow, act, k, ...rgb(color));
  };
  return { on, data: () => new Float32Array(out) };
}
/** The same for light in the air: from `x, y, z`, half as wide as `w`, to `x2, y2, z2`, half as wide as `w2`. It is brightest
    where it starts. Below zero `w2` makes it a patch of light on the ground, `w` by -`w2`. */
export function beams() {
  const out = [];
  const on = (at) => (x, y, z, x2, y2, z2, w, w2, color, { glow = 0.3, act = 0, k = 0 } = {}) => { out.push(at[0] + x, at[1] + y, at[2] + z, at[0] + x2, at[1] + y2, at[2] + z2, w, w2, glow, k, ...rgb(color), act); };
  return { on, data: () => new Float32Array(out) };
}
const WINDOWS = { glow: -1 };
export const LEVEL = 1.4; // from one train line up to the next

// Each plot is seven cells wide; x and z run from -3.5 to 3.5 and the visitor looks from +z.
const DRAW = {
  forge(b, light) { // a brick hall with two chimneys and a fire inside
    b(0, 0, -0.4, 5.8, 2.5, 4, '#b23c34');
    for (const x of [-1.93, 0, 1.93]) b(x, 2.5, -0.4, 1.93, 1.1, 4, '#7d2622', { tx: 0 });
    for (const [x, k] of [[-1.9, 0], [1.9, 0.5]]) {
      b(x, 0, -2.7, 1, 7.6, 1, '#d9604a', { tx: 0.72, tz: 0.72 }); b(x, 7.6, -2.7, 0.95, 0.35, 0.95, '#5c1b1a');
      for (let i = 0; i < 5; i++) b(x, 7.8, -2.7, 0.8, 0.8, 0.8, '#c9d2f2', { act: ACT.rise, k: k * 0.2 + i / 5 });
    }
    b(0, 0, 1.62, 2, 1.7, 0.1, '#ff9a2e', { glow: 1, act: ACT.blink, k: 0.2 });
    light(0, 0.03, 2.7, 0, 0, 0, 2, -1.5, '#ff7a1e', { glow: 0.7, act: ACT.blink, k: 0.2 });
    b(2.3, 0, 2.6, 0.7, 0.55, 0.5, '#2b3052'); b(2.3, 0.55, 2.6, 1.5, 0.4, 0.6, '#454c78');
  },
  lab(b) { // a white laboratory under a large green flask
    b(0, 0, 0, 5.6, 1.9, 4.6, '#eef2ff', WINDOWS); b(0, 1.9, 0, 5.9, 0.2, 4.9, '#aebcf0');
    for (const yaw of [0, Math.PI / 4]) {
      b(0, 2.1, 0, 3.6, 3, 3.6, '#43dd8b', { tx: 0.3, tz: 0.3, yaw, glow: 0.55 });
      b(0, 5.1, 0, 1.08, 1.5, 1.08, '#d6fff0', { yaw, glow: 0.3 }); b(0, 6.6, 0, 1.5, 0.28, 1.5, '#ffffff', { yaw, glow: 0.3 });
    }
    for (let i = 0; i < 4; i++) b(0, 6.8, 0, 0.5, 0.5, 0.5, '#8dffc4', { act: ACT.rise, k: i / 4, glow: 0.8 });
  },
  headers(b) { // a gatehouse: what may come in and what may not
    for (const x of [-2.2, 2.2]) {
      b(x, 0, 0, 2, 5, 2.2, '#aebbe8'); b(x, 5, 0, 2.4, 0.5, 2.6, '#8795cf'); b(x, 5.5, 0, 2.3, 2, 2.5, '#46cdff', { tx: 0, tz: 0 });
      b(x, 2.9, 1.12, 0.45, 0.9, 0.05, '#ffd98a', { glow: 0.9 });
    }
    b(0, 0, 0, 2.6, 3.7, 1.4, '#97a5dc'); for (const x of [-0.95, 0, 0.95]) b(x, 3.7, 0, 0.5, 0.45, 1.4, '#aebbe8');
    b(0, 0, 0.72, 1.6, 2.3, 0.08, '#141c4d'); for (const x of [-0.5, 0, 0.5]) b(x, 0, 0.8, 0.1, 2.3, 0.06, '#ffe45c', { glow: 0.3 });
  },
  coolfolio(b, light) { // the concert of 2024: a stage, a screen, and cards that will not be caught
    b(0, 0, 0, 6.4, 0.6, 4.6, '#1c1440'); b(0, 0.6, -1.9, 5.4, 4, 0.2, '#c23cff', { glow: 0.85, act: ACT.blink, k: 0.6 });
    for (const x of [-3, 3]) b(x, 0.6, -1.6, 0.4, 5.6, 0.4, '#8f9bd8'); b(0, 6, -1.6, 6.6, 0.4, 0.5, '#8f9bd8');
    for (const [i, color] of ['#ffffff', '#ffe45c', '#5af2d6', '#ff8dba', '#ffb62e'].entries()) b(-2.2 + i * 1.1, 1.8 + (i % 2) * 1.6, 0.6 + (i % 3) * 0.5, 1.15, 0.8, 0.08, color, { act: ACT.hover, k: i / 5, glow: 0.7 });
    for (const [x, color] of [[-1.9, '#ff3ca8'], [0, '#5a7dff'], [1.9, '#ffb62e']]) light(x, 6, -1.4, x * 0.8, 0.6, 0.6, 0.08, 1.3, color, { glow: 0.6, act: ACT.blink, k: x });
  },
  blog(b) { // a pile of books
    let y = 0;
    for (const [w, d, h, color, yaw] of [[5.6, 4, 1.15, '#ff6fa8', 0.05], [5, 3.6, 0.95, '#46cdff', -0.14], [5.2, 3.5, 1.2, '#ffe45c', 0.12], [4.2, 3, 0.9, '#43dd8b', -0.25]]) {
      b(0, y, 0, w, 0.16, d, color, { yaw }); b(0, y + 0.16, 0, w * 0.94, h - 0.32, d * 0.93, '#fbf6e6', { yaw }); b(0, y + h - 0.16, 0, w, 0.16, d, color, { yaw });
      y += h;
    }
    b(1.1, y, 0.2, 0.3, 2.6, 0.3, '#ffb62e', { yaw: 0.4 }); b(1.1, y + 2.6, 0.2, 0.3, 0.6, 0.3, '#fbf6e6', { yaw: 0.4, tx: 0, tz: 0 });
  },
  you(b) { // a statue of the visitor
    b(0, 0, 0, 3.6, 0.8, 3.6, '#8795cf'); b(0, 0.8, 0, 2.6, 0.6, 2.6, '#aebbe8');
    for (const x of [-0.38, 0.38]) b(x, 1.4, 0, 0.6, 1.9, 0.7, '#2a3fc4');
    b(0, 3.3, 0, 1.6, 1.9, 0.85, '#ff8dba'); for (const x of [-1.05, 1.05]) b(x, 3.5, 0, 0.44, 1.65, 0.6, '#f0b48a');
    b(0, 5.25, 0, 1.05, 1.1, 1, '#f0b48a'); b(0, 6.2, 0, 1.15, 0.35, 1.1, '#43210f');
  },
  farmmind(b) { // a red barn, a silo and some rows of green
    b(-0.7, 0, -0.8, 3.8, 2, 3.8, '#d8402f'); b(-0.7, 2, -0.8, 4.1, 1, 4, '#f5efe0', { tx: 0.62 }); b(-0.7, 3, -0.8, 2.54, 0.8, 4, '#f5efe0', { tx: 0 });
    b(-0.7, 0, 1.12, 1.5, 1.5, 0.08, '#f5efe0'); for (const yaw of [0, Math.PI / 4]) { b(2.2, 0, -1.4, 1.4, 4.4, 1.4, '#c9d2f2', { yaw }); b(2.2, 4.4, -1.4, 1.4, 0.8, 1.4, '#15a47e', { yaw, tx: 0.2, tz: 0.2 }); }
    for (let i = 0; i < 7; i++) b(-3 + i, 0, 2.5, 0.4, 0.35, 1.5, i % 2 ? '#a3de54' : '#43dd8b');
  },
  music(b) { // two speaker stacks and a keyboard between them
    b(0, 0, 0, 6.2, 0.3, 5.4, '#2b3052');
    for (const [x, k] of [[-2.2, 0], [2.2, 0.5]]) {
      b(x, 0.3, -1.3, 1.7, 4.8, 1.6, '#5a2fb8');
      for (const [y, r] of [[0.6, 1.25], [2.1, 1.25], [3.7, 0.8]]) { b(x, y, -0.48, r, r, 0.08, '#0a1247'); b(x, y + r * 0.3, -0.42, r * 0.4, r * 0.4, 0.08, '#ff8dba', { glow: 1, act: ACT.blink, k }); }
    }
    b(0, 0.3, 1.3, 5.6, 1, 1.9, '#ff6fa8'); b(0, 1.3, 0.55, 5.6, 0.5, 0.4, '#ff6fa8');
    for (let i = 0; i < 10; i++) b(-2.34 + i * 0.52, 1.3, 1.5, 0.46, 0.14, 1.3, '#ffffff', { glow: 0.5 });
    for (const i of [0, 1, 3, 4, 5, 7, 8]) b(-2.08 + i * 0.52, 1.44, 1.2, 0.28, 0.14, 0.75, '#0a1247');
    for (const [i, color] of ['#ffe45c', '#5af2d6', '#ffb62e', '#46cdff'].entries()) b(-1.8 + i * 1.2, 1.8, 0.55, 0.3, 0.25, 0.3, color, { glow: 0.8 });
  },
  'air-guitar'(b, light) { // an amplifier as large as a house, and a guitar that nobody holds
    b(0, 0, 0, 6.2, 0.3, 5.4, '#2b3052');
    b(0, 0.3, -1.3, 5.4, 3.6, 2.2, '#43210f'); b(0, 0.6, -0.18, 4.8, 2.2, 0.08, '#c9a46a'); b(0, 3, -0.18, 4.8, 0.7, 0.08, '#ffe45c', { glow: 0.6 });
    for (let i = 0; i < 6; i++) b(-1.9 + i * 0.76, 3.15, -0.1, 0.36, 0.36, 0.12, '#0a1247');
    for (const x of [-1.5, 1.5]) b(x, 3.9, -1.3, 0.3, 0.35, 0.8, '#f6ecd9'); b(0, 4.2, -1.3, 3.3, 0.2, 0.8, '#f6ecd9');
    const g = (x, y, z, w, h, d, color, more) => b(x, y + 0.9, z + 1.2, w, h, d, color, { act: ACT.hover, k: 0.3, ...more });
    g(0, 0, 0, 2.5, 1.3, 0.5, '#ff3ca8', { glow: 0.45 }); g(0, 1.3, 0, 1.6, 0.35, 0.5, '#ff3ca8', { glow: 0.45 }); g(0, 1.65, 0, 2, 0.8, 0.5, '#ff3ca8', { glow: 0.45 });
    g(0, 0.4, 0.28, 0.9, 0.2, 0.08, '#ffffff'); g(0, 1.5, 0.28, 0.8, 0.3, 0.08, '#0a1247');
    g(0, 2.45, 0, 0.42, 2.6, 0.28, '#8d6a42'); g(0, 5.05, 0, 0.75, 0.8, 0.28, '#f6ecd9');
    for (const x of [-0.12, 0, 0.12]) g(x, 0.5, 0.36, 0.04, 4.9, 0.04, '#5af2d6', { glow: 1 });
    light(0, 0.33, 1.2, 0, 0, 0, 1.9, -1.2, '#ff3ca8', { glow: 0.6 });
  },
};

/** The two who walk through the town in colours of their own. They face along x; engine.js says where they are. */
export const WALKERS = {
  rabbit(b) {
    const w = '#ffffff', on = { glow: 1 };
    b(0, 0.16, 0, 0.74, 0.42, 0.42, w, { ...on, tx: 0.8, tz: 0.8 }); b(-0.2, 0.1, 0, 0.44, 0.46, 0.5, w, { ...on, tx: 0.7, tz: 0.8 }); b(0.42, 0.46, 0, 0.36, 0.32, 0.32, w, { ...on, tx: 0.85, tz: 0.85 }); b(-0.46, 0.28, 0, 0.18, 0.18, 0.18, w, on);
    for (const z of [-0.09, 0.09]) { b(0.33, 0.76, z, 0.1, 0.5, 0.1, w, { ...on, tx: 0.6, tz: 0.6 }); b(0.385, 0.8, z, 0.02, 0.32, 0.05, '#ff9ac0', on); b(0.5, 0.62, z * 1.75, 0.08, 0.08, 0.03, '#ff2a4a', on); b(-0.12, 0, z * 1.9, 0.38, 0.13, 0.12, w, on); b(0.27, 0, z * 1.5, 0.13, 0.2, 0.1, w, on); }
  },
  person(b) {
    const red = '#ff1a30', on = { glow: 1 };
    for (const z of [-0.055, 0.055]) b(0, 0, z, 0.09, 0.18, 0.08, '#1c1024', on);
    b(0, 0.14, 0, 0.3, 0.34, 0.34, red, { ...on, tx: 0.55, tz: 0.65 }); b(0, 0.46, 0, 0.17, 0.2, 0.25, red, { ...on, tz: 1.15 }); for (const z of [-0.17, 0.17]) b(0, 0.36, z, 0.09, 0.3, 0.07, red, on);
    b(0, 0.67, 0, 0.16, 0.17, 0.16, '#f0b48a', on); b(-0.03, 0.7, 0, 0.17, 0.18, 0.19, '#2a140a', on);
  },
};

/** What the visitor steers (lib/city-craft.mjs), nose along x: `b` for its body, `hub(x, y, z)` for what turns there, `light` for its beams.
    LAMPS below are where its beams start and which way they shine: engine.js lets them fall on what lies ahead. */
export const CRAFTS = {
  helicopter(b, hub, light) {
    const hull = '#eef2ff', dark = '#141c4d', on = { glow: 0.55 };
    b(0.1, 0.2, 0, 1, 0.34, 0.56, hull, { ...on, tz: 1.05 }); b(0.05, 0.54, 0, 0.86, 0.26, 0.58, hull, { ...on, tx: 0.7, tz: 0.7 }); b(0.5, 0.32, 0, 0.42, 0.36, 0.46, '#46cdff', { glow: 0.7, tx: 0.45, tz: 0.85 }); b(0.2, 0.56, 0, 0.4, 0.14, 0.6, dark, { tz: 0.85 });
    b(-0.95, 0.44, 0, 1.3, 0.15, 0.14, hull, on); b(-1.5, 0.44, 0, 0.26, 0.5, 0.06, '#ff4a55', { glow: 0.8, tx: 0.6 }); b(-1.3, 0.5, 0, 0.18, 0.04, 0.6, hull, on); b(-1.52, 0.66, 0.07, 0.42, 0.42, 0.02, '#aebbe8', { glow: 0.2 });
    for (const z of [-0.3, 0.3]) { b(0.1, 0, z, 1.15, 0.05, 0.05, dark); for (const x of [-0.2, 0.4]) b(x, 0.03, z * 0.92, 0.05, 0.2, 0.05, dark); }
    b(0, 0.78, 0, 0.1, 0.16, 0.1, dark); for (const yaw of [0, Math.PI / 2]) hub(0, 0.94, 0)(0, 0, 0, 2.2, 0.03, 0.12, '#c9d2f2', { yaw, act: ACT.spin, glow: 0.4 });
    b(-0.1, 0.14, 0, 0.09, 0.07, 0.09, '#ff2a4a', { glow: 1, act: ACT.blink });
    b(0.5, 0.1, 0, 0.2, 0.12, 0.18, dark); b(0.55, 0.08, 0, 0.13, 0.05, 0.13, '#ffffff', { glow: 1 }); light(0.55, 0.08, 0, 5.05, -8.92, 0, 0.07, 2.1, '#cfe8ff', { glow: 0.3 }); // the searchlight under its nose
  },
  jet(b, hub, light) {
    const hull = '#aebbe8', dark = '#141c4d', on = { glow: 0.5 };
    b(-0.1, 0.2, 0, 2, 0.3, 0.4, hull, { ...on, tz: 0.6 }); b(1.1, 0.22, 0, 0.5, 0.22, 0.28, hull, { ...on, tz: 0.6 }); b(1.48, 0.25, 0, 0.36, 0.14, 0.17, hull, { ...on, tz: 0.6 }); b(1.78, 0.28, 0, 0.36, 0.07, 0.07, dark);
    b(0.68, 0.42, 0, 0.8, 0.18, 0.22, '#ffb62e', { glow: 0.75, tx: 0.5, tz: 0.5 }); for (const z of [-0.26, 0.26]) b(0.05, 0.16, z, 1.1, 0.24, 0.16, hull, on);
    for (const s of [-1, 1]) {
      b(-0.42, 0.3, s * 0.72, 0.82, 0.04, 0.9, hull, { ...on, yaw: s * -0.5 }); b(-0.72, 0.3, s * 1.06, 0.4, 0.045, 0.62, hull, { ...on, yaw: s * -0.62 }); b(-1.12, 0.3, s * 0.42, 0.4, 0.04, 0.56, hull, { ...on, yaw: s * -0.5 });
      b(-0.98, 0.42, s * 0.2, 0.5, 0.5, 0.05, hull, { ...on, tx: 0.45 }); b(-0.98, 0.3, s * 1.36, 0.16, 0.06, 0.06, s < 0 ? '#ff2a4a' : '#43dd8b', { glow: 1, act: ACT.blink, k: 0.4 });
      b(-1.16, 0.2, s * 0.12, 0.12, 0.2, 0.18, '#ff9a2e', { glow: 1 }); light(-1.2, 0.3, s * 0.12, -2.9, 0.3, s * 0.12, 0.13, 0.05, '#ff8a2e', { glow: 1.6, act: ACT.blink, k: s * 0.3 });
    }
  },
  car(b, hub, light) {
    const red = '#ff3ca8', on = { glow: 0.7 };
    b(0, 0.07, 0, 0.94, 0.15, 0.42, red, on); b(-0.04, 0.22, 0, 0.6, 0.14, 0.38, '#0a1247', { tx: 0.62, tz: 0.82 }); b(-0.42, 0.24, 0, 0.1, 0.09, 0.42, red, on);
    for (const x of [-0.28, 0.28]) for (const z of [-0.19, 0.19]) b(x, 0, z, 0.19, 0.19, 0.07, '#05070f', { act: ACT.wheel });
    for (const z of [-0.14, 0.14]) { b(0.46, 0.13, z, 0.04, 0.05, 0.09, '#fff3c4', { glow: 1 }); b(-0.47, 0.13, z, 0.02, 0.05, 0.1, '#ff2a4a', { glow: 1 }); light(0.48, 0.155, z, 4.4, 0.02, z * 4, 0.035, 0.75, '#fff3c4', { glow: 0.2 }); }
  },
};
/** [where the lamps are, which way they shine, cosine of the edge, of the bright middle, reach, strength]. */
export const LAMPS = {
  helicopter: [[[0.55, 0.08, 0]], [[4.5, -9, 0]], 0.968, 0.99, 60, 1.5],
  car: [[[0.48, 0.155, -0.14], [0.48, 0.155, 0.14]], [[1, -0.075, -0.05], [1, -0.075, 0.05]], 0.9, 0.985, 6, 1.9],
};
/** The middle of each plot, in the order of PLACES. */
export const plots = (plan) => PLACES.map((p, i) => ({ ...p, x: plan.town.x + (i % plan.town.w) * plan.pitch + 4.5, z: plan.town.z + Math.floor(i / plan.town.w) * plan.pitch + 4.5 }));

/** Everything that stands: [solid parts, beams of light]. `tall(i)` is the height of a building, `spot(i)` its place. */
export function standing(plan, { spot, tall }) {
  const solid = parts(), light = beams();
  for (let i = 0; i < 14; i++) plan.trees.push([plan.town.x + (plan.town.w - 1) * plan.pitch + 1 + (i * 5) % 7, plan.town.z + (plan.town.d - 1) * plan.pitch + 1 + (i * 3) % 7]); // the last block is a park
  for (const p of plots(plan)) { const b = solid.on([p.x, 0.3, p.z]); DRAW[p.key]((x, y, z, w, h, d, color, more) => b(x, y, z, w, h, d, color, { glow: 0.62, ...more }), light.on([p.x, 0.3, p.z])); } // the only things here in colours of their own
  for (const [x, z] of plan.trees) { const s = 0.8 + ((x * 7 + z * 13) % 5) / 10, b = solid.on([x + 0.5, 0.3, z + 0.5]), color = (x + z) % 3 ? '#3cc474' : '#6ad568'; b(0, 0, 0, 0.09, 0.3 * s, 0.09, '#8d6a42'); for (const [y, wide, high] of [[0.24, 0.72, 0.62], [0.6, 0.54, 0.52], [0.92, 0.34, 0.42]]) b(0, y * s, 0, wide * s, high * s, wide * s, color, { tx: 0.12, tz: 0.12, yaw: x + z + y * 2 }); }

  for (const i of plan.cranes) {
    const b = solid.on([...spot(i, tall(i))]), k = (i % 63) / 10, swing = { act: ACT.swing, k };
    b(0, 0, 0, 0.32, 4.4, 0.32, '#ffe45c'); b(1.5, 4, 0, 5.4, 0.3, 0.3, '#ffe45c', swing); b(-1.3, 3.5, 0, 0.7, 0.6, 0.5, '#0a1247', swing); b(3.2, 1.8, 0, 0.08, 2.2, 0.08, '#cdd6ff', swing);
  }
  for (const [i] of plan.beacons) {
    const at = spot(i, tall(i));
    solid.on(at)(0, 0, 0, 0.5, 0.6, 0.5, '#ffffff', { glow: 1, act: ACT.echo });
    light.on(at)(0, 0.5, 0, 0, 27, 0, 0.42, 0.3, '#ff5a7a', { glow: 1.2, act: ACT.echo });
  }
  // rails over the streets, each line at its own level, on gates the cars and the lower trains pass through
  const P = plan.pitch, gates = new Map();
  const rail = (x, z, w, d, y) => { solid.on([x, 0, z])(0, y, 0, w || 0.62, 0.22, d || 0.62, '#dfe5ff'); const key = `${x},${z}`, g = gates.get(key) ?? { x, z, w, ys: [] }; g.ys.push(y); gates.set(key, g); };
  for (const { loop: [x0, z0, x1, z1], level } of plan.lines) {
    const y = 3.7 + level * LEVEL;
    for (let x = x0; x < x1; x += P) for (const z of [z0, z1]) rail(x + P / 2, z, P, 0, y);
    for (let z = z0; z < z1; z += P) for (const x of [x0, x1]) rail(x, z + P / 2, 0, P, y);
  }
  for (const { x, z, w, ys } of gates.values()) {
    const b = solid.on([x, 0, z]), a = w ? [0, 0.74] : [0.74, 0];
    for (const s of [-1, 1]) b(s * a[0], 0, s * a[1], 0.12, Math.max(...ys) + 0.1, 0.12, '#8795cf'); for (const y of ys) b(0, y - 0.12, 0, w ? 0.16 : 1.6, 0.16, w ? 1.6 : 0.16, '#8795cf');
  }
  // what a bridge has besides the street that gl.js draws on it: piers, a rail on each side, and a gate at each end
  for (const [bx, bz, s, n] of plan.bridges) {
    const long = n * P - 2, box = (u, side, y, l, h, w, color, more) => solid.on(s ? [bx * P + side, 0, bz * P + 1 + u] : [bx * P + 1 + u, 0, bz * P + side])(0, y, 0, s ? w : l, h, s ? l : w, color, more);
    for (let u = 1; u < long; u += 2.5) box(u, 0, -0.1, 0.3, 0.26, 1.8, '#8795cf');
    for (const side of [-1.05, 1.05]) { box(long / 2, side, 0.52, long, 0.035, 0.05, '#dfe5ff'); for (let u = 0.25; u < long; u += 0.5) box(u, side, 0.16, 0.03, 0.36, 0.03, '#8795cf'); for (const u of [0, long]) box(u, side, 0, 0.14, 1.7, 0.14, '#dfe5ff'); }
    for (const u of [0, long]) box(u, 0, 1.6, 0.12, 0.16, 2.5, '#dfe5ff');
  }
  return [solid.data(), light.data()];
}
