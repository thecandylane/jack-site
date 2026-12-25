// Plans the city on the home page from ref-radar's public catalog. Pure: the same catalog gives the same city.
//
// The ground is one square lattice. A city block is PITCH cells wide: a street two cells wide runs along every
// multiple of PITCH, and the LOTS x LOTS cells between streets hold one building each. Every city block belongs to
// one topic, so there is always a street between two topics. Lots a topic does not fill stay green.
// Blocks of one field make one island, with water between two islands.
export const LOTS = 7, PITCH = 9;
const DAY = 86_400_000;

// Sea-chart colours, one for each field of ref-radar's taxonomy. The order is the order of the palette in the shader.
export const FIELDS = {
  ai: ['AI', '#ff6fa8'], apps: ['Apps', '#ffb62e'], science: ['Science', '#46cdff'], analytics: ['Data', '#a393ff'],
  software: ['Software', '#43dd8b'], computing: ['Cloud, embedded and industrial', '#ff8644'], cybersecurity: ['Security', '#ff4a55'],
  business: ['Business', '#ffe45c'], earth: ['Farming, energy and environment', '#a3de54'], creative: ['Media', '#de7dff'],
  education: ['Education', '#f6ecd9'], health: ['Health', '#5af2d6'],
};
const KEYS = Object.keys(FIELDS);
// The town in the harbour, on a 5 by 2 set of blocks. Its buildings are drawn by components/city/town.js.
const TOWN = { w: 5, d: 2 };

const k = (x, z) => `${x},${z}`;
const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** The shape a building gets from its height, in the order the shader knows them: house, flat roof, setback tower, spire. */
export const shapeOf = (height, roll) => (height < 1.7 ? 0 : height < 3.4 ? 1 : height < 7 ? (roll < 0.6 ? 2 : 1) : roll < 0.3 ? 3 : roll < 0.75 ? 2 : 1);
export const heightOf = (stars) => 0.45 + Math.log10((stars ?? 0) + 1) ** 2 * 0.55;

/** Whether two rectangles of streets touch: they do not when they lie apart, or one well inside the other. */
const meet = ([a, b, c, d], [e, f, g, h]) => !(c < e || g < a || d < f || h < b || (a < e && b < f && c > g && d > h) || (e < a && f < b && g > c && h > d));

