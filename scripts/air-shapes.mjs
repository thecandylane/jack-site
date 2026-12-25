// Learns chord shapes for /air from films of hands and writes src/lib/air/shapes-data.js.
//
//   node scripts/air-shapes.mjs <folder> <film>[,<film>…] [--test <film>]
//
// A film is <folder>/<film>.jsonl, one JSON object a line, times in ms: { card, name, shown, done, strums } for each
// chord that was asked for (barre chords have an @ in `card` and are left out), and { t, hands: [{ points, world }] } for each picture, points as [x, y, z]. No pictures are
// read or written. With --test nothing is written; it says how many chords of that film the others would have got right.
import { readFileSync, writeFileSync } from 'node:fs';
import { features } from '../src/lib/air/shapes.js';

const CHORDS = ['G', 'C', 'D', 'Em', 'Am', 'F'], SHRINK = 0.3, EACH = 90; // pictures of each chord and film: neighbours are nearly the same
const [folder, films, flag, tested] = process.argv.slice(2);
const mean = (X) => X[0].map((_, j) => X.reduce((s, x) => s + x[j], 0) / X.length), minus = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

function load(film) {
  const rows = readFileSync(`${folder}/${film}.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), out = [];
  rows.filter((r) => r.card !== undefined && CHORDS.includes(r.name) && !String(r.card).includes("@")).forEach((c, card) => {
    const from = c.strums?.length > 1 ? c.strums[1] - 200 : c.shown + 900, to = c.strums?.length > 1 ? Math.min(c.done, c.strums.at(-1) + 400) : c.done; // the shape stands from the second strum on
    for (const r of rows) {
      if (!r.hands || r.t < from || r.t > to) continue;
      const h = r.hands.filter((h) => h.points[0][0] > 0.45).sort((a, b) => b.points[0][0] - a.points[0][0])[0]; // a right-handed player's neck hand
      if (h) out.push({ card, chord: c.name, x: features(h.world.map(([x, y, z]) => ({ x, y, z }))) });
    }
  });
  const by = Object.values(Object.groupBy(out, (r) => r.chord)), mid = mean(by.map((l) => mean(l.map((r) => r.x))));
  return { mid, all: out, some: by.flatMap((l) => l.filter((_, i) => i % Math.ceil(l.length / EACH) === 0)) };
}

/** Linear discriminants: the middle of every chord, and one spread shared by all. Each film is laid on its own middle first. */
function learn(sets) {
  const rows = sets.flatMap((s) => s.some.map((r) => ({ chord: r.chord, x: minus(r.x, s.mid) }))), n = rows[0].x.length;
  const means = CHORDS.map((c) => mean(rows.filter((r) => r.chord === c).map((r) => r.x))), S = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const r of rows) { const d = minus(r.x, means[CHORDS.indexOf(r.chord)]); for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) S[a][b] += d[a] * d[b] / rows.length; }
  const trace = S.reduce((s, r, i) => s + r[i], 0) / n;
  const M = S.map((r, a) => [...r.map((v, b) => v * (1 - SHRINK) + (a === b ? SHRINK * trace : 0)), ...means.map((m) => m[a])]);
  for (let c = 0; c < n; c++) for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < M[r].length; k++) M[r][k] -= f * M[c][k]; } // Gauss; the diagonal never gets near 0, thanks to SHRINK
  const weights = means.map((_, k) => M.map((r, i) => r[n + k] / r[i]));
  return { weights, means, bias: weights.map((w, k) => -dot(w, means[k]) / 2), start: mean(sets.map((s) => s.mid)) };
}

const sets = films.split(',').map(load), m = learn(sets);
if (flag === '--test') {
  const { all, mid } = load(tested), cards = Object.values(Object.groupBy(all, (r) => r.card));
  const said = (r) => { const s = m.weights.map((w, k) => dot(w, minus(r.x, mid)) + m.bias[k]); return CHORDS[s.indexOf(Math.max(...s))]; };
  console.log(`${(100 * all.filter((r) => said(r) === r.chord).length / all.length).toFixed()}% of the pictures, ${cards.filter((c) => c.filter((r) => said(r) === r.chord).length > c.length / 2).length} of ${cards.length} chords`);
} else {
  const n = (v) => JSON.stringify(v, (_, x) => (typeof x === 'number' ? +x.toPrecision(3) : x));
  writeFileSync(new URL('../src/lib/air/shapes-data.js', import.meta.url), `// Written by scripts/air-shapes.mjs. Numbers learnt from ${sets.reduce((s, x) => s + x.some.length, 0)} pictures of one player's hand; no picture is in here.\nexport const NAMES = ${n(CHORDS)};\nexport const BIAS = ${n(m.bias)};\nexport const START = ${n(m.start)};\nexport const WEIGHTS = ${n(m.weights).replaceAll('],[', '],\n  [')};\nexport const MEANS = ${n(m.means).replaceAll('],[', '],\n  [')};\n`);
  console.log('written');
}
