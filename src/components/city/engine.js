// The city of refs: one building for each ref. Scrolling the page flies the camera to the place a section is about; in
// free flight the visitor steers. This file holds the camera, the pointer and the frame; gl.js draws, town.js and
// traffic.js say what stands and what moves, and scripts/city.mjs planned all of it from ref-radar's catalog.
import { makeGl } from './gl';
import { plots, rgb, standing, parts, WALKERS } from './town';
import { traffic } from './traffic';
import { along } from './paths';
import { heaven, weather } from './sky';

const mix = (a, b, t) => a + (b - a) * t, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), smooth = (t) => t * t * (3 - 2 * t);
const ramp = (lo, hi, v) => smooth(clamp((v - lo) / (hi - lo), 0, 1));
const RISE = 2200; // ms the city takes to rise on a first visit
const CEILING = 250; // how high one can fly
const MOVE = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyE: 'u', KeyQ: 'd' };
const HIGH = { forge: 9.5, headers: 8.6, lab: 8.4, coolfolio: 7.6, blog: 8.4, you: 7.6, farmmind: 6.4, music: 6.2, 'air-guitar': 7.6 }; // where a landmark's sign hangs, just over its roof
const typing = (el) => /^(input|textarea|select)$/i.test(el?.tagName ?? '');

/** 0 by day and 1 by night, on the visitor's own clock. */
const nightAt = (date) => { const h = date.getHours() + date.getMinutes() / 60; return 1 - ramp(6, 7.5, h) * (1 - ramp(17, 18.75, h)); };

