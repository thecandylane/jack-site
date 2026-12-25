// Which open chord does the neck hand hold? The tracker's 21 points in, an index into the asked names out.
//
// scripts/air-shapes.mjs learnt the numbers in shapes-data.js from film of one player: linear discriminants, so reading
// a hand is one small table of products. Similar shapes (C, Am and F) are still mixed up at times.
import { BIAS, MEANS, NAMES, START, WEIGHTS } from './shapes-data.js';

const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z], dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const JOINTS = [2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15, 16, 18, 19, 20]; // without the wrist and the knuckles, which hardly move against the palm

/** A hand as numbers: every joint seen from the palm, in hand lengths, and which way the palm is turned. */
export function features(w) {
  const long = sub(w[9], w[0]), y = unit(long), z = unit(cross(sub(w[5], w[17]), y)), x = cross(y, z), size = Math.hypot(...long) || 1;
  return [...JOINTS.flatMap((k) => { const d = sub(w[k], w[0]); return [dot(d, x) / size, dot(d, y) / size, dot(d, z) / size]; }), ...x, ...y, ...z];
}

/** Reads one player's neck hand, picture by picture. Every hand and camera is a little different, so it settles on this one as it goes. */
export function shapeReader(names, { smooth = 150, settle = 10_000 } = {}) { // ms: what one odd picture is averaged over, and how slowly it settles
  const at = NAMES.map((n) => names.indexOf(n));
  let off = START, sure = NAMES.map(() => 0), last = 0;
  return (world, t, lefty = false) => {
    const f = features(lefty ? world.map((p) => ({ x: -p.x, y: p.y, z: p.z })) : world), here = f.map((v, i) => v - off[i]);
    const score = WEIGHTS.map((w, k) => dot(w, here) + BIAS[k]), top = Math.max(...score), odds = score.map((s) => Math.exp(s - top)), sum = odds.reduce((a, b) => a + b);
    const dt = Math.min(100, t - last), k = 1 - Math.exp(-dt / smooth), g = 1 - Math.exp(-dt / settle); last = t;
    sure = sure.map((s, i) => s + (odds[i] / sum - s) * k);
    const best = sure.indexOf(Math.max(...sure));
    off = off.map((o, i) => o + (here[i] - MEANS[best][i]) * g * sure[best]);
    return at[best];
  };
}
