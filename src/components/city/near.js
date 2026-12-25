// What only shows from close by, for the blocks and bridges around the view: street lamps, and over each door the name of its ref.
// engine.js asks again when the view has moved on, so the whole city never has to carry it.
import { beams, parts } from './town';

const LAMPS = 42, NAMES = 24; // how far away they still show

/** `houses` answers for a cell: the building's number or -1; `wide`, `eaves` are a building's sizes and `name` its ref's name. */
export function closeBy(plan, { x, z }, { cell, wide, eaves, name }) {
  const P = plan.pitch, solid = parts(), light = beams(), letters = [];
  const post = (px, pz, ix, iz) => { // at the kerb, where gl.js puts the light on the ground; ix and iz say where the street is
    const at = [px, 0.3, pz], b = solid.on(at);
    b(0, 0, 0, 0.05, 0.06, 0.05, '#8795cf'); b(0, 0, 0, 0.025, 1.05, 0.025, '#8795cf'); b(ix * 0.09, 1.03, iz * 0.09, ix ? 0.2 : 0.025, 0.022, iz ? 0.2 : 0.025, '#8795cf');
    b(ix * 0.15, 1, iz * 0.15, 0.09, 0.03, 0.09, '#f4fff2', { glow: 1 }); light.on(at)(ix * 0.15, 1, iz * 0.15, ix * 0.11, 0, iz * 0.11, 0.045, 0.56, '#c8ffd8', { glow: 0.24 });
  };
  for (const [bx, bz, s, n] of plan.bridges) for (let k = 0; k < n * 2; k++) for (const o of [-1, 1]) { const run = 2.25 + k * 4.5, X = bx * P + (s ? o * 0.78 : run), Z = bz * P + (s ? run : o * 0.78); if (Math.max(Math.abs(X - x), Math.abs(Z - z)) < LAMPS) post(X, Z, s ? -o : 0, s ? 0 : -o); }
  for (const [bx, bz] of plan.blocks) {
    const far = Math.max(Math.abs(bx * P + P / 2 - x), Math.abs(bz * P + P / 2 - z)); if (far > LAMPS) continue;
    for (const run of [2.25, 6.75]) for (const [px, pz, ix, iz] of [[run, 0.78, 0, -1], [run, P - 0.78, 0, 1], [0.78, run, -1, 0], [P - 0.78, run, 1, 0]]) post(bx * P + px, bz * P + pz, ix, iz);
    if (far > NAMES || !name) continue;
    for (let k = 1; k < P - 1; k++) for (const [cx, cz, nx, nz] of [[1, k, -1, 0], [P - 2, k, 1, 0], ...(k > 1 && k < P - 2 ? [[k, 1, 0, -1], [k, P - 2, 0, 1]] : [])]) {
      const X = bx * P + cx, Z = bz * P + cz, i = cell(X, Z), text = i >= 0 && name(i); if (!text) continue;
      const short = ` ${text.length > 22 ? `${text.slice(0, 21)}~` : text} `, w = wide(i), size = Math.min(0.085, (w * 0.96) / short.length), off = w / 2 + 0.015, y = 0.3 + Math.min(0.42, eaves(i) - size - 0.01), first = (-short.length * size) / 2;
      for (let n = 0; n < short.length; n++) letters.push(X + 0.5 + nx * off + nz * (first + n * size), y, Z + 0.5 + nz * off - nx * (first + n * size), size, nz, -nx, Math.max(0, short.charCodeAt(n) - 32));
    }
  }
  return { solid: solid.data(), light: light.data(), letters: new Float32Array(letters) };
}