/** Starts the city on the elements City.js made, and returns what the page and the terminal can ask of it. */
export async function startCity(ui) {
  const root = document.documentElement, cv = ui.canvas, off = new AbortController();
  const gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const [plan, bytes] = await Promise.all([fetch('/city/plan.json').then((r) => r.json()), fetch('/city/buildings.bin').then((r) => r.arrayBuffer()), document.fonts.load('32px Temple8').catch(() => {})]);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
  const on = (el, type, fn, opts) => el.addEventListener(type, fn, { signal: off.signal, ...opts });

  /* ---- what stands where: `at` holds a building for each cell, or -2 and below for the town's plots ---- */
  const raw = new DataView(bytes), N = bytes.byteLength / 8, at = new Int32Array(plan.w * plan.d).fill(-1), town = plots(plan);
  const X = (i) => raw.getUint16(i * 8, true), Z = (i) => raw.getUint16(i * 8 + 2, true), tall = (i) => raw.getUint8(i * 8 + 4) / 12;
  const cell = (x, z) => (x >= 0 && z >= 0 && x < plan.w && z < plan.d ? at[Math.floor(z) * plan.w + Math.floor(x)] : -1);
  for (let i = 0; i < N; i++) at[Z(i) * plan.w + X(i)] = i;
  for (const [p, { x, z }] of town.entries()) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) at[Math.floor(z + b) * plan.w + Math.floor(x + a)] = -2 - p;
  const top = (i) => (i >= 0 ? 0.3 + tall(i) : i < -1 ? (HIGH[town[-2 - i].key] ?? 3.6) - 0.8 : 0);
  const spot = (i, up = 0) => [X(i) + 0.5, 0.3 + up, Z(i) + 0.5];

  const { programs, ...make } = makeGl(gl, plan.sky), { rides, walkers, boxes } = traffic(plan), { slabs, falls: streams } = weather(plan), [solid, light] = standing(plan, { spot, tall });
  const buildings = make.buildings(bytes), things = make.parts(solid), beams = make.parts(light), movers = make.movers(boxes), found = make.parts(new Float32Array(0));
  const ground = make.ground(new Float32Array(plan.blocks.flat())), falls = make.fall(new Float32Array(streams)), clouds = make.cloud(new Float32Array(slabs));
  for (const v of walkers) { const p = parts(); WALKERS[v.kind](p.on([0, 0, 0])); v.body = make.parts(p.data()); }
  const palette = new Float32Array(plan.fields.flatMap((f) => rgb(f.color)));
  let ink; const phosphor = () => { ink = rgb(getComputedStyle(root).getPropertyValue('--accent').trim()); }; phosphor(); // the switch in the bar turns the city too
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE);

  /* ---- the camera: where it is and where it wants to be ---- */
  let w = 1, h = 1, narrow = false, ratio = Math.min(devicePixelRatio, 2), stops = [], flying = false, riding = null, trip = null, aim, time = 0;
  const vp = new Float32Array(16), cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, sx: 0, sy: 0 }, goal = { ...cam };
  const field = Object.fromEntries(plan.fields.map((f) => [f.key, f])), secs = [...document.querySelectorAll('main section[data-at]')];
  const harbour = { x: plan.town.x + (plan.town.w * plan.pitch) / 2, z: plan.town.z + (plan.town.d * plan.pitch) / 2 };
  const look = (key, i) => key === 'town' ? { ...harbour, z: harbour.z - 2, r: narrow ? 112 : 63, yaw: narrow ? -0.8 : -0.62, pitch: narrow ? -0.42 : -0.29 }
    : key === 'all' ? { x: plan.w / 2, z: plan.d / 2, r: narrow ? 480 : 380, yaw: 0.4, pitch: narrow ? -0.9 : -0.6 }
      : { x: field[key].x, z: field[key].z, r: field[key].r * (narrow ? 1.9 : 1.5) + 24, yaw: -0.35 + i * 0.55, pitch: -0.4 };
  const orbit = ({ x, z, r, yaw, pitch }) => ({ x: x - Math.sin(yaw) * Math.cos(pitch) * r, y: -Math.sin(pitch) * r, z: z + Math.cos(yaw) * Math.cos(pitch) * r, yaw, pitch });

  function measure() {
    w = innerWidth; h = cv.clientHeight; narrow = w <= 760;
    const cw = Math.round(w * ratio), ch = Math.round(h * ratio);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; gl.viewport(0, 0, cw, ch); }
    stops = secs.map((s, i) => { const b = s.firstElementChild.getBoundingClientRect(); return { up: { town: -0.06, all: 0.14 }[s.dataset.at] ?? 0.04, top: b.top + scrollY, left: b.left, right: b.right, end: b.bottom + scrollY, ...look(s.dataset.at, i) }; });
    ui.hud.style.top = narrow ? `${stops[1].top - 16}px` : ''; // on a phone it scrolls away with the first view
    for (const s of signs) s.w = s.el.offsetWidth;
  }

  /** The scroll position as a place between two stops. */
  function rail() {
    const y = scrollY, v = innerHeight; let i = 0; while (i < stops.length - 1 && y > stops[i + 1].top - v * 0.6) i++;
    const a = stops[i], b = stops[Math.min(i + 1, stops.length - 1)], from = Math.max(0, a.end - v * 0.8), to = b.top - v * 0.6;
    let t = a === b ? 0 : clamp((y - from) / Math.max(1, to - from), 0, 1); t = still ? +(t > 0.5) : smooth(t);
    aim = { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), r: mix(a.r, b.r, t) + Math.sin(t * Math.PI) * 0.3 * Math.hypot(a.x - b.x, a.z - b.z), yaw: mix(a.yaw, b.yaw, t), pitch: mix(a.pitch, b.pitch, t) };
    Object.assign(goal, orbit(aim), { sx: narrow ? 0 : i === 0 ? mix(0.41, 0.36, t) : 0.36, sy: narrow ? (i === 0 ? mix(-0.6, 0.12, t) : 0.12) : mix(a.up, b.up, t) });
  }

  let ray, view; // ray: the direction a point of the screen looks in; view: the same for the sky's shader
  function matrix() {
    const f = 1 / Math.tan(0.44), n = 0.4, z = 1500, asp = w / h, { yaw, pitch } = cam, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const R = [cy, 0, sy], F = [sy * cp, sp, -cy * cp], U = [-sy * sp, cp, cy * sp], dot = (a) => -(a[0] * cam.x + a[1] * cam.y + a[2] * cam.z);
    for (let c = 0; c < 4; c++) { const rx = c < 3 ? R[c] : dot(R), u = c < 3 ? U[c] : dot(U), fw = c < 3 ? F[c] : dot(F); vp[c * 4] = (f / asp) * rx + cam.sx * fw; vp[c * 4 + 1] = f * u + cam.sy * fw; vp[c * 4 + 2] = ((z + n) / (z - n)) * fw - (c === 3 ? (2 * z * n) / (z - n) : 0); vp[c * 4 + 3] = fw; }
    ray = (px, py) => { const a = (((px / w) * 2 - 1 - cam.sx) * asp) / f, b = (1 - (py / h) * 2 - cam.sy) / f; return [0, 1, 2].map((k) => F[k] + R[k] * a + U[k] * b); };
    view = { ahead: [0, 1, 2].map((k) => F[k] - (R[k] * cam.sx * asp + U[k] * cam.sy) / f), across: R.map((v) => (v * asp) / f), above: U.map((v) => v / f), sharp: (f * cv.height) / 2 };
  }
  const onScreen = (x, y, z) => { const q = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return [((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / q + 1) * w / 2, (1 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / q) * h / 2, q]; };

  /* ---- what the pointer is on: a vehicle near it, or the first building its ray meets, walked cell by cell ---- */
  const hand = { x: 0, z: 0, up: 0, want: 0, px: -1, py: -1, block: -1, ride: null };
  const where = (v) => along(v.loop, v.lane, v.start + v.speed * time, v.bend);
  function find() {
    hand.block = -1; hand.ride = null; if (hand.px < 0) { hand.want = 0; return; }
    const d = ray(hand.px, hand.py), tIn = d[1] < 0 ? Math.max(0, (24 - cam.y) / d[1]) : 0, x = cam.x + d[0] * tIn, y = cam.y + d[1] * tIn, z = cam.z + d[2] * tIn;
    let cx = Math.floor(x), cz = Math.floor(z), t = 0; const sx = Math.sign(d[0]), sz = Math.sign(d[2]), dx = Math.abs(1 / d[0]), dz = Math.abs(1 / d[2]);
    let tx = (sx > 0 ? cx + 1 - x : x - cx) * dx, tz = (sz > 0 ? cz + 1 - z : z - cz) * dz;
    for (let k = 0; k < 1200; k++) {
      const out = Math.min(tx, tz), low = Math.min(y + d[1] * t, y + d[1] * out), i = cell(cx, cz);
      if (i !== -1 && low <= top(i)) { hand.block = i; break; }
      if (low < 0.3 && d[1] < 0) break;
      t = out; if (tx < tz) { tx += dx; cx += sx; } else { tz += dz; cz += sz; }
    }
    const depth = tIn + t; let best = coarse ? 26 : 15;
    for (const v of rides) { const p = where(v), [px, py, q] = onScreen(p.x, v.y, p.z), gap = Math.hypot(px - hand.px, py - hand.py) - (v.wide ?? 0); if (q > 1 && q < depth + 3 && q < 150 && gap < best) { best = gap; hand.ride = v; } }
    if (hand.ride) hand.block = -1;
    if (hand.block >= 0) { const k = hand.up < 0.05 ? 1 : 0.3; hand.x = mix(hand.x, cx + 0.5, k); hand.z = mix(hand.z, cz + 0.5, k); }
    hand.want = hand.block >= 0 && !still ? 1 : 0;
  }
  let names, asked; // the refs' names are 700 KB, so they come with the first look around
  const load = () => (asked ??= fetch('/city/names.json').then((r) => r.json()).then((n) => { names = n.ids; wake(); return names; }).catch(() => { asked = null; }));
  const plain = (id) => id.replace(/^gh:/, '');
  function say(v) {
    if (v.kind === 'rabbit') return 'Follow the white rabbit'; if (v.kind === 'person') return 'Look again';
    if (v.kind === 'train') return `${field[v.line.a].name} to ${field[v.line.b].name}: ${v.line.refs.toLocaleString('en-US')} refs belong to both`;
    const id = names?.[v.ref]; return id && `${plain(id)} ${v.kind === 'car' ? 'gained stars this week' : 'is one of the newest refs'}`;
  }
  function label() {
    const { tip } = ui, id = names?.[hand.block], place = town[-2 - hand.block], text = hand.ride ? say(hand.ride) : place ? place.name : id && plain(id);
    tip.hidden = !text; cv.style.cursor = text ? 'pointer' : ''; if (!text) return;
    if (tip.textContent !== text) tip.textContent = text;
    const b = tip.getBoundingClientRect(); tip.style.transform = `translate(${clamp(hand.px + 14, 8, Math.max(8, w - b.width - 8))}px, ${Math.max(60, hand.py - 44)}px)`;
  }
  function board(v) {
    if (!flying) fly(true); trip = null; hand.px = -1; riding = { v, yaw: 0, pitch: -0.24 };
    if (v.kind === 'person' && !still) riding.spin = performance.now(); // the city stops and the view goes round
    if (v.kind === 'rabbit') { if (still) dispatchEvent(new Event('rabbit')); else chase(v); }
  }
  /* ---- the rabbit: once followed, it runs to the Forge, waits there, and the terminal tells what is hidden on this site ---- */
  let burrow = null; // where on its way it stops, and until when it waits
  const pace2 = (v, speed) => { v.start += (v.speed - speed) * time; v.speed = speed; }; // another speed from the same spot
  function chase(v) {
    const [x0, z0, x1, z1] = v.loop, w2 = x1 - x0 - 2 * v.lane, d2 = z1 - z0 - 2 * v.lane, round = 2 * (w2 + d2), s = v.start + v.speed * time;
    const left = ((2 * w2 + d2 + z1 - v.lane - (z0 + 9.5) - s) % round + round) % round; burrow = { at: s + left }; pace2(v, clamp(left / 6, 3, 13));
  }
  function hop() {
    const v = walkers[0], s = v.start + v.speed * time; if (!burrow) return;
    if (burrow.until ? time > burrow.until : false) { burrow = null; pace2(v, 2.4); }
    else if (!burrow.until && s >= burrow.at) { pace2(v, 0); burrow.until = time + 14; if (riding?.v === v) { riding = null; dispatchEvent(new Event('rabbit')); } }
  }
  function enter() { // a click or a tap on the city
    if (hand.ride) { board(hand.ride); return; }
    const place = town[-2 - hand.block], id = names?.[hand.block];
    if (place?.href) location.href = place.href; else if (id) open(`https://ref.lookit.space/ref/${id.replace(':', '/')}/`, '_blank', 'noopener');
  }

  /* ---- signs: the names of the islands, and the links into the town's buildings ---- */
  const signs = [...ui.signs.querySelectorAll('[data-place], [data-field]')].map((el) => { const p = town.find((t) => t.key === el.dataset.place), f = field[el.dataset.field]; return { el, w: 0, on: true, x: (p ?? f).x, y: p ? HIGH[p.key] ?? 3.6 : 15, z: (p ?? f).z, town: !!p, rank: p ? (p.href ? 2 : 1) : 0 }; }); // the ways in go first
  function sign(show) {
    const kept = [], bar = 54, box = (flying ? ui.flying : ui.hud).getBoundingClientRect();
    for (const { s, p: [x, y, q] } of signs.map((s) => ({ s, p: onScreen(s.x, s.y, s.z) })).sort((a, b) => b.s.rank - a.s.rank || a.p[2] - b.p[2])) {
      const l = clamp(x - s.w / 2, 8, Math.max(8, w - s.w - 8)), here = show && q > 4 && (!s.town || q < 260) && x > 0 && x < w;
      const free = (t) => t > bar && t < h && !(l < box.right + 6 && l + s.w > box.left - 6 && t < box.bottom && t + 30 > box.top)
        && (flying || !stops.some((b) => l < b.right && t + 30 > b.top - scrollY && t < b.end - scrollY)) && kept.every((k) => Math.abs(k[1] - t) > 30 || l > k[0] + k[2] + 6 || l + s.w + 6 < k[0]);
      const t = (s.town ? [0, -32, 32, -64, 64, 96] : [0]).map((step) => y - 26 + step).find(free), ok = here && t !== undefined; // the town's signs make room for each other
      if (ok) { kept.push([l, t, s.w]); s.el.style.transform = `translate(${l.toFixed(1)}px, ${t.toFixed(1)}px)`; }
      if (ok !== s.on) { s.on = ok; s.el.style.visibility = ok ? 'visible' : 'hidden'; }
    }
  }

  /* ---- one frame. It repeats while the city lives: not with reduced motion, not in a hidden tab, not under a sheet that fills the screen ---- */
  const LOG = Math.log2(N) + 1, count = ui.count.textContent, keys = new Set();
  let raf = 0, last = 0, odd = 0, born = root.classList.contains('start') && !still ? performance.now() : 0, sky = null, slow = 0, seen = 0;
  const covered = () => !flying && stops.some((b) => b.left <= 0 && b.right >= w && b.top - scrollY <= 60 && b.end - scrollY >= innerHeight);
  const alive = () => !still && !document.hidden && !covered();

  function frame(now) {
    raf = 0; if (coarse && (odd ^= 1) && !still) { raf = requestAnimationFrame(frame); return; } // phones: 30 frames a second
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016), live = alive(); last = now; if (live) time += riding?.spin ? dt * 0.03 : dt; pace(dt); hop();
    let busy = steer(dt), grow = LOG + 1; if (!flying) rail();
    if (born) {
      const t = Math.min(1, (now - born) / RISE), k = smooth(t); grow = mix(3, LOG + 1, t); busy = true;
      Object.assign(cam, goal, orbit({ x: mix(plan.w / 2, aim.x, k), z: mix(plan.d / 2, aim.z, k), r: 40 * (aim.r / 40) ** t + Math.sin(t * Math.PI) * 130, yaw: mix(-1.2, aim.yaw, k), pitch: mix(-1.2, aim.pitch, k) }));
      ui.count.textContent = Math.min(N, 2 ** Math.floor(grow)).toLocaleString('en-US'); if (t === 1) settle();
    } else if (trip) {
      const t = Math.min(1, (now - trip.at) / trip.ms), k = smooth(t); busy = true;
      for (const a in goal) cam[a] = mix(trip.from[a], goal[a], k); cam.y += Math.sin(t * Math.PI) * trip.lift; if (t === 1) trip = null;
    } else {
      const k = still && !flying ? 1 : 1 - Math.exp(-dt * (riding ? 5 : flying ? 14 : 5));
      for (const a in goal) { const d = goal[a] - cam[a]; if (Math.abs(d) > (a[0] === 's' ? 0.0005 : 0.002)) { cam[a] += d * k; busy = true; } else cam[a] = goal[a]; }
    }
    matrix(); find();
    const lift = hand.want - hand.up; if (Math.abs(lift) > 0.01) { hand.up += lift * (1 - Math.exp(-dt * 10)); busy = true; } else hand.up = hand.want;
    draw(grow); sign(!born); label();
    if ((busy || live) && !raf) raf = requestAnimationFrame(frame);
  }
  /** Fewer pixels when a second of frames came too slowly. */
  function pace(dt) { slow += dt; if (++seen < 60) return; if (slow / seen > (coarse ? 0.045 : 0.024) && ratio > 1) { ratio = Math.max(1, ratio - 0.5); measure(); } slow = seen = 0; }

  function draw(grow) {
    const over = heaven(new Date(), [10, 22][sky]), night = mix(0.45, 1, sky ?? nightAt(new Date())), haze = ink.map((v) => v * mix(0.42, 0.09, night)), up = born ? clamp((grow - LOG + 2) / 3, 0, 1) : 1;
    const use = (p) => { p.use(); gl.uniformMatrix4fv(p.u('vp'), false, vp); gl.uniform3f(p.u('eye'), cam.x, cam.y, cam.z); gl.uniform3fv(p.u('haze'), haze); gl.uniform3fv(p.u('ink'), ink); gl.uniform1f(p.u('sharp'), view.sharp); gl.uniform1f(p.u('night'), night); gl.uniform1f(p.u('time'), time); gl.uniform1f(p.u('grow'), up); gl.uniform2f(p.u('mid'), plan.w / 2, plan.d / 2); return p; };
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let p = use(programs.buildings); gl.uniform1f(p.u('grow'), grow); gl.uniform3fv(p.u('pal'), palette); gl.uniform3f(p.u('hand'), hand.x, hand.z, hand.up); gl.uniform1f(p.u('pick'), hand.block); buildings.draw(60);
    const put = (x, y, z, dx, dz) => { gl.uniform3f(p.u('stand'), x, y, z); gl.uniform2f(p.u('way'), dx, dz); };
    p = use(programs.parts); gl.uniform1f(p.u('beam'), 0); put(0, 0, 0, 1, 0); things.draw();
    for (const v of walkers) { const s = v.start + v.speed * time, at = where(v); put(at.x, 0.31 + (v.kind === 'rabbit' && v.speed ? Math.abs(Math.sin(s * 1.5)) * 0.55 : 0), at.z, at.dx, at.dz); v.body.draw(); }
    use(programs.movers); movers.draw();
    p = use(programs.ground); gl.uniform1f(p.u('grow'), born ? Math.sqrt(2 ** grow) * 1.9 : 1e6);
    for (const rim of [0, 1]) { gl.uniform1f(p.u('rim'), rim); ground.draw(); }
    gl.disable(gl.CULL_FACE);
    const orbs = () => { gl.uniform3fv(p.u('sun'), over.sun); gl.uniform3fv(p.u('moon'), over.moon); gl.uniform1f(p.u('phase'), over.phase); };
    use(programs.cloud); clouds.draw();
    p = use(programs.sea); orbs(); make.plain();
    p = use(programs.sky); orbs(); for (const k of ['ahead', 'across', 'above']) gl.uniform3fv(p.u(k), view[k]); make.plain();
    gl.enable(gl.BLEND); gl.depthMask(false); use(programs.fall); falls.draw(6); gl.enable(gl.CULL_FACE);
    p = use(programs.parts); gl.uniform1f(p.u('beam'), 1); put(0, 0, 0, 1, 0); beams.draw(); gl.uniform1f(p.u('night'), 1); found.draw();
    gl.disable(gl.BLEND); gl.depthMask(true);
  }
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function settle() { if (born) { born = 0; ui.count.textContent = count; root.classList.remove('start'); wake(); } }

  /* ---- free flight ---- */
  function move(f, r, u) {
    const { yaw, y } = goal, p = goal.pitch * 0.6, edge = mix(70, -60, ramp(50, CEILING, y)); // the higher, the nearer to the middle, so the city always fills the view
    const within = (v, was, size) => clamp(v, Math.min(-edge, was), Math.max(size + edge, was)); // who is further out can only come closer
    goal.x = within(goal.x + Math.sin(yaw) * Math.cos(p) * f + Math.cos(yaw) * r, goal.x, plan.w);
    goal.z = within(goal.z - Math.cos(yaw) * Math.cos(p) * f + Math.sin(yaw) * r, goal.z, plan.d);
    goal.y = clamp(goal.y + Math.sin(p) * f + u, top(cell(goal.x, goal.z)) + 1.2, Math.max(CEILING, y));
    const climb = goal.y - y; if (climb <= 0 || (f >= 0 && u <= 0)) return;
    const pull = (v, size) => v + clamp(clamp(v, -edge, size + edge) - v, -climb, climb); // backing away upwards turns the view down on the city
    goal.x = pull(goal.x, plan.w); goal.z = pull(goal.z, plan.d); goal.pitch = Math.min(goal.pitch, -0.85 * ramp(50, CEILING, goal.y));
  }
  function steer(dt) {
    if (keys.size) { riding = trip = null; const k = (c) => +keys.has(c), s = (9 + goal.y * 0.95) * dt; move((k('f') - k('b')) * s, (k('r') - k('l')) * s, (k('u') - k('d')) * s); return true; }
    if (!riding) return false;
    if (riding.spin) { const t = Math.min(1, (performance.now() - riding.spin) / 6000); riding.yaw = smooth(t) * Math.PI * 2; if (t === 1) riding.spin = 0; }
    const { v } = riding, p = where(v), way = Math.atan2(p.dx, -p.dz) + riding.yaw, yaw = cam.yaw + ((way - cam.yaw + Math.PI * 5) % (Math.PI * 2)) - Math.PI; // the short way round
    Object.assign(goal, { x: p.x - Math.sin(yaw) * v.back, y: v.y + v.up, z: p.z + Math.cos(yaw) * v.back, yaw, pitch: riding.pitch }); return true;
  }
  function fly(go) {
    if (go === flying) return; settle(); flying = go; riding = trip = null; keys.clear(); root.classList.toggle('fly', go); ui.flying.hidden = !go; hand.px = -1;
    if (go) { load(); Object.assign(goal, cam, { sx: 0, sy: 0 }); if (!still) move(12, 0, 0); if (!typing(document.activeElement)) ui.land.focus({ preventScroll: true }); } else ui.fly.focus({ preventScroll: true });
    measure(); wake();
  }
  /** A longer flight to a new view, over the roofs. */
  function travel(view) {
    fly(true); riding = null; const from = { ...cam }; Object.assign(goal, orbit(view), { sx: 0, sy: 0 });
    goal.yaw = from.yaw + ((goal.yaw - from.yaw + Math.PI * 5) % (Math.PI * 2)) - Math.PI;
    const far = Math.hypot(goal.x - from.x, goal.z - from.z); if (still) Object.assign(cam, goal); else trip = { from, at: performance.now(), ms: 700 + far * 7, lift: far * 0.16 }; wake();
  }

  on(ui.fly, 'click', () => fly(true)); on(ui.land, 'click', () => fly(false));
  // before the terminal hears it: Escape closes the terminal first, and leaves the flight only when none is open
  on(window, 'keydown', (e) => {
    settle(); if (!flying || typing(e.target)) return;
    if (e.key === 'Escape' && !document.querySelector('.term-win')) { if (riding) { riding = null; wake(); } else fly(false); return; }
    const m = MOVE[e.code]; if (m && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); keys.add(m); wake(); }
  }, { capture: true });
  on(window, 'keyup', (e) => keys.delete(MOVE[e.code])); on(window, 'blur', () => keys.clear());

  const fingers = new Map(); let moved = 0;
  on(cv, 'pointerdown', (e) => { settle(); moved = 0; fingers.set(e.pointerId, [e.clientX, e.clientY]); if (flying) cv.setPointerCapture(e.pointerId); });
  on(cv, 'pointermove', (e) => {
    if (!e.buttons) fingers.delete(e.pointerId); // let go over a sheet, where the city does not hear it
    const was = fingers.get(e.pointerId);
    if (was && flying) {
      const dx = e.clientX - was[0], dy = e.clientY - was[1], s = 0.02 + goal.y * 0.0022, turn = riding ?? goal; moved += Math.abs(dx) + Math.abs(dy); trip = null;
      if (fingers.size > 1) { riding = null; const o = [...fingers].find(([k]) => k !== e.pointerId)[1], gap = Math.hypot(e.clientX - o[0], e.clientY - o[1]) - Math.hypot(was[0] - o[0], was[1] - o[1]); move(gap * s * 1.5 + dy * s, -dx * s, 0); }
      else { turn.yaw -= dx * 0.0035; turn.pitch = clamp(turn.pitch - dy * 0.0035, -1.5, 0.6); } // to the side the city follows the hand, up and down the view does
      fingers.set(e.pointerId, [e.clientX, e.clientY]); if (moved > 6) hand.px = -1;
    } else if (e.pointerType === 'mouse') { hand.px = e.clientX; hand.py = e.clientY; load(); }
    wake();
  });
  on(cv, 'pointerup', async (e) => {
    fingers.delete(e.pointerId); if (moved > 6) return;
    hand.px = e.clientX; hand.py = e.clientY; matrix(); find(); const mouse = e.pointerType === 'mouse';
    if (mouse || hand.ride || hand.block < -1) enter(); else load(); // a tap on a building only names it
    wake();
  });
  on(cv, 'pointercancel', (e) => fingers.delete(e.pointerId)); on(cv, 'pointerleave', (e) => { if (e.pointerType === 'mouse') { hand.px = -1; wake(); } });
  on(cv, 'wheel', (e) => { if (flying) { e.preventDefault(); riding = trip = null; move(-e.deltaY * (0.02 + goal.y * 0.002), 0, 0); wake(); } }, { passive: false });
  on(window, 'wheel', settle, { passive: true }); on(window, 'scroll', () => { if (narrow) hand.px = -1; wake(); }, { passive: true });
  on(document, 'visibilitychange', wake);
  const seeInk = new MutationObserver(() => { phosphor(); wake(); }); seeInk.observe(root, { attributeFilter: ['class'] });
  const seeSize = new ResizeObserver(() => { measure(); wake(); }); seeSize.observe(document.querySelector('main')); on(window, 'resize', () => { measure(); wake(); });
  on(cv, 'webglcontextlost', () => { fly(false); stop(); root.classList.add('flat'); });

  function stop() { off.abort(); seeSize.disconnect(); seeInk.disconnect(); cancelAnimationFrame(raf); raf = 1; root.classList.remove('map', 'fly', 'start'); }

  /* ---- what the terminal can ask ---- */
  const views = [...town.map((p) => ({ ...p, view: { x: p.x, z: p.z - 1, r: 25, yaw: -0.3, pitch: -0.3 } })), { key: 'harbour', name: 'Harbour', view: { ...harbour, r: 66, yaw: -0.24, pitch: -0.3 } }, ...plan.fields.map((f) => ({ ...f, view: { x: f.x, z: f.z, r: f.r * 1.4 + 16, yaw: -0.35, pitch: -0.42 } }))];
  function go(word) {
    const v = rides.filter((r) => r.kind === word);
    if (v.length) { board(v[Math.floor(Math.random() * v.length)]); load(); wake(); return { rabbit: 'the white rabbit', person: 'the person in red' }[word] ?? `a ${word}`; }
    if (word === 'page') { fly(false); return 'the page'; }
    const to = views.find((p) => p.key === word || p.name.toLowerCase() === word) ?? views.find((p) => p.name.toLowerCase().includes(word));
    if (to) travel(to.view); return to?.name;
  }
  async function shine(ids) {
    const ref = new Map((await load())?.map((id, i) => [id, i])), hits = ids.map((id) => ref.get(id)).filter((i) => i !== undefined), all = parts();
    for (const i of hits) { all.on(spot(i))(0, 0, 0, 0.9, 60, 0.9, '#ffe45c', { glow: 0.7 }); all.on(spot(i))(0, 0, 0, 1.3, tall(i) + 0.4, 1.3, '#ffe45c', { glow: 0.5 }); }
    found.set(all.data());
    if (hits.length) { // see them all, but not from the moon: the largest group near the first hit
      const near = hits.filter((i) => Math.hypot(X(i) - X(hits[0]), Z(i) - Z(hits[0])) < 90), x = near.reduce((s, i) => s + X(i), 0) / near.length, z = near.reduce((s, i) => s + Z(i), 0) / near.length;
      travel({ x, z, r: 34 + 1.5 * Math.max(...near.map((i) => Math.hypot(X(i) - x, Z(i) - z))), yaw: cam.yaw, pitch: -0.5 });
    } else wake();
    return hits.length;
  }
  const setSky = (mode) => { sky = { day: 0, night: 1 }[mode] ?? null; wake(); };

  measure(); rail(); Object.assign(cam, goal); root.classList.add('map'); document.fonts.ready.then(() => { measure(); wake(); }); wake();
  const asked1 = location.hash.match(/^#go\/([\w-]+)$/); if (asked1) { settle(); go(asked1[1]); }
  return { go, light: shine, sky: setSky, stop, names: views.map((v) => v.key), look: () => ({ ...cam, time, ratio, flying, riding: riding?.v.kind }) };
}
