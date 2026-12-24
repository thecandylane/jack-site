// Everything that moves goes round a rectangle of streets, rails or water. The shader (gl.js) does the same sum for
// every vehicle at once; this copy answers for one of them, to name it under the pointer and to ride along.

/** The point `s` along a rectangle [x0, z0, x1, z1], clockwise seen from above, `lane` inside its edge. */
export function point([x0, z0, x1, z1], lane, s) {
  x0 += lane; z0 += lane; x1 -= lane; z1 -= lane;
  const w = x1 - x0, d = z1 - z0, length = 2 * (w + d);
  s = ((s % length) + length) % length;
  if (s < w) return [x0 + s, z0];
  if (s < w + d) return [x1, z0 + s - w];
  if (s < 2 * w + d) return [x1 - (s - w - d), z1];
  return [x0, z1 - (s - 2 * w - d)];
}

/** Where a vehicle is and which way it points: the middle between a point ahead and one behind, so it cuts corners. */
export function along(loop, lane, s, bend) {
  const a = point(loop, lane, s - bend), b = point(loop, lane, s + bend), dx = b[0] - a[0], dz = b[1] - a[1], n = Math.hypot(dx, dz) || 1;
  return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, dx: dx / n, dz: dz / n };
}

/** Where names fall from the sky, as x, z, width and seed: all over the sea and the islands, but not on the town. */
export function rainfall({ w, d, town, pitch }) {
  const out = [], at = (i, k) => (((i + 1) * k) % 1) * 1.3 - 0.15;
  for (let i = 0; i < 1500; i++) {
    const x = at(i, 0.7548777) * w, z = at(i, 0.5698403) * d;
    if (x < town.x - 8 || x > town.x + town.w * pitch + 8 || z < town.z - 8 || z > town.z + town.d * pitch + 8) out.push(x, z, 0.7 + ((i * 7) % 10) / 14, i);
  }
  return out;
}
