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
