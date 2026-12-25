// What hangs over the city: the sun and the moon on the visitor's clock, and the clouds with the names that fall from
// them. Only sums here, so node can test them; gl.js draws it all.

const MONTH = 29.530588853 * 864e5, NEW = Date.UTC(2000, 0, 6, 18, 14); // from one new moon to the next, and one of them

/** How far the moon is on its way from new (0) over full (0.5) to new again. */
export const phaseOf = (date) => ((((date - NEW) / MONTH) % 1) + 1) % 1;

/** The direction to something that rises (p = 0) and sets (p = 1). The arc is low and lies behind the town, so the start view has it. */
function low(p) {
  if (p < 0 || p > 1) return [0, -0.8, 0.6]; // not straight down: the shader needs a side to turn the disc by
  const yaw = -1.4 + 1.2 * p, up = 0.17 * Math.sin(Math.PI * p) - 0.07;
  return [Math.sin(yaw) * Math.cos(up), Math.sin(up), -Math.cos(yaw) * Math.cos(up)];
}

/** Where the sun and the moon are at an hour of the visitor's day. A full moon rises when the sun sets, a new one goes with the sun. The
    `light` comes from the one that is up, but from higher, or the shadows would never end. */
export function heaven(date, hour = date.getHours() + date.getMinutes() / 60) {
  const phase = phaseOf(date), since = (h) => (((h % 24) + 24) % 24) / 12.2;
  const sun = low(since(hour - 6.2)), moon = low(since(hour - 6.2 - phase * 24)), [x, , z] = sun[1] > -0.1 ? sun : moon[1] > -0.1 ? moon : [-0.6, 0, -0.8], long = Math.hypot(x, 0.85, z);
  return { sun, moon, phase, light: [x / long, 0.85 / long, z / long] };
}

/**
 * The clouds over the sea and the islands, none over the town: `slabs` are their boxes as [x, y, z, drift, offset x y z,
 * size x y z], each one twice, because a box has no underside of its own. `falls` are the names that fall from them, as
 * [x, z, width, seed, height, drift].
 */
export function weather({ w, d, town, pitch }) {
  const slabs = [], falls = [], at = (i, k) => ((i + 1) * k) % 1;
  const mid = { x: town.x + (town.w * pitch) / 2, z: town.z + (town.d * pitch) / 2 };
  for (let n = 0; n < 64; n++) {
    const x = at(n, 0.7548777) * (w + 160) - 80, z = at(n, 0.5698403) * (d + 160) - 80, y = 46 + (n % 5) * 4, wide = 24 + at(n, 0.38) * 16, deep = 13 + at(n, 0.71) * 9;
    if (Math.abs(x - mid.x) < (town.w * pitch) / 2 + wide / 2 + 20 && Math.abs(z - mid.z) < (town.d * pitch) / 2 + deep / 2 + 20) continue;
    if (x > mid.x - 30 && z > mid.z) continue; // nor between the town and the start view
    for (const [ox, oy, oz, sx, sy, sz] of [[0, 0, 0, 1, 4.6, 1], [-0.12, 4.6, 0.06, 0.62, 5, 0.7], [0.2, 4.6, -0.1, 0.36, 3, 0.6], [-0.05, 9.6, 0, 0.32, 3.4, 0.42], [0.44, 1.5, 0.12, 0.34, 3, 0.5], [-0.46, 1.5, -0.14, 0.3, 2.7, 0.55]]) {
      const box = [ox * wide, oy, oz * deep], size = [sx * wide, sy, sz * deep];
      slabs.push(x, y, z, n / 64, ...box, ...size, x, y, z, n / 64, box[0], box[1] + size[1], box[2], size[0], -size[1], size[2]);
    }
    for (let i = 0; i < 26; i++) falls.push(x + (at(i + n * 5, 0.7548777) - 0.5) * wide, z + (at(i + n * 5, 0.5698403) - 0.5) * deep, 0.7 + ((i * 7) % 10) / 14, n * 26 + i, y, n / 64);
  }
  return { slabs, falls };
}
