// The life in the city. Nothing here follows a script: every car has five spiking neurons of its own (leaky, they add up
// what they hear and fire when they are full). It drives while GO fires, brakes while HALT fires, and turns where the
// first of LEFT, AHEAD and RIGHT has fired three times. Each car picks a place it wants to see, follows the scent of it
// through the streets, and learns from every street what it likes: the synapses that led to a good one grow.
// Below the neurons is a reflex that keeps it from a crash, as an animal has one. The people have two neurons each, to
// walk and to rest, the boats two for the rudder, and the birds only watch their neighbours.
// Only sums here, so node can test them. components/city/traffic.js builds the bodies, gl.js moves them with `poses`.
export const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // the ways a street can go. The next one is a turn to the right, the third a turn to the left
export const NEURONS = ['GO', 'HALT', 'LEFT', 'AHEAD', 'RIGHT'];
const GO = 0, HALT = 1, TURNS = [3, 0, 1]; // what LEFT, AHEAD and RIGHT add to the way a car goes
const LANE = 0.42, LONG = 0.92, WIDE = 0.42, ROOM = 1.17; // how far right of the middle a car keeps, its size, and the least from one to the next
const WAIT = 2.2, CLEAR = 2; // before and after the middle of a crossing: where a car waits, and where it has left it
export const TALK = 20; // two who met talk until this much is left of the 30 seconds before they may meet somebody again
const PATH = 0.9; // the middle of the pavement, from the middle of the street
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), short = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* ---- a way through a crossing, by the turn it takes (0 ahead, 1 right, 3 left) ---- */
const R = [0, 0.66, 0, 1.3], side = (t) => (t === 1 ? 1 : -1), before = (t) => (t ? WAIT - side(t) * LANE - R[t] : 1e9); // the radius of the turn, and how far it is straight on before it
const THROUGH = [0, 1, 2, 3].map((t) => (t ? before(t) + (Math.PI / 2) * R[t] + CLEAR - Math.abs(LANE + side(t) * R[t]) : WAIT + CLEAR));
/** `u` along it, for a car that comes with the heading `d`: { x, z, dx, dz } from the middle of the crossing. */
export function through(d, t, u) {
  const s = side(t), r = R[t], a = (u - before(t)) / (r || 1), [hx, hz] = DIR[d];
  const [f, g, c, n] = a <= 0 ? [u - WAIT, LANE, 1, 0] : a < Math.PI / 2 ? [r * Math.sin(a) - s * LANE - r, LANE + s * r * (1 - Math.cos(a)), Math.cos(a), s * Math.sin(a)] : [-s * LANE, LANE + s * r * (1 + a - Math.PI / 2), 0, s];
  return { x: hx * f - hz * g, z: hz * f + hx * g, dx: hx * c - hz * n, dz: hz * c + hx * n };
}
/** Whether the car `p` touches another one, or something half as long as `l` and half as wide as `w`, with `air` around each. */
export function touch(p, q, air = 0, l = LONG / 2, w = WIDE / 2) {
  const x = q.x - p.x, z = q.z - p.z, c = Math.abs(p.dx * q.dx + p.dz * q.dz), s = Math.abs(p.dx * q.dz - p.dz * q.dx);
  const over = (a, l, w, L, W) => Math.abs(x * a.dx + z * a.dz) < l + L * c + W * s + 2 * air && Math.abs(z * a.dx - x * a.dz) < w + W * c + L * s + 2 * air;
  return over(p, LONG / 2, WIDE / 2, l, w) && over(q, l, w, LONG / 2, WIDE / 2);
}
// CLASH[turn][how much further round the other one's heading is][its turn]: whether the two can not be inside together
const meets = (t, by, o) => { for (let u = 0; u < THROUGH[t]; u += 0.15) for (let w = 0; w < THROUGH[o]; w += 0.15) if (touch(through(0, t, u), through(by, o, w), 0.05)) return true; return false; };
const CLASH = [0, 1, 2, 3].map((t) => [0, 1, 2, 3].map((by) => [0, 1, 2, 3].map((o) => t !== 2 && o !== 2 && (!by || t === (by + o) % 4 || meets(t, by, o)))));

