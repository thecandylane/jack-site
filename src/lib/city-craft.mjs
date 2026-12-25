// What a visitor can steer through the city: a helicopter, a jet, a car, or their own two feet. Only sums here, so node
// can test them; components/city/town.js holds the models and engine.js the camera.
//
// One of them is { kind, x, y, z, yaw, v, side, vy, turn, roll, nose }. Yaw 0 looks along -z and grows to the right.
// The keys come as k(name), 0 or 1: f b forward and back, l r the letters and L R the arrows to the sides, u d, run, and
// more less for the speed of the jet, which keeps what one sets (`pace`).
// A car has no use for going up, so u is its handbrake: in a turn it lets go of the road and slides.
// `world` is { w, d, floor(x, z) }: how high the roof or the ground is there.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const PULL = 13, ROOF = 250, SEA = 90; // gravity, how high one can fly, and how far out
export const JET = [12, 200]; // its slowest and its fastest

// r: half its width for the walls. For the camera: how far back and how high it sits, how far down it looks, how fast it comes round.
export const CRAFT = {
  helicopter: { r: 0.5, back: 6.5, up: 0.9, tilt: -0.26, ease: 3.5, lean: 0.12 },
  jet: { r: 0.5, back: 8, up: 0.9, tilt: -0.16, ease: 4, lean: 0.4 },
  car: { r: 0.3, back: 4.2, up: 0.55, tilt: -0.24, ease: 4.5, lean: 0 },
  foot: { r: 0.14, back: 0, up: 0.36 },
};