export function planCity(catalog, taxonomy, now = Date.parse(catalog.generated_at)) {
  const rnd = random(20261224);
  const field = new Map(taxonomy.nodes.filter((x) => x.level === 'domain').map((x) => [x.key, x.discipline]));
  const label = new Map(taxonomy.nodes.map((x) => [x.key, x.label]));
  const topicOf = (r) => r.keys.races?.[0] ?? r.keys.lanes?.[0] ?? '';
  const fieldOf = (key) => (FIELDS[field.get(key.split('/')[0])] ? field.get(key.split('/')[0]) : 'software');

  /* ---- which refs live on which island, topic by topic ---- */
  const islands = new Map(KEYS.map((key) => [key, { key, topics: new Map(), refs: 0, blocks: [] }]));
  for (const r of catalog.refs) {
    const topic = topicOf(r), island = islands.get(fieldOf(topic));
    if (!island.topics.has(topic)) island.topics.set(topic, []);
    island.topics.get(topic).push(r); island.refs++;
  }
  const order = [...islands.values()].filter((s) => s.refs).sort((a, b) => b.refs - a.refs);

  /* ---- each island grows block by block: a domain's topics side by side, the largest domain in the middle ---- */
  for (const s of order) {
    const domains = new Map();
    for (const [topic, refs] of [...s.topics].sort((a, b) => b[1].length - a[1].length)) {
      const d = topic.split('/')[0];
      if (!domains.has(d)) domains.set(d, []);
      domains.get(d).push([topic, refs.sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || (a.id < b.id ? -1 : 1))]);
    }
    const used = new Set();
    const free = (from) => { // the free block nearest to `from` that touches the island
      let best = null, far = Infinity;
      const near = used.size ? [...used].flatMap((c) => { const [x, z] = c.split(',').map(Number); return SIDES.map(([a, b]) => [x + a, z + b]); }) : [[0, 0]];
      for (const [x, z] of near) {
        if (used.has(k(x, z))) continue;
        const d = Math.hypot(x - from[0], (z - from[1]) * 1.15) + Math.hypot(x, z) * 0.35;
        if (d < far) { far = d; best = [x, z]; }
      }
      return best;
    };
    for (const topics of domains.values()) {
      let heart = null;
      for (const [topic, refs] of topics) {
        for (let i = 0; i < refs.length; i += LOTS * LOTS) {
          const at = free(heart ?? [0, 0]);
          heart ??= at; used.add(k(...at));
          s.blocks.push({ x: at[0], z: at[1], topic, refs: refs.slice(i, i + LOTS * LOTS) });
        }
      }
    }
  }

  /* ---- islands into the sea: the largest first, each next one as near to the middle as it fits ---- */
  const taken = new Set();
  const fits = (cells, x, z, gap = 1) => cells.every((c) => { for (let a = -gap; a <= gap; a++) for (let b = -gap; b <= gap; b++) if (taken.has(k(c.x + x + a, c.z + z + b))) return false; return true; });
  const put = (cells, x, z) => { for (const c of cells) { c.x += x; c.z += z; taken.add(k(c.x, c.z)); } };
  for (const [i, s] of order.entries()) {
    let best = null;
    for (let d = 0; !best; d++) for (let a = 0; a < 40 && !best; a++) {
      const t = (a / 40) * 2 * Math.PI + i * 2.4, x = Math.round(Math.cos(t) * d * 1.25), z = Math.round(Math.sin(t) * d * 0.8);
      if (fits(s.blocks, x, z)) best = [x, z];
    }
    put(s.blocks, ...best);
  }
  // the town lies in front of everything, where the start view looks first
  const town = Array.from({ length: TOWN.w * TOWN.d }, (_, i) => ({ x: i % TOWN.w, z: Math.floor(i / TOWN.w) }));
  let tz = Math.min(...order.flatMap((s) => s.blocks.map((b) => b.z)));
  while (!fits(town, 0, tz, 2) || order.some((s) => s.blocks.some((b) => b.x >= -3 && b.x <= TOWN.w + 2 && b.z > tz))) tz++;
  put(town, 0, tz);

  // move everything so that the smallest coordinate is one block of sea in from the edge
  const all = [...order.flatMap((s) => s.blocks), ...town], x0 = Math.min(...all.map((b) => b.x)) - 1, z0 = Math.min(...all.map((b) => b.z)) - 1;
  for (const b of all) { b.x -= x0; b.z -= z0; }
  const w = Math.max(...all.map((b) => b.x)) + 2, d = Math.max(...all.map((b) => b.z)) + 2;

  /* ---- a building on each lot ---- */
  const buildings = [];
  for (const s of order) for (const b of s.blocks) {
    const lots = Array.from({ length: LOTS * LOTS }, (_, i) => [i % LOTS, Math.floor(i / LOTS)]);
    // the edge of the block fills first, so what stays empty is a green yard in the middle
    const edge = ([x, z]) => Math.min(x, z, LOTS - 1 - x, LOTS - 1 - z);
    const spots = lots.map((p) => [p, edge(p) + rnd() * 0.9]).sort((p, q) => p[1] - q[1]).slice(0, b.refs.length).map(([p]) => p);
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    b.lots = new Set(spots.map((p) => k(...p)));
    for (const [i, r] of b.refs.entries()) {
      const height = heightOf(r.stars), [x, z] = spots[i];
      buildings.push({ r, topic: b.topic, field: s.key, x: b.x * PITCH + 1 + x, z: b.z * PITCH + 1 + z, height, shape: shapeOf(height, rnd()), lit: r.maturity !== 'quiet', seed: Math.floor(rnd() * 256) });
    }
  }
  const mx = (w * PITCH) / 2, mz = (d * PITCH) / 2;
  buildings.sort((a, b) => Math.hypot(a.x - mx, a.z - mz) - Math.hypot(b.x - mx, b.z - mz)); // the order they rise in
  buildings.forEach((b, i) => { b.i = i; });

  /* ---- what the catalog says about this week ---- */
  const days = (b) => (now - Date.parse(b.r.accepted_at)) / DAY, week = (b) => b.r.stats?.star_delta_7d ?? 0, stars = (b) => b.r.stars ?? 0;
  const rising = buildings.filter((b) => week(b) > 0).sort((a, b) => week(b) - week(a));
  const per = new Map();
  const cranes = buildings.filter((b) => days(b) <= 14).sort((a, b) => stars(b) - stars(a)) // two for each domain, so they stand all over the city
    .filter((b) => { const key = b.topic.split('/')[0], n = per.get(key) ?? 0; per.set(key, n + 1); return n < 2; });
  const newest = buildings.filter((b) => b.r.accepted_at).sort((a, b) => (a.r.accepted_at < b.r.accepted_at ? 1 : a.r.accepted_at > b.r.accepted_at ? -1 : stars(b) - stars(a)));

  /* ---- islands that share refs: a train line is the rectangle of streets with an island at two of its corners ---- */
  const heart = new Map(order.map((s) => {
    const cx = s.blocks.reduce((n, b) => n + b.x, 0) / s.blocks.length, cz = s.blocks.reduce((n, b) => n + b.z, 0) / s.blocks.length;
    const near = s.blocks.reduce((a, b) => (Math.hypot(a.x - cx, a.z - cz) <= Math.hypot(b.x - cx, b.z - cz) ? a : b));
    return [s.key, { x: near.x, z: near.z, r: Math.max(...s.blocks.map((b) => Math.hypot(b.x + 0.5 - cx, b.z + 0.5 - cz))) * PITCH }];
  }));
  const shared = new Map();
  for (const r of catalog.refs) {
    const on = [...new Set([...(r.keys.races ?? []), ...(r.keys.lanes ?? [])].map(fieldOf))].sort();
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) shared.set(k(on[i], on[j]), (shared.get(k(on[i], on[j])) ?? 0) + 1);
  }
  const stops = new Map(), lines = [];
  for (const [pair, refs] of [...shared].sort((a, b) => b[1] - a[1])) { // the strongest links, at most three lines to an island
    const [a, b] = pair.split(','), A = heart.get(a), B = heart.get(b);
    if (!A || !B || A.x === B.x || A.z === B.z || (stops.get(a) ?? 0) > 2 || (stops.get(b) ?? 0) > 2 || lines.length === 9) continue;
    stops.set(a, (stops.get(a) ?? 0) + 1); stops.set(b, (stops.get(b) ?? 0) + 1);
    const loop = [Math.min(A.x, B.x), Math.min(A.z, B.z), Math.max(A.x, B.x), Math.max(A.z, B.z)].map((v) => v * PITCH), above = new Set(lines.filter((l) => meet(l.loop, loop)).map((l) => l.level));
    let level = 0; while (above.has(level)) level++; // lines that cross or share a street run one over the other
    lines.push({ a, b, refs, loop, level });
  }

  /* ---- bridges: straight over the water, until every island can be reached, and some more where two islands lie side by side ---- */
  const isle = new Map([...order.flatMap((s, i) => s.blocks.map((b) => [k(b.x, b.z), i])), ...town.map((b) => [k(b.x, b.z), order.length])]);
  const touches = (x, z) => [[0, 0], [-1, 0], [0, -1], [-1, -1]].map(([a, b]) => isle.get(k(x + a, z + b))).find((i) => i !== undefined); // whose crossing it is
  const spans = [], straits = new Map(), bridges = [], up = [...order.keys(), order.length], root = (i) => (up[i] === i ? i : root(up[i]));
  for (let z = 0; z <= d; z++) for (let x = 0; x <= w; x++) for (const [a, b] of [[1, 0], [0, 1]]) {
    const from = touches(x, z); if (from === undefined || isle.has(k(x, z)) || isle.has(k(x - b, z - a))) continue; // water, or a street that is there already
    for (let n = 1; n < 4; n++) {
      const to = touches(x + a * n, z + b * n); if (to === undefined) continue;
      if (to !== from) { const pair = k(Math.min(from, to), Math.max(from, to)), all = straits.get(pair) ?? [0, 0, 0]; spans.push({ at: [x, z, b, n], from, to, n, pair }); straits.set(pair, [all[0] + x, all[1] + z, all[2] + 1]); }
      break;
    }
  }
  const off = ({ at: [x, z], pair }) => { const [a, b, n] = straits.get(pair); return Math.hypot(x - a / n, z - b / n); }; // from the middle of the strait
  spans.sort((a, b) => a.n - b.n || off(a) - off(b));
  for (const more of [false, true]) for (const s of spans) {
    const a = root(s.from), b = root(s.to), lone = bridges.every(([x, z]) => Math.hypot(x - s.at[0], z - s.at[1]) > 5);
    if (more ? lone && s.n < 3 && bridges.length < 26 : a !== b) { up[a] = b; bridges.push(s.at); }
  }

  /* ---- cars: one for each ref that gained stars, at most two to a block. The sixteen that rose most live in the town ---- */
  const corner = Math.min(...town.map((b) => b.x)), quay = Math.min(...town.map((b) => b.z)), there = new Map();
  const cars = rising.map((b, n) => [b.i, ...(n < 16 ? [corner + (n % TOWN.w), quay + (n % TOWN.d)] : [Math.floor(b.x / PITCH), Math.floor(b.z / PITCH)]), week(b)])
    .filter(([, x, z]) => { const n = there.get(k(x, z)) ?? 0; there.set(k(x, z), n + 1); return n < 2; }).slice(0, 600);

  /* ---- the names that fall from the sky: the refs added last, joined to rows of 32 letters ---- */
  const sky = [];
  for (const { r } of newest) {
    const name = r.id.split(/[:/]/).pop().replace(/[^!-~]/g, ''), last = sky.length - 1;
    if (!name || name.length > 30) continue;
    if (last >= 0 && sky[last].length + name.length < 32) sky[last] += ` ${name}`; else if (sky.push(name) > 128) { sky.pop(); break; }
  }

  return {
    w: w * PITCH, d: d * PITCH, pitch: PITCH, refs: buildings.length, day: new Date(now).toISOString().slice(0, 10), buildings,
    fields: KEYS.map((key) => { const s = islands.get(key), h = heart.get(key); return { key, name: FIELDS[key][0], color: FIELDS[key][1], n: s.refs, x: h ? h.x * PITCH : 0, z: h ? h.z * PITCH : 0, r: h ? Math.round(h.r) : 0 }; }),
    town: { x: Math.min(...town.map((b) => b.x)) * PITCH, z: Math.min(...town.map((b) => b.z)) * PITCH, w: TOWN.w, d: TOWN.d },
    blocks: [...order.flatMap((s) => s.blocks.map((b) => [b.x, b.z, KEYS.indexOf(s.key)])), ...town.map((b) => [b.x, b.z, 12])],
    // empty lots with a tree on them, about one in three
    trees: order.flatMap((s) => s.blocks.flatMap((b) => Array.from({ length: LOTS * LOTS }, (_, i) => [i % LOTS, Math.floor(i / LOTS)]).filter((p) => !b.lots.has(k(...p)) && rnd() < 0.34).map(([x, z]) => [b.x * PITCH + 1 + x, b.z * PITCH + 1 + z]))),
    topics: Object.fromEntries([...new Set(buildings.map((b) => b.topic))].map((t) => [t, label.get(t) ?? t])),
    cranes: cranes.map((b) => b.i), beacons: rising.slice(0, 40).map((b) => [b.i, week(b)]), newest: newest.slice(0, 10).map((b) => b.i),
    lines, bridges, cars, sky,
  };
}

/** Eight bytes a building: x and z as 16 bit numbers, then height x 12, field, shape + 4 when it is lit, and a seed. */
export function pack(buildings) {
  const out = new DataView(new ArrayBuffer(buildings.length * 8));
  buildings.forEach((b, i) => {
    out.setUint16(i * 8, b.x, true); out.setUint16(i * 8 + 2, b.z, true);
    [Math.min(255, Math.round(b.height * 12)), KEYS.indexOf(b.field), b.shape + (b.lit ? 4 : 0), b.seed].forEach((v, j) => out.setUint8(i * 8 + 4 + j, v));
  });
  return new Uint8Array(out.buffer);
}