/* ---- the streets and the open water as nets of crossings ---- */
/** `to` holds for each of a crossing's four sides where it leads, or -1. */
function weave({ w, d, pitch, blocks, bridges, lines }) {
  const cols = w / pitch + 1, rows = d / pitch + 1, land = new Set(blocks.map(([x, z]) => z * cols + x)), dry = (x, z) => land.has(z * cols + x);
  const street = new Int16Array(cols * rows * 4).fill(-1), water = new Int16Array(cols * rows * 4).fill(-1), open = new Uint8Array(cols * rows).fill(1), rails = new Set();
  const join = (net, a, s, b) => { net[a * 4 + s] = b; net[b * 4 + ((s + 2) % 4)] = a; };
  for (const { loop } of lines) { const [x0, z0, x1, z1] = loop.map((v) => v / pitch); for (let x = x0; x < x1; x++) for (const z of [z0, z1]) rails.add((z * cols + x) * 4); for (let z = z0; z < z1; z++) for (const x of [x0, x1]) rails.add((z * cols + x) * 4 + 1); }
  for (const [x, z, s, n] of bridges) { const a = z * cols + x, on = s ? cols : 1; join(street, a, s, a + n * on); for (let i = 1; i < n; i++) open[a + i * on] = 0; }
  for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) {
    const n = z * cols + x; if (dry(x, z) || dry(x - 1, z) || dry(x, z - 1) || dry(x - 1, z - 1)) open[n] = 0;
    if (dry(x, z) || dry(x, z - 1)) join(street, n, 0, n + 1); if (dry(x, z) || dry(x - 1, z)) join(street, n, 1, n + cols);
  }
  for (let n = 0; n < cols * rows; n++) for (const [s, on] of [[0, 1], [1, cols]]) if (open[n] && open[n + on] && (s || n % cols < cols - 1) && !rails.has(n * 4 + s)) join(water, n, s, n + on); // no boat under rails that run along its way: their pillars stand there
  return { cols, street, water, X: (n) => (n % cols) * pitch, Z: (n) => Math.floor(n / cols) * pitch };
}
/** How far every crossing is from `goal`, in streets: the scent one follows to it. -1 where it can not be reached. */
function scent(net, goal) {
  const far = new Int16Array(net.length / 4).fill(-1), line = [goal]; far[goal] = 0;
  for (const n of line) for (let s = 0; s < 4; s++) { const m = net[n * 4 + s]; if (m >= 0 && far[m] < 0) { far[m] = far[n] + 1; line.push(m); } }
  return far;
}

/** Where a wagon is, `s` along a rectangle of rails: in the middle between a point `bend` ahead and one behind, so it cuts the corners. */
function along([x0, z0, x1, z1], s, bend) {
  const w = x1 - x0, d = z1 - z0, round = 2 * (w + d), point = (v) => { const p = ((v % round) + round) % round; return p < w ? [x0 + p, z0] : p < w + d ? [x1, z0 + p - w] : p < 2 * w + d ? [x1 - (p - w - d), z1] : [x0, z1 - (p - 2 * w - d)]; };
  const a = point(s - bend), b = point(s + bend), n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, dx: (b[0] - a[0]) / n, dz: (b[1] - a[1]) / n };
}

/** Neurons. `cool(dt)` starts a step, `fire(k, input)` feeds one of them and tells whether it fired; `heat` is how much each fired lately, `spark` a flash for each time. */
function tissue(count, random) {
  const full = new Float32Array(count), heat = new Float32Array(count), spark = new Float32Array(count); let leak = 0, hum = 0;
  return {
    heat, spark,
    cool(dt) { leak = 1 - Math.exp(-dt / 0.1); hum = 1.5 * Math.sqrt(dt); const slow = Math.exp(-dt / 0.28), fast = Math.exp(-dt / 0.06); for (let i = 0; i < count; i++) { heat[i] *= slow; spark[i] *= fast; } },
    fire(k, input) {
      const v = full[k] + (input - full[k]) * leak + (random() * 2 - 1) * hum; // it leaks, and is never quite still
      if (v < 1) { full[k] = Math.max(0, v); return false; } full[k] = 0; heat[k] += 0.25; spark[k] = 1; return true;
    },
  };
}

/** Brings the city to life: `people` of them, and all the rest as `plan` says. step(dt, seen, floor) moves it on: `seen` is
    the visitor in the streets ({ x, y, z, r }, in a car also half its length and width, l and w, and the way it points, dx
    and dz) or null, `floor(x, z)` how high the roofs are. */