/** Moves `s` on by `dt` seconds. True while anything of it still moves. */
export function step(s, k, dt, world) {
  const { r } = CRAFT[s.kind], near = (was, to, rate) => was + (to - was) * (1 - Math.exp(-dt * rate));
  const on = k('f') - k('b'), side = k('r') - k('l'), arrows = k('R') - k('L'), up = k('u') - k('d'), fast = k('run'), round = clamp(side + arrows, -1, 1);
  const highest = (x, z) => Math.max(world.floor(x - r, z - r), world.floor(x + r, z - r), world.floor(x - r, z + r), world.floor(x + r, z + r));
  let along = 0; // how much of the speed goes over the ground

  if (s.kind === 'foot') {
    const speed = (fast ? 5 : 2.2) * (on && side ? Math.SQRT1_2 : 1);
    s.yaw += arrows * 2.2 * dt; s.v = near(s.v, on * speed, 12); s.side = near(s.side, side * speed, 12); along = 1;
  } else if (s.kind === 'car') {
    const slides = k('u') && s.v > 2.5 && s.y <= highest(s.x, s.z) + 0.01, slip = Math.atan2(-s.side, Math.max(s.v, 0.1)); // slip: how far it points into the turn, away from where it goes
    s.v = near(s.v, on > 0 ? (fast ? 17 : 9) : on * 4, slides ? 0.5 : on * s.v < 0 ? 5 : on ? 1.5 : 1.1);
    s.turn = near(s.turn, slides ? round * 3.2 - slip * 3 : round * 2.6 * clamp(s.v / 3, -1, 1), slides ? 6 : 9); const d = s.turn * dt; s.yaw += d;
    if (slides || Math.abs(s.side) > 0.05) { // the car turns, its speed does not: what the tyres then stop sideways drives it on, by half
      const v = s.v * Math.cos(d) + s.side * Math.sin(d), across = s.side * Math.cos(d) - s.v * Math.sin(d); s.side = near(across, 0, slides ? 1.5 : 4); s.v = v + (Math.abs(across) - Math.abs(s.side)) * 0.5;
    } else s.side = 0;
    s.roll = s.side * 0.02 - s.turn * 0.04; along = 1;
  } else if (s.kind === 'helicopter') {
    s.v = near(s.v, on > 0 ? (fast ? 38 : 20) : on * 9, 1.5); s.turn = near(s.turn, round * 1.7, 5); s.yaw += s.turn * dt;
    s.vy = near(s.vy, up * (fast ? 20 : 11), 3); s.nose = -s.v * 0.013; s.roll = s.turn * (0.08 + Math.abs(s.v) * 0.012); along = 1;
  } else { // the jet: it never stands still, climbs over what lies ahead, and turns back before it leaves the chart
    const sea = SEA + Math.max(0, s.v - 50) * 0.8, /* the faster, the more room it needs */ out = s.x < -sea || s.z < -sea || s.x > world.w + sea || s.z > world.d + sea, home = Math.atan2(world.w / 2 - s.x, s.z - world.d / 2) - s.yaw, way = Math.atan2(Math.sin(home), Math.cos(home));
    s.pace = clamp((s.pace ?? s.v) * Math.exp(clamp(k('more') + fast - k('less'), -1, 1) * dt), ...JET); s.v = near(s.v, out ? Math.min(s.pace, 110) : s.pace, out ? 4 : 2);
    s.turn = near(s.turn, out && Math.abs(way) > 0.6 ? Math.sign(way) * 1.6 : round * 1.15, 3); s.yaw += s.turn * dt; s.roll = s.turn * 0.85;
    let climb = clamp(on + up, -1, 1) * 0.6;
    for (let t = 0.15; t < 1.4; t += Math.min(0.05, 2 / s.v)) climb = Math.max(climb, Math.atan2(highest(s.x + Math.sin(s.yaw) * s.v * t, s.z - Math.cos(s.yaw) * s.v * t) + 2.5 - s.y, s.v * t));
    if (s.y > ROOF - 20) climb = Math.min(climb, (ROOF - s.y) / 40);
    s.nose = near(s.nose, clamp(climb, -0.7, 1.2), climb > s.nose && climb > 0.61 ? 9 : 2.6); s.vy = Math.sin(s.nose) * s.v; along = Math.cos(s.nose);
  }

  // over the ground: along a wall one slides. Something that drove into the visitor holds nobody and lifts nobody
  const gx = (Math.sin(s.yaw) * s.v * along + Math.cos(s.yaw) * s.side) * dt, gz = (-Math.cos(s.yaw) * s.v * along + Math.sin(s.yaw) * s.side) * dt, lift = s.kind === 'jet' ? 1e3 : 0.16, most = Math.max(s.y + lift, highest(s.x, s.z));
  const end = SEA * (s.kind === 'jet' ? 5 : 2), x = clamp(s.x + gx, -end, world.w + end), z = clamp(s.z + gz, -end, world.d + end), openX = highest(x, s.z) <= most, openZ = highest(openX ? x : s.x, z) <= most;
  if (openX) s.x = x; if (openZ) s.z = z;
  const blow = Math.max(openX ? 0 : Math.abs(gx), openZ ? 0 : Math.abs(gz)) / dt, leans = s.leans; s.leans = blow > 0; s.hit = 0; // hit: how hard a helicopter has just crashed, for engine.js to break the houses
  if (s.kind === 'helicopter' && blow > 9 && !leans) { s.hit = blow; s.v *= -0.35; s.turn = s.turn < 0 ? -2 : 2; } else
  if (!openX && !openZ) { s.v = s.kind === 'car' ? s.v * -0.35 : 0; s.side = 0; }

  // up and down
  const under = highest(s.x, s.z), floor = under > s.y + lift ? s.y : under, stands = s.y <= floor + 0.01;
  if (s.kind === 'helicopter' && s.vy < -14 && s.y + s.vy * dt <= floor) { s.hit = -s.vy; s.vy = 5; }
  if (s.kind === 'foot' || s.kind === 'car') { if (stands) s.vy = s.kind === 'foot' && k('u') ? (fast ? 7.5 : 4) : 0; else s.vy -= PULL * dt; }
  s.y = clamp(s.y + s.vy * dt, s.kind === 'jet' ? Math.min(floor + 1.2, s.y + 40 * dt) : floor, ROOF); if (s.y === floor && s.vy < 0) s.vy = 0;
  if (s.kind === 'helicopter' && s.y <= floor + 0.02) { s.nose = near(s.nose, 0, 60); s.roll = near(s.roll, 0, 60); }
  return s.kind === 'jet' || Math.abs(s.v) + Math.abs(s.side) + Math.abs(s.vy) + Math.abs(s.turn) > 0.02 || s.y > floor + 0.02 && s.kind !== 'helicopter';
}

/** A place on the street nearest to a point, looking along it: { x, z, yaw }. `blocks` are the plan's, `lane` how far right of the middle. */
export function street({ blocks, pitch }, x, z, yaw, lane) {
  const far = ([a, b]) => Math.hypot(Math.max(a * pitch - x, 0, x - (a + 1) * pitch), Math.max(b * pitch - z, 0, z - (b + 1) * pitch));
  const [a, b] = blocks.reduce((p, q) => (far(q) < far(p) ? q : p)), way = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2), snap = (v, n) => (v - n * pitch < pitch / 2 ? n : n + 1) * pitch;
  const px = clamp(x, a * pitch, (a + 1) * pitch), pz = clamp(z, b * pitch, (b + 1) * pitch), east = Math.abs(Math.sin(way)) > 0.5;
  return { x: (east ? px : snap(px, a)) + Math.cos(way) * lane, z: (east ? snap(pz, b) : pz) + Math.sin(way) * lane, yaw: way };
}