export function life(plan, { people = 1400, random = Math.random } = {}) {
  const P = plan.pitch, { cols, street, water, X, Z } = weave(plan), sides = street.length, between = (a, b) => a + random() * (b - a), any = (list) => list[Math.floor(random() * list.length)];
  const long = (n, d) => Math.abs(X(street[n * 4 + d]) - X(n)) + Math.abs(Z(street[n * 4 + d]) - Z(n)), name = (n, d) => (d < 2 ? n * 4 + d : street[n * 4 + d] * 4 + d - 2); // a street has one name from both ends
  const town = new Set(); for (let z = 0; z <= plan.town.d; z++) for (let x = 0; x <= plan.town.w; x++) town.add((plan.town.z / P + z) * cols + plan.town.x / P + x);

  /* ---- cars ---- */
  const lanes = Array.from({ length: sides }, () => []), inside = Array.from({ length: sides / 4 }, () => []); // the cars on each lane, the first one first, and those that may be on a crossing
  const feet = new Uint8Array(sides), asks = new Float32Array(sides), claims = new Array(sides / 4).fill(null); // people on each zebra, how long somebody has waited at it, and the car that has waited long enough
  const isle = new Int16Array(sides / 4).fill(-1), homes = []; // the crossings of each island, bridges left out
  const bridged = new Set(plan.bridges.flatMap(([x, z, s]) => { const n = z * cols + x; return [n * 4 + s, street[n * 4 + s] * 4 + s + 2]; }));
  for (let n = 0; n < isle.length; n++) if (isle[n] < 0 && [0, 1, 2, 3].some((s) => street[n * 4 + s] >= 0)) { const line = [n]; isle[n] = homes.length; for (const a of line) for (let s = 0; s < 4; s++) { const b = street[a * 4 + s]; if (b >= 0 && isle[b] < 0 && !bridged.has(a * 4 + s)) { isle[b] = homes.length; line.push(b); } } homes.push(line); }

  const cars = [];
  for (const [ref, bx, bz, stars] of plan.cars) for (let k = 0; k < 24; k++) { // somewhere around its own block, where there is room
    const n = (bz + (k & 1)) * cols + bx + ((k >> 1) & 1) + (k > 11 ? Math.round(between(-2, 2)) + cols * Math.round(between(-2, 2)) : 0), d = Math.floor(random() * 4), s = between(CLEAR, 6); if (!(street[n * 4 + d] >= 0)) continue;
    const lane = lanes[n * 4 + d]; if (lane.some((o) => Math.abs(o.s - s) < ROOM + 0.1)) continue;
    const car = { kind: 'car', ref, stars, n, d, s, u: -1, v: 1, turn: -1, pass: false, wait: 0, rest: 0, stay: 0, time: 0, lean: 0, tally: [0, 0, 0], past: [], felt: null, mood: 0.6, taste: [between(0.35, 0.8), between(0.1, 0.5), between(-0.6, -0.1)], haste: 2 + 0.5 * Math.log10(stars + 1), home: isle[n], goal: null, x: 0, z: 0, dx: 1, dz: 0 };
    lane.push(car); lane.sort((a, b) => b.s - a.s); cars.push(car); break;
  }
  const mind = tissue(cars.length * NEURONS.length, random), { heat, spark } = mind;

  /** Something new to want: mostly on its own island, now and then on another one. */
  const wish = (c) => { c.goal = any(random() < 0.92 ? homes[c.home] : any(homes)); c.scent = scent(street, c.goal); c.to = [X(c.goal), Z(c.goal)]; };
  function place(c) {
    const { n, d } = c, [hx, hz] = DIR[d], b = street[n * 4 + d];
    if (c.u >= 0) { const p = through(d, c.turn, c.u); c.x = X(b) + p.x; c.z = Z(b) + p.z; c.dx = p.dx; c.dz = p.dz; return; }
    const off = LANE + c.lean * clamp(Math.min(c.s - CLEAR, long(n, d) - WAIT - c.s), 0, 1); // it leans to where it wants to go
    c.x = X(n) + hx * c.s - hz * off; c.z = Z(n) + hz * c.s + hx * off; c.dx = hx; c.dz = hz;
  }
  /** Whether a car may enter the crossing before it: nobody in its way, nobody on the zebras, and room behind it. */
  function may(c, b, out) {
    const last = lanes[b * 4 + out].at(-1), zebras = [b * 4 + ((c.d + 2) % 4), b * 4 + out], clash = (o) => CLASH[c.turn][(o.d - c.d + 4) % 4][o.turn];
    c.full = last && last.s < CLEAR + ROOM + 0.13;
    return !c.full && !inside[b].some(clash) && zebras.every((z) => !feet[z] && (asks[z] < 2.5 || claims[b] === c)) && !(claims[b] && claims[b] !== c && clash(claims[b]));
  }
  /** How far a car can go on its way, round the bend too, before it meets the visitor or somebody off the pavement. */
  function sees(c, v) {
    if (!v || v.y > 1.3 || Math.abs(v.x - c.x) + Math.abs(v.z - c.z) > 8) return 9;
    const b = street[c.n * 4 + c.d], u = c.u < 0 ? c.s - long(c.n, c.d) + WAIT : c.u, { l = v.r, w = v.r, dx = 1, dz = 0 } = v, to = { x: v.x - X(b), z: v.z - Z(b), dx, dz }, meets = (f) => touch(through(c.d, Math.max(0, c.turn), u + f), to, v.l ? 0.1 : 0.03, l, w);
    if ((v.x - c.x) * c.dx + (v.z - c.z) * c.dz < 0 && meets(0)) return 9; // close behind it: away
    for (let f = 0; f < 6; f += 0.2) if (meets(f)) return f - 0.25;
    return 9;
  }

  function drive(c, i, dt, seen) {
    const k = i * NEURONS.length, { n, d } = c, b = street[n * 4 + d], line = lanes[n * 4 + d], stop = long(n, d) - WAIT, first = c.u < 0 && line[0] === c;
    // how far it is free ahead
    let gap = sees(c, seen); for (const p of strays) gap = Math.min(gap, sees(c, p)); c.time += dt;
    if (c.u >= 0) { const last = lanes[b * 4 + ((d + c.turn) % 4)].at(-1); if (last) gap = Math.min(gap, THROUGH[c.turn] - c.u + last.s - CLEAR - ROOM); }
    else if (!first) gap = Math.min(gap, line[line.indexOf(c) - 1].s - c.s - ROOM);
    else if (!c.pass) { const o = inside[b].find((o) => o.u >= 0 && o.n === n && o.d === d); gap = Math.min(gap, stop - c.s, o ? stop - c.s + o.u - ROOM : 9); }

    // think: what is near and comes nearer makes HALT fire, like the neuron with which a locust sees it is about to hit something
    if (c.rest && c.u < 0 && c.s > 4.2) { c.stay = c.rest; c.rest = 0; } const rests = (c.stay = Math.max(0, c.stay - dt)) > 0; // it has come where it wanted to be, and stays a moment
    mind.fire(k + GO, rests ? 0 : 0.8 + 1.3 * clamp(gap / 2.5, 0, 1) - heat[k + HALT]);
    mind.fire(k + HALT, rests ? 2 : (1.2 * c.v) / Math.max(gap, 0.05) + (gap < 0.3 ? 1.5 : 0));
    if (c.turn >= 0) mind.fire(k + 2 + TURNS.indexOf(c.turn), 1.6); // it keeps in mind what it wants
    else for (const [j, t] of TURNS.entries()) {
      const out = (d + t) % 4, m = street[b * 4 + out]; if (m < 0) continue;
      const felt = [Math.sign(c.scent[b] - c.scent[m]), c.past.includes(name(b, out)) ? 0 : 1, lanes[b * 4 + out].length / 4]; // nearer to what it wants, new to it, crowded
      const input = 1.05 + 0.25 * c.time + felt.reduce((s, x, f) => s + x * c.taste[f], 0) - 0.6 * (heat[k + 2] + heat[k + 3] + heat[k + 4] - heat[k + 2 + j]); // the longer it takes, the louder all three. They hold each other back
      if (mind.fire(k + 2 + j, input) && ++c.tally[j] > 2) { c.turn = t; c.felt = felt; break; }
    }
    if (first && !c.pass && c.turn >= 0 && stop - c.s < 1.2 + c.v * 0.45) {
      if (may(c, b, (d + c.turn) % 4)) { c.pass = true; c.wait = 0; inside[b].push(c); if (claims[b] === c) claims[b] = null; }
      else if ((c.wait += dt) > 3) {
        if (c.full) { c.past.push(name(b, (d + c.turn) % 4)); c.turn = -1; c.tally.fill(0); c.wait = 0; if (claims[b] === c) claims[b] = null; } // no room there: it thinks again
        else if (c.wait > 4) claims[b] ??= c;
      }
    }

    // act, and never faster than the reflex allows
    const bend = c.turn > 0 ? before(c.turn) + (c.u < 0 ? stop - c.s : -c.u) : 1e9, round = c.turn === 1 ? 1.6 : 2.1; // how far to the turn
    c.v = Math.max(0, c.v + clamp(c.haste * Math.min(1, heat[k + GO]) - c.v, -2.5 * dt, 2 * dt) - 4 * Math.min(1.2, heat[k + HALT]) * dt);
    c.v = Math.min(c.v, Math.sqrt(10 * Math.max(0, gap)), bend > -(Math.PI / 2) * R[Math.max(0, c.turn)] ? Math.sqrt(round ** 2 + 6 * Math.max(0, bend)) : 9);
    const go = Math.min(c.v * dt, Math.max(0, gap)); c.lean += (0.05 * clamp(heat[k + 4] - heat[k + 2], -1, 1) - c.lean) * (1 - Math.exp(-dt * 2));
    if (c.u < 0) { c.s += go; if (c.s >= stop && c.pass) { line.shift(); c.u = c.s - stop; } } else if ((c.u += go) >= THROUGH[c.turn]) arrive(c, b);
    place(c);
  }
  /** Out of the crossing and into the next street: what the last one was like changes what it likes. */
  function arrive(c, b) {
    inside[b].splice(inside[b].indexOf(c), 1); const there = b === c.goal, good = clamp((long(c.n, c.d) / c.time / c.haste) * 1.2, 0, 1) + (there ? 0.5 : 0);
    c.taste = c.taste.map((w, f) => clamp(w + 0.15 * (good - c.mood) * c.felt[f], [0.2, 0.05, -0.9][f], [1, 0.8, 0][f])); c.mood += (good - c.mood) * 0.2;
    c.past = [...c.past.slice(-9), name(c.n, c.d)]; c.d = (c.d + c.turn) % 4; c.s = CLEAR + c.u - THROUGH[c.turn]; c.n = b; c.u = c.turn = -1; c.pass = false; c.tally.fill(0); c.time = 0; lanes[b * 4 + c.d].push(c);
    if (there) { c.rest = between(1.5, 4); wish(c); }
  }

  /* ---- people. Every arm of a crossing has a zebra, and every zebra two ends: `side` 1 is right of the way the arm goes, -1 left ---- */
  const end = (n, d, s) => [X(n) + DIR[d][0] * 1.3 - DIR[d][1] * s * PATH, Z(n) + DIR[d][1] * 1.3 + DIR[d][0] * s * PATH], turn = (n, d, e) => [X(n) + (DIR[d][0] + DIR[e][0]) * PATH, Z(n) + (DIR[d][1] + DIR[e][1]) * PATH];
  /** The three ways on from the end of a zebra: along the street, across it, or round the corner. */
  function ways(n, d, s) {
    const m = street[n * 4 + d], round = { points: [end(n, d, s)], n, side: -s, how: 2 }; let a = d, e = (d + 4 + s) % 4;
    for (; ; a = e, e = (e + 4 + s) % 4) { round.points.push(turn(n, a, e)); if (street[n * 4 + e] >= 0) break; } // past a side where no street goes
    round.points.push(end(n, e, -s)); round.d = e;
    return [{ points: [end(n, d, s), end(m, (d + 2) % 4, -s)], n: m, d: (d + 2) % 4, side: -s, how: 0, key: name(n, d) * 2 + ((d < 2) === (s > 0) ? 1 : 0) }, { points: [end(n, d, s), end(n, d, -s)], n, d, side: -s, how: 1, zebra: n * 4 + d }, round];
  }
  const strays = [], rush = [0, 0]; let spot = null; // people who step off the pavement, and how fast the visitor moves, from where they were before
  const walks = new Map(), arms = []; for (let i = 0; i < sides; i++) if (street[i] >= 0) arms.push(i); // who walks on each side of a street, and all the ways there are
  const streets = arms.filter((i) => town.has(i >> 2) && town.has(street[i]));
  const start = (kind, more) => {
    const i = any(more.town ? streets : arms), way = ways(i >> 2, i & 3, random() < 0.5 ? 1 : -1)[0], p = { kind, way, leg: 0, u: between(0, long(i >> 2, i & 3) - 2.6), yaw: 0, look: null, v: 0, pace: 1, rests: false, step: random() * 9, tired: random(), wait: 0, shy: random(), met: 0, stride: between(0.24, 0.44), hop: 0, lift: 0, x: 0, y: 0.3, z: 0, r: 0.07, dx: 1, dz: 0, ...more };
    const [a, b] = way.points, l = Math.hypot(b[0] - a[0], b[1] - a[1]); p.x = a[0] + ((b[0] - a[0]) / l) * p.u; p.z = a[1] + ((b[1] - a[1]) / l) * p.u; p.yaw = Math.atan2(b[1] - a[1], b[0] - a[0]); p.dx = Math.cos(p.yaw); p.dz = Math.sin(p.yaw); on(p); return p;
  };
  const on = (p) => { if (p.way.key !== undefined) { if (!walks.has(p.way.key)) walks.set(p.way.key, []); walks.get(p.way.key).push(p); } };
  const rabbit = start('rabbit', { town: true, stride: 1.1 }), red = start('person', { town: true, stride: 0.4, shy: 0 });
  const folk = [rabbit, red, ...Array.from({ length: people }, (_, i) => start('walker', { town: i < 120 }))], will = tissue(folk.length * 2, random);

  /** The way to a place on a pavement, for the rabbit: how far each end of a zebra in the town is from it. */
  function trail(way, u) {
    const far = new Map(), id = (n, d, s) => (n * 4 + d) * 2 + (s > 0), length = (w) => w.points.slice(1).reduce((l, b, i) => l + Math.hypot(b[0] - w.points[i][0], b[1] - w.points[i][1]), 0), back = ways(way.n, way.d, way.side)[0], line = [[way.n, way.d, way.side, length(way) - u], [back.n, back.d, back.side, u]];
    while (line.length) { line.sort((a, b) => b[3] - a[3]); const [n, d, s, l] = line.pop(); if (far.has(id(n, d, s))) continue; far.set(id(n, d, s), l); for (const w of ways(n, d, s)) if (town.has(w.n)) line.push([w.n, w.d, w.side, l + length(w)]); }
    return (w) => far.get(id(w.n, w.d, w.side)) ?? 1e9;
  }
  /** Sends the rabbit to the pavement in front of the town's first plot. */
  const call = () => { const way = ways((plan.town.z / P + 1) * cols + plan.town.x / P, 0, -1)[0], u = P / 2 - 1.3; rabbit.goal = { key: way.key, x: way.points[0][0] + u, z: way.points[0][1], left: trail(way, u) }; rabbit.sits = false; };

  function walk(p, i, dt, seen) {
    const { way } = p, a = way.points[p.leg], b = way.points[p.leg + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), hx = (b[0] - a[0]) / l, hz = (b[1] - a[1]) / l, k = i * 2, { heat } = will;
    // two neurons that hold each other back: the longer one walks, the louder the wish to rest
    const sx = seen ? seen.x - p.x : 9, sz = seen ? seen.z - p.z : 9, near = seen && seen.y < 1.5 && sx * sx + sz * sz < 1.4, stares = near && p.shy < 0.5 && Math.hypot(...rush) < 3;
    if (way.key !== undefined && p.met <= 0 && p.shy < 0.4 && !p.goal) for (const o of walks.get(way.key)) if (o !== p && o.way.n !== way.n && o.met <= 0 && Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 0.42) { for (const [q, w] of [[p, o], [o, p]]) { q.look = w; q.met = 30; q.tired = 1.4; } break; } // two who meet, and stop to talk
    if (p.met > 0) p.met -= dt; const talks = p.met > TALK, busy = p.goal || way.zebra !== undefined && p.u > 0;
    will.fire(k + 1, busy ? 0 : 0.5 + p.tired * 0.7 + heat[k + 1] + (stares || talks ? 0.9 : 0)); will.fire(k, p.sits ? 0 : 1.9 - 3.2 * heat[k + 1]);
    const awake = Math.min(1, heat[k] * 1.3); p.rests = awake < (p.rests ? 0.8 : 0.35); p.pace += (!p.rests - p.pace) * (1 - Math.exp(-dt * 5)); p.tired = clamp(p.tired + (awake > 0.5 ? 0.015 : -0.1) * dt, 0, 1.4); if (awake > 0.6 && !talks) p.look = null;
    let v = p.sits ? 0 : p.stride * p.pace * (p.goal ? clamp((p.goal.left(way) + l - p.u) / 6, 2.4, 8) / p.stride : way.zebra !== undefined ? 1.7 : 1);
    if (p.flees) v = 0;
    if (way.zebra !== undefined && p.u === 0) { // at the kerb: only when no car is on its way over it
      const n = way.zebra >> 2, d = way.zebra & 3, o = claims[n]; if (o && ((o.d + 2) % 4 === d || (o.d + o.turn) % 4 === d) || inside[n].some((c) => (c.d + c.turn) % 4 === d || (c.d + 2) % 4 === d && c.u < 1.6)) { asks[way.zebra] = Math.max(asks[way.zebra], p.wait += dt * (p.goal ? 9 : 1)); v = 0; }
      else if (v > 0.1) { feet[way.zebra]++; p.wait = 0; } else v = 0;
    }
    p.u += v * dt; p.v = v; p.step += v * dt * (p.kind === 'rabbit' ? 0 : 21);
    if (p.goal && way.key === p.goal.key && Math.abs(p.goal.x - (a[0] + hx * p.u)) + Math.abs(p.goal.z - (a[1] + hz * p.u)) < 0.12 + v * dt) { p.sits = true; p.goal = null; }
    if (p.u >= l) {
      p.u -= l;
      if (++p.leg === way.points.length - 1) { // the end of this way: choose the next
        p.leg = 0; if (way.key !== undefined) { const list = walks.get(way.key); list.splice(list.indexOf(p), 1); } if (way.zebra !== undefined) feet[way.zebra]--;
        const next = ways(way.n, way.d, way.side).filter((w) => w.how !== way.how && (!p.town || p.kind === 'walker' || town.has(w.n))), like = (w) => (p.goal ? w.key === p.goal.key ? 1e9 : -p.goal.left(w) - Math.hypot(w.points[0][0] - w.points.at(-1)[0], w.points[0][1] - w.points.at(-1)[1]) : random() + [0.5, 0, 0.2][w.how]);
        p.way = next.map((w) => [like(w), w]).reduce((a, b) => (b[0] > a[0] ? b : a))[1]; if (p.way.zebra !== undefined) p.u = 0; on(p);
      }
    }
    // the body follows, a little to the right of the middle, and turns to what it looks at
    const keep = p.kind === 'walker' ? 0.065 : 0; let x = a[0] + hx * p.u - hz * keep, z = a[1] + hz * p.u + hx * keep, hurry = p.goal; p.flees = false;
    if (seen && seen.y < 1.5) { // out of the visitor's way before it comes, on a pavement to the side where there is room
      const t = clamp(((x - seen.x) * rush[0] + (z - seen.z) * rush[1]) / (rush[0] ** 2 + rush[1] ** 2 + 0.01), 0, 0.5), X = x - seen.x - rush[0] * t, Z = z - seen.z - rush[1] * t, far = Math.hypot(X, Z), room = seen.r + 0.14;
      if (far < room + 0.4) {
        hurry = true; p.flees = Math.hypot(...rush) > 3; if (way.key === undefined) { const s = Math.max(0, room / (far || 1) - 1); x += X * s; z += Z * s; }
        else { const qx = -DIR[way.d][1] * way.side, qz = DIR[way.d][0] * way.side, g = -X * qx - Z * qz, s = g < -0.2 ? clamp(g + room, 0, 0.1) : Math.min(0, g - room); x += qx * s; z += qz * s; if (s < -0.1) strays.push(p); }
      }
    }
    const ease = 1 - Math.exp(-dt * (hurry ? 16 : 8)), o = p.look ?? (stares && awake < 0.5 || p.sits ? seen : null), to = o ? Math.atan2(o.z - p.z, o.x - p.x) : Math.atan2(hz, hx) + (awake < 0.4 ? Math.sin(p.step + p.tired * 9) * 0.9 : 0);
    p.x += (x - p.x) * ease; p.z += (z - p.z) * ease;
    p.yaw += short(to - p.yaw) * (1 - Math.exp(-dt * (p.goal ? 12 : 6))); p.dx = Math.cos(p.yaw); p.dz = Math.sin(p.yaw);
    if (p.kind === 'rabbit') { p.hop = v > 0.05 || p.hop % 1 > 0.05 ? (p.hop + dt * (2.4 + v * 0.25)) % 1 : 0; p.lift = Math.sin(p.hop * Math.PI) * 0.1; }
  }

  /* ---- trains keep to their rails, and stop where the two islands of their line are ---- */
  const most = Math.max(1, ...plan.lines.map((l) => l.refs)), trains = plan.lines.flatMap((line) => {
    const [x0, z0, x1, z1] = line.loop, w = x1 - x0, d = z1 - z0, round = 2 * (w + d), count = clamp(1 + Math.round((line.refs / most) * 2), 1, Math.floor(round / 30)); // more shared refs, more trains
    const halts = [line.a, line.b].map((key) => { const f = plan.fields.find((f) => f.key === key); return (f.z === z0 ? (f.x === x0 ? round : w) : f.x === x1 ? w + d : 2 * w + d) - 2; }); // just before the two corners where they lie
    return Array.from({ length: count }, (_, k) => ({ kind: 'train', line, round, halts, s: ((k + 0.3) / count) * round, v: 6, rest: 0, last: -1, x: 0, z: 0, dx: 1, dz: 0, cars: Array.from({ length: 5 }, () => ({})) }));
  });
  function roll(t, dt) {
    let gap = 99; for (const o of trains) if (o !== t && o.line === t.line) gap = Math.min(gap, ((o.s - t.s + 2 * t.round) % t.round) - 17);
    for (const [k, at] of t.halts.entries()) { const left = (at - t.s + 2 * t.round) % t.round; if (t.last !== k && left < 24) { gap = Math.min(gap, left); if (left < 0.15) { t.last = k; t.rest = between(2, 5); } } }
    if (t.rest > 0) { t.rest -= dt; t.v = 0; } else { t.v = Math.min(t.v + 1.6 * dt, 6.5, Math.sqrt(4 * Math.max(0, gap))); t.s = (t.s + Math.min(t.v * dt, Math.max(0, gap))) % t.round; }
    for (const [k, c] of t.cars.entries()) Object.assign(c, along(t.line.loop, t.s - k * 2.75, 1.4)); Object.assign(t, { x: t.cars[0].x, z: t.cars[0].z, dx: t.cars[0].dx, dz: t.cars[0].dz });
  }

  /* ---- boats go where the water is open: to the quay of the town and out again. Two neurons turn the rudder ---- */
  const quay = Array.from({ length: plan.town.w + 2 }, (_, i) => (plan.town.z / P + plan.town.d + 1) * cols + plan.town.x / P - 1 + i).filter((n) => water[n * 4] >= 0 || water[n * 4 + 2] >= 0), sail = quay.length ? scent(water, quay[0]) : [], wide = [...sail.keys()].filter((n) => sail[n] >= 0);
  const boats = (wide.length ? plan.newest : []).map((ref, i) => { const n = i < 3 ? quay[(i * 2) % quay.length] : any(wide); return { kind: 'boat', ref, n, near: n, home: quay[(i * 2) % quay.length], out: i < 3, x: X(n), z: Z(n), yaw: between(-3, 3), v: 1, turn: 0, rest: 0, tilt: 0, dx: 1, dz: 0 }; }), helm = tissue(boats.length * 2, random);
  function steer(o, i, dt) {
    const aim = Math.atan2(Z(o.near) - o.z, X(o.near) - o.x), off = short(aim - o.yaw), { heat } = helm; let left = 0.75 - off * 1.6, right = 0.75 + off * 1.6, slow = 1;
    for (const q of boats) if (q !== o) { const x = q.x - o.x, z = q.z - o.z, f = x * o.dx + z * o.dz, g = z * o.dx - x * o.dz; if (f > -1 && f < 9 && Math.abs(g) < 3) { if (g > -0.4) left += 1.2; else right += 1.2; if (f < 5) slow = 0.35; } } // another one ahead: to its other side
    helm.fire(i * 2, left); helm.fire(i * 2 + 1, right);
    o.turn += (clamp(heat[i * 2 + 1] - heat[i * 2], -1, 1) * 0.6 - o.turn) * (1 - Math.exp(-dt * 1.5)); if (o.rest > 0) o.rest -= dt; o.v += ((o.rest > 0 ? 0 : 1.7 * slow * (1 - 0.4 * Math.min(1, Math.abs(off)))) - o.v) * (1 - Math.exp(-dt * 0.8));
    o.yaw += o.turn * dt * Math.min(1, o.v * 1.5); o.dx = Math.cos(o.yaw); o.dz = Math.sin(o.yaw); o.x += o.dx * o.v * dt; o.z += o.dz * o.v * dt; o.tilt = o.turn * 0.16;
    if (Math.hypot(X(o.near) - o.x, Z(o.near) - o.z) > 2.6) return;
    if (o.near === o.goal) { o.out = !o.out; if (o.out) o.rest = between(5, 12); o.goal = undefined; } if (o.goal === undefined) { o.goal = o.out ? any(wide) : o.home; o.scent = scent(water, o.goal); }
    const next = [0, 1, 2, 3].map((s) => water[o.near * 4 + s]).filter((m) => m >= 0 && o.scent[m] < o.scent[o.near]); if (next.length) o.near = any(next);
  }

  /* ---- birds: each keeps near the others, not too near, and flies where they fly ---- */
  const nests = [[plan.town.x + 18, plan.town.z + 4], ...[...plan.fields].sort((a, b) => b.n - a.n).slice(0, 4).map((f) => [f.x, f.z + f.r])];
  const flocks = nests.map(([x, z], f) => ({ x, z, to: [x, 15, z], birds: Array.from({ length: 9 }, () => ({ x: x + between(-4, 4), y: 14 + between(-2, 2), z: z + between(-4, 4), vx: between(-3, 3), vy: 0, vz: between(-3, 3), beat: random() * 6, roll: 0, dx: 1, dz: 0 })), f }));
  function fly({ x, z, to, birds }, dt, floor) {
    const n = birds.length, mid = ['x', 'y', 'z', 'vx', 'vy', 'vz'].map((k) => birds.reduce((s, b) => s + b[k], 0) / n);
    if (Math.hypot(mid[0] - to[0], mid[2] - to[2]) < 5) { const a = random() * 6.3, r = between(8, 34); to.splice(0, 3, clamp(x + Math.cos(a) * r, 0, plan.w), between(9, 19), clamp(z + Math.sin(a) * r, 0, plan.d)); }
    for (const b of birds) {
      const pull = (i, k) => (mid[i] - b[k]) * 0.5 + (mid[i + 3] - b[`v${k}`]) * 0.7 + clamp(to[i] - b[k], -12, 12) * 0.22 + between(-3, 3); let ax = pull(0, 'x'), ay = pull(1, 'y'), az = pull(2, 'z');
      for (const o of birds) if (o !== b) { const X = b.x - o.x, Y = b.y - o.y, Z = b.z - o.z, d = X * X + Y * Y + Z * Z; if (d < 2.6) { const k = 5 / (d + 0.3); ax += X * k; ay += Y * k; az += Z * k; } }
      if (Math.max(floor(b.x + b.vx * 0.5, b.z + b.vz * 0.5), floor(b.x + b.vx, b.z + b.vz)) > b.y - 1.5) ay += 16; // a tower ahead: over it
      const was = Math.atan2(b.vz, b.vx); b.vx += ax * dt; b.vy = clamp(b.vy + (ay - b.vy) * dt, -2.5, 4); b.vz += az * dt; const v = Math.hypot(b.vx, b.vz) || 1, k = clamp(v, 3, 5.5) / v; b.vx *= k; b.vz *= k;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.dx = b.vx / (v * k); b.dz = b.vz / (v * k); b.roll += (clamp(short(Math.atan2(b.vz, b.vx) - was) / Math.max(dt, 1e-3), -1, 1) * 0.6 - b.roll) * (1 - Math.exp(-dt * 4)); b.beat += dt * clamp(5 + b.vy * 5, 1.5, 14);
    }
  }

  /* ---- all of them as numbers for the shader, eight each: x, y, z and what it does; the way it heads, its roll, its lamps ---- */
  const wagons = trains.flatMap((t) => t.cars), birds = flocks.flatMap((f) => f.birds), walkers = folk.slice(2), first = { cars: 0, wagons: cars.length }; first.boats = first.wagons + wagons.length; first.birds = first.boats + boats.length; first.folk = first.birds + birds.length;
  const poses = new Float32Array(Math.ceil((first.folk + walkers.length) / 64) * 512);
  const put = (i, x, y, z, does, dx, dz, roll, lamps) => { i *= 8; poses[i] = x; poses[i + 1] = y; poses[i + 2] = z; poses[i + 3] = does; poses[i + 4] = dx; poses[i + 5] = dz; poses[i + 6] = roll; poses[i + 7] = lamps; };
  function write() {
    for (const [i, c] of cars.entries()) { const k = i * NEURONS.length; let dots = 0; for (let j = 4; j >= 0; j--) dots = dots * 16 + Math.floor(spark[k + j] * 15); put(i, c.x, 0, c.z, dots, c.dx, c.dz, 0, (heat[k + HALT] > 0.3 || c.v < 0.05 ? 1 : 0) + (c.stay ? 6 : c.turn === 3 ? 2 : c.turn === 1 ? 4 : 0)); } // 1 brakes, 2 left, 4 right
    for (const [i, c] of wagons.entries()) put(first.wagons + i, c.x, 0, c.z, 0, c.dx, c.dz, 0, 0);
    for (const [i, o] of boats.entries()) put(first.boats + i, o.x, 0, o.z, 0, o.dx, o.dz, o.tilt, 0);
    for (const [i, b] of birds.entries()) put(first.birds + i, b.x, b.y, b.z, b.beat, b.dx, b.dz, b.roll, 0);
    for (const [i, p] of walkers.entries()) put(first.folk + i, p.x, 0, p.z, p.step, p.dx, p.dz, 0, Math.min(1, p.v * 6));
  }
  function step(dt, seen = null, floor = () => 0) {
    mind.cool(dt); will.cool(dt); helm.cool(dt); asks.fill(0); strays.length = 0;
    rush[0] = seen && spot && dt ? (seen.x - spot[0]) / dt : 0; rush[1] = seen && spot && dt ? (seen.z - spot[1]) / dt : 0; spot = seen && [seen.x, seen.z];
    for (const [i, p] of folk.entries()) walk(p, i, dt, seen); for (const [i, c] of cars.entries()) drive(c, i, dt, seen);
    for (const t of trains) roll(t, dt); for (const [i, o] of boats.entries()) steer(o, i, dt); for (const f of flocks) fly(f, dt, floor); write();
  }
  for (const c of cars) { wish(c); place(c); } step(0);
  return { cars, trains, boats, birds, folk, rabbit, red, poses, first, spark, step, call };
}
