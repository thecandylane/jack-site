// The city of refs: one building for each ref. Scrolling the page flies the camera to the place a section is about; in
// free flight the visitor steers. This file holds the camera, the pointer and the frame; gl.js draws, town.js and
// traffic.js build what stands and what moves, lib/city-life.mjs is the life in it, and scripts/city.mjs planned it all
// from ref-radar's catalog.
import { makeGl } from './gl';
import { makeLens } from './lens';
import { closeBy } from './near';
import { beams as lights, plots, rgb, standing, parts, WALKERS, CRAFTS, LAMPS } from './town';
import { traffic } from './traffic';
import { heaven, weather } from './sky';
import { CRAFT, step, street } from '@/lib/city-craft.mjs';
import { life, NEURONS, TALK } from '@/lib/city-life.mjs';

const mix = (a, b, t) => a + (b - a) * t, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), smooth = (t) => t * t * (3 - 2 * t), short = (a) => Math.atan2(Math.sin(a), Math.cos(a)); // short: a turn, the short way round
const ramp = (lo, hi, v) => smooth(clamp((v - lo) / (hi - lo), 0, 1));
const RISE = 2200; // ms the city takes to rise on a first visit
const CEILING = 250; // how high one can fly
const MOVE = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'L', KeyD: 'r', ArrowRight: 'R', Space: 'u', KeyE: 'u', ControlLeft: 'd', ControlRight: 'd', KeyC: 'd', KeyQ: 'd', ShiftLeft: 'run', ShiftRight: 'run', KeyZ: 'more', KeyX: 'less' };
const WAYS = ['look', ...Object.keys(CRAFT)]; // the number keys, in the order of the buttons
const HIGH = { forge: 9.5, headers: 8.6, lab: 8.4, coolfolio: 7.6, blog: 8.4, you: 7.6, farmmind: 6.4, music: 6.2, 'air-guitar': 7.6 }; // where a landmark's sign hangs, just over its roof
const typing = (el) => /^(input|textarea|select)$/i.test(el?.tagName ?? '');

/** 0 by day and 1 by night, on the visitor's own clock. */
const nightAt = (date) => { const h = date.getHours() + date.getMinutes() / 60; return 1 - ramp(6, 7.5, h) * (1 - ramp(17, 18.75, h)); };

/** Starts the city on the elements City.js made, and returns what the page and the terminal can ask of it. */
export async function startCity(ui) {
  const root = document.documentElement, cv = ui.canvas, off = new AbortController();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches; // coarse: a phone, which gets less of everything
  const gl = cv.getContext('webgl2', { antialias: coarse, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const [plan, bytes] = await Promise.all([fetch('/city/plan.json').then((r) => r.json()), fetch('/city/buildings.bin').then((r) => r.arrayBuffer()), document.fonts.load('32px Temple8').catch(() => {})]);
  const on = (el, type, fn, opts) => el.addEventListener(type, fn, { signal: off.signal, ...opts });

  /* ---- what stands where: `at` holds a building for each cell, or -2 and below for the town's plots ---- */
  const raw = new DataView(bytes), N = bytes.byteLength / 8, at = new Int32Array(plan.w * plan.d).fill(-1), town = plots(plan);
  const X = (i) => raw.getUint16(i * 8, true), Z = (i) => raw.getUint16(i * 8 + 2, true), tall = (i) => raw.getUint8(i * 8 + 4) / 12;
  const cell = (x, z) => (x >= 0 && z >= 0 && x < plan.w && z < plan.d ? at[Math.floor(z) * plan.w + Math.floor(x)] : -1);
  for (let i = 0; i < N; i++) at[Z(i) * plan.w + X(i)] = i;
  for (const [i] of plan.cars) raw.setUint8(i * 8 + 6, raw.getUint8(i * 8 + 6) | 8); // names run down the walls of the refs that gained stars this week, and only there
  for (const [p, { x, z }] of town.entries()) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) at[Math.floor(z + b) * plan.w + Math.floor(x + a)] = -2 - p;
  const top = (i) => (i >= 0 ? 0.3 + tall(i) : i < -1 ? (HIGH[town[-2 - i].key] ?? 3.6) - 0.8 : 0);
  const across = plan.w / plan.pitch, dry = new Set(plan.blocks.map(([x, z]) => z * across + x)), land = (x, z) => x >= 0 && x < plan.w && dry.has(Math.floor(z / plan.pitch) * across + Math.floor(x / plan.pitch));
  const shore = (x, z, by) => land(x - by, z - by) || land(x + by, z - by) || land(x - by, z + by) || land(x + by, z + by);
  /** How high the roof or the ground is at a place, bridges and their rails too. One may walk on the water. */
  const decks = plan.bridges.map(([x, z, s, n]) => [x, z, x + (s ? 0 : n), z + (s ? n : 0)].map((v) => v * plan.pitch));
  function high(x, z) {
    const i = cell(x, z); if (i !== -1) return i < -1 ? top(i) : 0.3 + Math.max(tall(i) + 0.3, tall(i) * 1.12); if (shore(x, z, 0.99)) return 0.28;
    for (const [a, b, c, d] of decks) { const off = b === d ? (x > a + 0.9 && x < c - 0.9 ? Math.abs(z - b) : 9) : z > b + 0.9 && z < d - 0.9 ? Math.abs(x - a) : 9; if (off < 1.25) return off < 1 ? 0.28 : 0.6; }
    return shore(x, z, 2.4) ? 0.14 : 0;
  }
  let around = []; // the cars near what the visitor steers: it can not drive through them
  const roof = (x, z) => (around.some((c) => Math.abs((x - c.x) * c.dx + (z - c.z) * c.dz) < 0.56 && Math.abs((z - c.z) * c.dx - (x - c.x) * c.dz) < 0.31) ? 0.66 : 0), world = { w: plan.w, d: plan.d, floor: (x, z) => Math.max(high(x, z), roof(x, z)) };
  const spot = (i, up = 0) => [X(i) + 0.5, 0.3 + up, Z(i) + 0.5];

  const { programs, cast, sheet, ...make } = makeGl(gl, plan.sky, coarse ? 2048 : 4096), living = life(plan, { people: coarse ? 500 : 1400 }), { rides, boxes, light: headlights } = traffic(plan, living), { slabs, falls: streams } = weather(plan), [solid, light] = standing(plan, { spot, tall });
  const buildings = make.buildings(bytes), things = make.parts(solid), beams = make.beams(light), movers = make.movers(boxes), roads = make.movers(headlights), found = make.beams(new Float32Array(0)), send = make.poses(living.poses); send();
  const none = new Float32Array(0), close = { solid: make.parts(none), light: make.beams(none), letters: make.sign(none), x: 1e9, z: 0, ids: null }, skids = [], trail = { solid: make.parts(none), light: make.beams(none) };
  const ground = make.ground(new Float32Array([...plan.blocks, ...plan.bridges.map(([x, z, s, n]) => [x, z, (s ? 40 : 20) + n])].flat())), falls = make.fall(new Float32Array(streams)), clouds = make.cloud(new Float32Array(slabs));
  const walkers = [living.rabbit, living.red]; for (const v of walkers) { const p = parts(); WALKERS[v.kind](p.on([0, 0, 0])); v.body = make.parts(p.data()); }
  const bodies = Object.fromEntries(Object.entries(CRAFTS).map(([kind, draw]) => { const p = parts(), l = lights(); draw(p.on([0, 0, 0]), (...at) => p.on(at), l.on([0, 0, 0])); return [kind, { solid: make.parts(p.data()), light: make.beams(l.data()) }]; }));
  const palette = new Float32Array(plan.fields.flatMap((f) => rgb(f.color)));
  let ink; const phosphor = () => { ink = rgb(getComputedStyle(root).getPropertyValue('--accent').trim()); }; phosphor(); // the switch in the bar turns the city too
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE);

  const letters = () => 8 * Math.max(1, Math.round(ratio)) * +ascii; let lens, ascii = false; // the size of a letter, when the view is one of letters
  const small = (i) => ({ wide: 0.8 + 0.16 * (((raw.getUint8(i * 8 + 7) / 255) * 7) % 1), eaves: raw.getUint8(i * 8 + 6) % 4 ? 9 : tall(i) * 0.6 }); // the same sums as in gl.js

  /* ---- the camera: where it is and where it wants to be ---- */
  let w = 1, h = 1, narrow = false, ratio = Math.min(devicePixelRatio, 2), stops = [], flying = false, riding = null, craft = null, trip = null, aim, time = 0;
  const vp = new Float32Array(16), cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sx: 0, sy: 0 }, goal = { ...cam };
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
    const f = 1 / Math.tan(0.44), n = craft?.kind === 'foot' || riding?.v.size ? 0.1 : 0.4, z = 1500, asp = w / h, { yaw, pitch } = cam, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll), F = [sy * cp, sp, -cy * cp], R0 = [cy, 0, sy], U0 = [-sy * sp, cp, cy * sp], R = R0.map((v, i) => v * cr - U0[i] * sr), U = U0.map((v, i) => v * cr + R0[i] * sr), dot = (a) => -(a[0] * cam.x + a[1] * cam.y + a[2] * cam.z);
    for (let c = 0; c < 4; c++) { const rx = c < 3 ? R[c] : dot(R), u = c < 3 ? U[c] : dot(U), fw = c < 3 ? F[c] : dot(F); vp[c * 4] = (f / asp) * rx + cam.sx * fw; vp[c * 4 + 1] = f * u + cam.sy * fw; vp[c * 4 + 2] = ((z + n) / (z - n)) * fw - (c === 3 ? (2 * z * n) / (z - n) : 0); vp[c * 4 + 3] = fw; }
    ray = (px, py) => { const a = (((px / w) * 2 - 1 - cam.sx) * asp) / f, b = (1 - (py / h) * 2 - cam.sy) / f; return [0, 1, 2].map((k) => F[k] + R[k] * a + U[k] * b); };
    view = { ahead: [0, 1, 2].map((k) => F[k] - (R[k] * cam.sx * asp + U[k] * cam.sy) / f), across: R.map((v) => (v * asp) / f), above: U.map((v) => v / f), sharp: (f * cv.height) / 2 };
  }
  const onScreen = (x, y, z) => { const q = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return [((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / q + 1) * w / 2, (1 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / q) * h / 2, q]; };

  /* ---- what the pointer is on: a vehicle near it, or the first building its ray meets, walked cell by cell ---- */
  const hand = { px: -1, py: -1, at: [0, 0], block: -1, ride: null };
  /** The first building that a ray from x, y, z along d meets before `far` times d: { i, t, cx, cz }, with i -1 for none. `own` does not count. */
  function meets(x, y, z, d, far, own) {
    let cx = Math.floor(x), cz = Math.floor(z), t = 0; const sx = Math.sign(d[0]), sz = Math.sign(d[2]), dx = Math.abs(1 / d[0]), dz = Math.abs(1 / d[2]);
    let tx = (sx > 0 ? cx + 1 - x : x - cx) * dx, tz = (sz > 0 ? cz + 1 - z : z - cz) * dz;
    for (let k = 0; k < 1200 && t < far; k++) {
      const out = Math.min(tx, tz), low = Math.min(y + d[1] * t, y + d[1] * Math.min(out, far)), i = cell(cx, cz);
      if (i !== -1 && i !== own && low <= top(i)) return { i, t, cx, cz };
      if (low < 0.3 && d[1] < 0) break;
      t = out; if (tx < tz) { tx += dx; cx += sx; } else { tz += dz; cz += sz; }
    }
    return { i: -1, t, cx, cz };
  }
  function find() {
    const foot = craft?.kind === 'foot'; hand.block = -1; hand.ride = null; if (hand.px < 0 && !foot) return;
    const [px, py] = hand.at = hand.px < 0 ? [w / 2, h * 0.47] : [hand.px, hand.py], d = ray(px, py), // a walker points with the middle of the view
      far = foot ? 15 : 1e9, tIn = d[1] < 0 ? Math.max(0, (24 - cam.y) / d[1]) : 0, x = cam.x + d[0] * tIn, y = cam.y + d[1] * tIn, z = cam.z + d[2] * tIn;
    const { i, t } = meets(x, y, z, d, far); hand.block = i;
    const depth = tIn + t; let best = coarse ? 26 : 15;
    for (const v of rides) { const [x, y, q] = onScreen(v.x, v.y, v.z), gap = Math.hypot(x - px, y - py) - (v.wide ?? 0); if (q > 1 && q < Math.min(depth + 3, 150, far) && gap < best) { best = gap; hand.ride = v; } }
    if (hand.ride) hand.block = -1;
  }
  let names, asked; // the refs' names are 700 KB, so they come with the first look around
  const load = () => (asked ??= fetch('/city/names.json').then((r) => r.json()).then((n) => { names = n.ids; wake(); return names; }).catch(() => { asked = null; }));
  const plain = (id) => id.replace(/^gh:/, '');
  function say(v) {
    if (v.kind === 'rabbit') return 'Follow the white rabbit'; if (v.kind === 'person') return 'Look again';
    if (v.kind === 'train') return `${field[v.line.a].name} to ${field[v.line.b].name}: ${v.line.refs.toLocaleString('en-US')} refs belong to both`;
    const id = names?.[v.ref]; return id && `${plain(id)} ${v.kind === 'car' ? `gained ${v.stars.toLocaleString('en-US')} star${v.stars === 1 ? '' : 's'} this week` : 'is one of the newest refs'}`;
  }
  function label() {
    const { tip } = ui, id = names?.[hand.block], place = town[-2 - hand.block], text = hand.ride ? say(hand.ride) : place ? place.name : id && plain(id);
    tip.hidden = !text; cv.style.cursor = text ? 'pointer' : ''; if (!text) return;
    if (tip.textContent !== text) tip.textContent = text;
    const b = tip.getBoundingClientRect(); tip.style.transform = `translate(${clamp(hand.at[0] + 14, 8, Math.max(8, w - b.width - 8))}px, ${Math.max(60, hand.at[1] - 44)}px)`;
  }
  const heading = (v) => (v.sits ? 0 : Math.atan2(v.dx, -v.dz)); // the rabbit sits before a door that looks to the front
  function board(v) {
    if (!flying) fly(true); leave(); hand.px = -1; const now = performance.now(), ms = clamp(400 + Math.hypot(v.x - cam.x, v.y - cam.y, v.z - cam.z) * 12, 500, 1600);
    riding = { v, yaw: 0, pitch: -0.24, way: cam.yaw + short(heading(v) - cam.yaw), near: 1, clock: 0, hot: [], rows: NEURONS.map(() => '.'.repeat(18)) }; trip = still ? null : { from: { ...cam }, at: now, ms, lift: 0 };
    if (v.kind === 'person' && !still) riding.spin = now + ms * 0.7; // the city stops and the view goes round
    if (v.kind === 'rabbit') { waits = 0; if (still) dispatchEvent(new Event('rabbit')); else living.call(); }
  }
  /** Once followed, the rabbit runs to the Forge, and the terminal tells what is hidden on this site. It sits there as long as that is open, and the view stays with it. */
  let waits = 0;
  function hop(dt) {
    const v = living.rabbit; if (!v.sits) { waits = 0; return; } v.look = cam;
    if (!waits) { waits = 2.5; if (riding?.v === v) dispatchEvent(new Event('rabbit')); } else if (!document.querySelector('.term-win') && (waits -= dt) <= 0) v.sits = false;
  }
  const dial = (text) => { if (ui.dial.textContent !== text) ui.dial.textContent = text; };
  /** The place of the town or the tallest ref at a crossing. */
  function corner([x, z]) {
    const at = [2, 1, 3].map((r) => [[r, r], [-r - 1, r], [r, -r - 1], [-r - 1, -r - 1]].map(([a, b]) => cell(x + a, z + b)).filter((i) => i !== -1)).find((l) => l.length)?.reduce((a, b) => (top(b) > top(a) ? b : a));
    return at < -1 ? town[-2 - at].name : (names?.[at] && plain(names[at])) ?? '...';
  }
  /** Riding along with a car one sees into its head: what it wants, and each neuron in a row, a stroke for each time it fired. */
  function think(dt) {
    const { v, hot, rows } = riding, k = living.cars.indexOf(v) * NEURONS.length; for (const j of NEURONS.keys()) if (living.spark[k + j] === 1) hot[j] = true;
    if ((riding.clock += dt) < 0.125) return; riding.clock = 0;
    for (const j of rows.keys()) { rows[j] = rows[j].slice(1) + (hot[j] ? '|' : '.'); hot[j] = false; }
    dial([names?.[v.ref] ? plain(names[v.ref]) : '', v.stay ? 'HAS ARRIVED' : `WANTS ${corner(v.to)}`, ...rows.map((r, j) => `${NEURONS[j].padEnd(5)} ${r}`)].map((l) => l.slice(0, 24)).join('\n'));
  }
  function enter() { // a click or a tap on the city
    if (hand.ride) { board(hand.ride); return; }
    const place = town[-2 - hand.block], id = names?.[hand.block];
    if (place?.href) location.href = place.href; else if (id) open(`https://ref.lookit.space/ref/${id.replace(':', '/')}/`, '_blank', 'noopener');
  }

  /* ---- signs: the names of the islands, and the links into the town's buildings ---- */
  const signs = [...ui.signs.querySelectorAll('[data-place], [data-field]')].map((el) => { const p = town.find((t) => t.key === el.dataset.place), f = field[el.dataset.field]; return { el, w: 0, on: true, x: (p ?? f).x, y: p ? HIGH[p.key] ?? 3.6 : 15, z: (p ?? f).z, town: !!p, own: -2 - town.indexOf(p), rank: p ? (p.href ? 2 : 1) : 0 }; }); // the ways in go first
  const hidden = (s) => { if (cam.y > 12) return false; const d = [s.x - cam.x, s.y - cam.y, s.z - cam.z]; return meets(cam.x, cam.y, cam.z, d, 1 - 1.5 / Math.hypot(...d), s.own).i !== -1; }; // down in the streets a wall hides the names behind it
  function sign(show) {
    const kept = [], bar = 54, box = (flying ? ui.flying : ui.hud).getBoundingClientRect();
    for (const { s, p: [x, y, q] } of signs.map((s) => ({ s, p: onScreen(s.x, s.y, s.z) })).sort((a, b) => b.s.rank - a.s.rank || a.p[2] - b.p[2])) {
      const l = clamp(x - s.w / 2, 8, Math.max(8, w - s.w - 8)), here = show && q > 4 && (!s.town || q < 260) && x > 0 && x < w && !hidden(s);
      const free = (t) => t > bar && t < h && !(l < box.right + 6 && l + s.w > box.left - 6 && t < box.bottom && t + 30 > box.top)
        && (flying || !stops.some((b) => l < b.right && t + 30 > b.top - scrollY && t < b.end - scrollY)) && kept.every((k) => Math.abs(k[1] - t) > 30 || l > k[0] + k[2] + 6 || l + s.w + 6 < k[0]);
      const t = (s.town ? [0, -32, 32, -64, 64, 96] : [0]).map((step) => y - 26 + step).find(free), ok = here && t !== undefined; // the town's signs make room for each other
      if (ok) { kept.push([l, t, s.w]); s.el.style.transform = `translate(${l.toFixed(1)}px, ${t.toFixed(1)}px)`; }
      if (ok !== s.on) { s.on = ok; s.el.style.visibility = ok ? 'visible' : 'hidden'; }
    }
  }

  /* ---- what the people say, one at a time and only from close by: two who met and stopped, or one who rests. The numbers are the catalog's ---- */
  const HEARD = 9, some = (list) => list[Math.floor(Math.random() * list.length)], called = (i) => names[i].split('/').pop(), stars = (n) => `${n.toLocaleString('en-US')} star${n === 1 ? '' : 's'} this week`;
  let talk = null, hush = 1, risers;
  function words(p, two) {
    risers ??= plan.cars.slice(0, 200).map(([i, , , n]) => [called(i), n]).filter(([name], k, all) => name.length < 23 && all.every(([other], j) => j === k || other !== name)); // a name that two refs share says nothing
    const [name, n] = some(risers); if (two) return [`Seen ${name}?`, `Yeah. ${stars(n)}.`];
    let i = -1; for (let r = 1; r < 4 && i < 0; r++) for (const [a, b] of [[r, r], [-r, r], [r, -r], [-r, -r]]) i = Math.max(i, cell(p.x + a, p.z + b));
    const f = i >= 0 && plan.fields[raw.getUint8(i * 8 + 5)];
    return [some([`${name} got ${stars(n)}.`, `${called(some(plan.newest))} just moved in.`, ...(f ? [`${f.n.toLocaleString('en-US')} refs on this island. All ${f.name === 'AI' ? 'AI' : f.name.toLowerCase()}.`] : [])])];
  }
  /** Where somebody's head is on the screen, if one can see it from here. */
  function head(p) {
    const y = p.y + 0.42, d = [p.x - cam.x, y - cam.y, p.z - cam.z]; if (Math.hypot(...d) > HEARD) return null;
    const [sx, sy, q] = onScreen(p.x, y, p.z); return q > 0.3 && sx > 20 && sx < w - 20 && sy > 110 && sy < h - 20 && meets(cam.x, cam.y, cam.z, d, 1).i === -1 ? [sx, sy] : null;
  }
  function chat(dt) {
    const { says } = ui; if (!flying || !names || cam.y > HEARD) talk = null;
    else if (!talk && (hush -= dt) <= 0) {
      hush = 0.5; const close = living.folk.filter((p) => p.kind === 'walker' && p.rests && head(p)), pairs = close.filter((p) => p.met > TALK && p.look?.look === p && p.look.rests), p = some(pairs.length ? pairs : close);
      if (pairs.length) p.met = p.look.met = TALK + 8; // they stay until both have spoken
      if (p) talk = { who: pairs.length ? [p, p.look] : [p], lines: words(p, pairs.length), n: 0, t: 0 };
    }
    if (talk && (talk.t += dt) > 3.6) { talk.t = 0; if (++talk.n === talk.lines.length) { talk = null; hush = 2 + Math.random() * 4; } }
    const at = talk && head(talk.who[talk.n]); says.hidden = !at; if (!at) return;
    if (says.textContent !== talk.lines[talk.n]) says.textContent = talk.lines[talk.n];
    says.style.transform = `translate(${clamp(at[0] - says.offsetWidth / 2, 8, Math.max(8, w - says.offsetWidth - 8)).toFixed(1)}px, ${(at[1] - says.offsetHeight - 10).toFixed(1)}px)`;
  }

  /* ---- one frame. It repeats while the city lives: not with reduced motion, not in a hidden tab, not under a sheet that fills the screen ---- */
  const LOG = Math.log2(N) + 1, count = ui.count.textContent, keys = new Set();
  let raf = 0, last = 0, odd = 0, born = root.classList.contains('start') && !still ? performance.now() : 0, sky = null, slow = 0, seen = 0;
  const covered = () => !flying && stops.some((b) => b.left <= 0 && b.right >= w && b.top - scrollY <= 60 && b.end - scrollY >= innerHeight);
  const alive = () => !still && !document.hidden && !covered();

  function frame(now) {
    raf = 0; if (coarse && (odd ^= 1) && !still) { raf = requestAnimationFrame(frame); return; } // phones: 30 frames a second
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016), live = alive(), flow = live ? dt * (riding?.spin ? 0.03 : 1) : 0; last = now; pace(dt);
    if (live) { time += flow; living.step(flow, craft && { ...craft, ...(craft.kind === 'car' && { l: 0.47, w: 0.21, dx: Math.sin(craft.yaw), dz: -Math.cos(craft.yaw) }) }, high); send(); hop(flow); if (riding?.v.kind === 'car') think(flow); }
    if (craft ? craft.kind === 'foot' : riding?.v.kind !== 'car') dial(''); around = craft ? living.cars.filter((c) => Math.abs(c.x - craft.x) + Math.abs(c.z - craft.z) < 3) : [];
    let busy = steer(dt), grow = LOG + 1; if (mend(dt)) busy = true; if (!flying) rail();
    if (born) {
      const t = Math.min(1, (now - born) / RISE), k = smooth(t); grow = mix(3, LOG + 1, t); busy = true;
      Object.assign(cam, goal, orbit({ x: mix(plan.w / 2, aim.x, k), z: mix(plan.d / 2, aim.z, k), r: 40 * (aim.r / 40) ** t + Math.sin(t * Math.PI) * 130, yaw: mix(-1.2, aim.yaw, k), pitch: mix(-1.2, aim.pitch, k) }));
      ui.count.textContent = Math.min(N, 2 ** Math.floor(grow)).toLocaleString('en-US'); if (t === 1) settle();
    } else if (trip) {
      const t = clamp((now - trip.at) / trip.ms, 0, 1), k = smooth(t); busy = true;
      for (const a in goal) cam[a] = mix(trip.from[a], goal[a], k); cam.y += Math.sin(t * Math.PI) * trip.lift; if (t === 1) trip = null;
    } else if (craft || riding) Object.assign(cam, goal); // it moves smoothly by itself
    else {
      const k = still && !flying ? 1 : 1 - Math.exp(-dt * (flying ? 14 : 5));
      for (const a in goal) { const d = goal[a] - cam[a]; if (Math.abs(d) > (a[0] === 's' ? 0.0005 : 0.002)) { cam[a] += d * k; busy = true; } else cam[a] = goal[a]; }
    }
    matrix(); find(); draw(grow); sign(!born); label(); chat(flow);
    if ((busy || live) && !raf) raf = requestAnimationFrame(frame);
  }
  /** Fewer pixels when a second of frames came too slowly. */
  function pace(dt) { slow += dt; if (++seen < 60) return; if (slow / seen > (coarse ? 0.045 : 0.024) && ratio > 1) { ratio = Math.max(1, ratio - 0.5); measure(); } slow = seen = 0; }

  /** Street lamps and names over the doors, near the ground only. */
  function closer() {
    if (cam.y > 34) { if (close.x < 1e9) { close.x = 1e9; for (const k of ['solid', 'light', 'letters']) close[k].set(none); } return; }
    if (Math.hypot(cam.x - close.x, cam.z - close.z) < 5 && close.ids === names) return; Object.assign(close, { x: cam.x, z: cam.z, ids: names });
    const got = closeBy(plan, cam, { cell, wide: (i) => small(i).wide, eaves: (i) => small(i).eaves, name: names && ((i) => names[i]?.replace(/^\w+:/, '').split('/').pop()) }); for (const k in got) close[k].set(got[k]);
  }
  /** The map of shadows, again when the sun or the moon has moved on. */
  let castAt = '', shadow = new Float32Array(16);
  function shade([x, y, z]) {
    const key = [x, y, z].map((v) => v.toFixed(2)).join(); if (key === castAt) return; castAt = key;
    const flat = Math.hypot(x, z), R = [z / flat, 0, -x / flat], U = [-x * y / flat, flat, -z * y / flat], L = [-x, -y, -z], ends = []; for (const a of [-4, plan.w + 4]) for (const b of [0, 27]) for (const c of [-4, plan.d + 4]) ends.push([a, b, c]);
    for (const [row, A] of [R, U, L].entries()) { const s = ends.map((e) => e[0] * A[0] + e[1] * A[1] + e[2] * A[2]), lo = Math.min(...s), hi = Math.max(...s); for (let c = 0; c < 3; c++) shadow[c * 4 + row] = (2 * A[c]) / (hi - lo); shadow[12 + row] = -(hi + lo) / (hi - lo); } shadow[15] = 1;
    cast(() => {
      let p = programs.castBuildings; p.use(); gl.uniformMatrix4fv(p.u('vp'), false, shadow); gl.uniform1f(p.u('grow'), LOG + 1); buildings.draw(66);
      p = programs.castParts; p.use(); gl.uniformMatrix4fv(p.u('vp'), false, shadow); gl.uniform1f(p.u('grow'), 1); gl.uniform1f(p.u('solid'), 1); gl.uniform3f(p.u('stand'), 0, 0, 0); gl.uniform2f(p.u('way'), 1, 0); gl.uniform3f(p.u('tilt'), 0, 0, 1); things.draw();
    });
  }

  /** A place on a craft, or with `flat` a direction, out in the city: the same sum as posed() in gl.js. */
  const posed = (s, [x, y, z], flat) => { const [cr, sr, cn, sn, dx, dz] = [Math.cos(s.roll), Math.sin(s.roll), Math.cos(s.nose), Math.sin(s.nose), Math.sin(s.yaw), -Math.cos(s.yaw)]; [y, z] = [y * cr - z * sr, z * cr + y * sr]; [x, y] = [x * cn - y * sn, y * cn + x * sn]; return [x * dx - z * dz + (flat ? 0 : s.x), y + (flat ? 0 : s.y), x * dz + z * dx + (flat ? 0 : s.z)]; };
  /** The lamps of the craft for lit() in gl.js. */
  function torches(night) {
    const [at, to, edge, middle, reach, strength] = LAMPS[craft?.kind] ?? [[[0, 0, 0]], [[1, 0, 0]], 1, 1, 1, 0], both = (list, flat) => [list[0], list[1] ?? null].flatMap((v) => (!v ? [0, 0, 0] : craft ? posed(craft, v, flat) : v)), size = Math.hypot(...to[0]);
    return { at: both(at), to: both(to, true).map((v) => v / size), how: [edge, middle, reach, strength * ramp(0.45, 0.9, night)] };
  }

  /** What a drift leaves behind: marks of the back wheels that glow and fade like the phosphor, and a little smoke. */
  function skid() {
    const s = craft, now = performance.now() / 1000, last = skids.at(-1); if (!skids.length && !s?.side) return;
    const far = last ? Math.hypot(last.x - s.x, last.z - s.z) : 9;
    if (s?.kind === 'car' && Math.abs(s.side) > 1.2 && s.y <= world.floor(s.x, s.z) + 0.02 && far > 0.14) skids.push({ x: s.x, z: s.z, at: now, on: far < 1.5, wheels: [-0.19, 0.19].map((z) => posed(s, [-0.28, 0, z])) });
    while (skids.length && (now - skids[0].at > 6 || skids.length > 160)) skids.shift();
    const marks = parts(), smoke = lights();
    for (const [n, { at, on, wheels }] of skids.entries()) for (const [k, [x, y, z]] of wheels.entries()) {
      const age = now - at, [a, , c] = (on && skids[n - 1]?.wheels[k]) || [x, y, z], puff = age / 1.3, turn = n * 2.4 + k; // from the mark before to this one
      marks.on([(x + a) / 2, y + 0.008, (z + c) / 2])(0, 0, 0, Math.hypot(x - a, z - c) + 0.04, 0.004, 0.04, '#ffffff', { yaw: Math.atan2(z - c, x - a), glow: 0.3 * (1 - age / 6) });
      if (puff < 1) smoke.on([x + Math.sin(turn) * puff * 0.3, y, z + Math.cos(turn) * puff * 0.3])(0, 0.02 + puff * 0.12, 0, 0, 0.3 + puff * 0.6, 0, 0.1 + puff * 0.24, 0.14 + puff * 0.3, '#e8f0ff', { glow: 0.3 * (1 - puff) ** 2 });
    }
    trail.solid.set(marks.data()); trail.light.set(smoke.data());
  }

  /** A crash of the helicopter: the houses around it break off, lie low for a while, and grow back on their own. */
  const hurt = new Map(), bits = [], rubble = make.parts(none), FALL = 0.35, LOW = 8, GROW = 5;
  function crash({ x, y, z, yaw, v }) {
    const at = performance.now() / 1000, rand = (a, b) => a + Math.random() * (b - a), ahead = v < 0 ? 0.8 : 0; x += Math.sin(yaw) * ahead; z -= Math.cos(yaw) * ahead; // v < 0: it has bounced off a wall
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      const i = cell(x + a, z + b); if (i < 0) continue; const far = Math.hypot(X(i) + 0.5 - x, Z(i) + 0.5 - z); if (far > 3) continue;
      const is = raw.getUint8(i * 8 + 4), to = Math.min(is, Math.max(3, Math.round(far < 1.9 ? (y - 0.6) * 12 * rand(0.5, 0.85) : is * rand(0.55, 0.9)))), color = plan.fields[raw.getUint8(i * 8 + 5)].color;
      hurt.set(i, { full: hurt.get(i)?.full ?? is, from: is, to, at });
      for (let n = Math.min(26, Math.ceil((is - to) / 4)); n > 0; n--) { const turn = rand(0, 6.3), out = rand(1, 4.5); bits.push({ x: X(i) + rand(0.1, 0.9), y: 0.3 + rand(to, is) / 12, z: Z(i) + rand(0.1, 0.9), dx: Math.sin(turn) * out, dy: rand(0, 5), dz: Math.cos(turn) * out, size: rand(0.1, 0.5), turn, color: n % 7 ? color : '#ffffff', glow: n % 7 ? 0 : 0.7, at }); }
    }
    bits.splice(0, bits.length - 400);
  }
  /** Moves the ruins and the pieces on. True while there are any. */
  function mend(dt) {
    if (!hurt.size && !bits.length) return false; const now = performance.now() / 1000;
    for (const [i, h] of hurt) {
      const t = now - h.at, k = clamp((t - LOW) / GROW, 0, 1), v = t < LOW ? mix(h.from, h.to, Math.min(1, t / FALL) ** 2) : mix(h.to, h.full, smooth(k));
      raw.setUint8(i * 8 + 4, Math.round(v)); buildings.part(i * 8, new Uint8Array(bytes, i * 8, 8));
      if (!h.lies && t > FALL) h.lies = castAt = ' '; if (k === 1) { hurt.delete(i); castAt = ''; } // new shadows when it lies and when it stands again
    }
    const all = parts();
    for (const b of bits) {
      b.dy -= 13 * dt; b.x += b.dx * dt; b.z += b.dz * dt; b.y += b.dy * dt; const floor = high(b.x, b.z); if (b.y < floor && b.dy < 0) { b.y = floor; b.dy *= -0.3; b.dx *= 0.5; b.dz *= 0.5; }
      const size = b.size * clamp((3 - now + b.at) * 1.5, 0, 1); all.on([b.x, b.y, b.z])(0, 0, 0, size, size, size, b.color, { yaw: b.turn + b.dx * (now - b.at), glow: b.glow });
    }
    rubble.set(all.data()); while (bits.length && now - bits[0].at > 3) bits.shift(); if (!bits.length) rubble.set(none);
    return true;
  }

  function draw(grow) {
    const over = heaven(new Date(), [10, 22][sky]); shade(over.light); closer(); skid(); const through = !coarse || ascii; if (through) (lens ??= makeLens(gl, { samples: coarse ? 0 : 4, sheet })).begin(); else gl.viewport(0, 0, cv.width, cv.height);
    const lamp = craft ? [craft.x, craft.z, { foot: 0.13, car: 0.62, helicopter: 0.95, jet: 1.2 }[craft.kind], craft.y + 0.02] : [0, 0, 0, -9]; // what the visitor steers darkens the ground under it
    const night = mix(0.45, 1, sky ?? nightAt(new Date())), haze = ink.map((v) => v * mix(0.42, 0.09, night)), up = born ? clamp((grow - LOG + 2) / 3, 0, 1) : 1, torch = torches(night);
    const use = (p) => { p.use(); gl.uniformMatrix4fv(p.u('vp'), false, vp); gl.uniform3f(p.u('eye'), cam.x, cam.y, cam.z); gl.uniform3fv(p.u('haze'), haze); gl.uniform3fv(p.u('ink'), ink); gl.uniform1f(p.u('sharp'), view.sharp); gl.uniform1f(p.u('night'), night); gl.uniform1f(p.u('time'), time); gl.uniform1f(p.u('grow'), up); gl.uniform2f(p.u('mid'), plan.w / 2, plan.d / 2); gl.uniformMatrix4fv(p.u('fromSun'), false, shadow); gl.uniform3fv(p.u('orb'), over.light); gl.uniform4fv(p.u('under'), lamp); gl.uniform3fv(p.u('lampAt'), torch.at); gl.uniform3fv(p.u('lampTo'), torch.to); gl.uniform4fv(p.u('lamps'), torch.how); gl.uniform1f(p.u('full'), +(up === 1)); return p; };
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let p = use(programs.buildings); gl.uniform1f(p.u('grow'), grow); gl.uniform3fv(p.u('pal'), palette); gl.uniform1f(p.u('pick'), craft?.kind === 'foot' ? -1 : hand.block); buildings.draw(66);
    const put = (x, y, z, dx = 1, dz = 0, roll = 0, nose = 0, size = 1) => { gl.uniform3f(p.u('stand'), x, y, z); gl.uniform2f(p.u('way'), dx, dz); gl.uniform3f(p.u('tilt'), roll, nose, size); };
    const body = craft && bodies[craft.kind], hold = () => put(craft.x, craft.y, craft.z, Math.sin(craft.yaw), -Math.cos(craft.yaw), craft.roll, craft.nose);
    p = use(programs.parts); put(0, 0, 0); things.draw(); close.solid.draw(); trail.solid.draw(); rubble.draw();
    if (body) { hold(); body.solid.draw(); }
    for (const v of walkers) { put(v.x, 0.3 + v.lift, v.z, v.dx, v.dz, 0, 0, v.size); v.body.draw(); }
    p = use(programs.movers); gl.uniform1f(p.u('beam'), 0); movers.draw();
    p = use(programs.ground); gl.uniform1f(p.u('spread'), born ? Math.sqrt(2 ** grow) * 1.9 : 1e6);
    for (const rim of [0, 1]) { gl.uniform1f(p.u('rim'), rim); ground.draw(30); }
    gl.disable(gl.CULL_FACE); use(programs.sign); close.letters.draw(6);
    const orbs = () => { gl.uniform3fv(p.u('sun'), over.sun); gl.uniform3fv(p.u('moon'), over.moon); gl.uniform1f(p.u('phase'), over.phase); };
    use(programs.cloud); clouds.draw(30);
    p = use(programs.sea); orbs(); make.plain();
    p = use(programs.sky); orbs(); for (const k of ['ahead', 'across', 'above']) gl.uniform3fv(p.u(k), view[k]); make.plain();
    gl.enable(gl.BLEND); gl.depthMask(false); use(programs.fall); falls.draw(6); p = use(programs.movers); gl.uniform1f(p.u('beam'), 1); roads.draw(6);
    p = use(programs.beams); gl.uniform1f(p.u('reach'), craft?.kind === 'helicopter' ? clamp((craft.y - world.floor(craft.x + Math.sin(craft.yaw) * craft.y * 0.5, craft.z - Math.cos(craft.yaw) * craft.y * 0.5)) / 9 + 0.05, 0.05, 5) : 1);
    if (body) { hold(); body.light.draw(6); } put(0, 0, 0); gl.uniform1f(p.u('reach'), 1); beams.draw(6); if (night > 0.8) close.light.draw(6); gl.uniform1f(p.u('night'), 1); found.draw(6); trail.light.draw(6);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); if (through) lens.end(letters());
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
  const held = (c) => +keys.has(c);
  function steer(dt) {
    if (craft) { const on = step(craft, held, dt, world); if (craft.hit) { crash(craft); if (!still) craft.jolt = 1; } sit(craft, dt); return on || keys.size > 0; }
    if (keys.size) { riding = trip = null; const s = (9 + goal.y * 0.95) * (held('run') ? 2 : 1) * dt; move((held('f') - held('b')) * s, clamp(held('r') + held('R') - held('l') - held('L'), -1, 1) * s, (held('u') - held('d')) * s); return true; }
    if (!riding) return false;
    if (riding.spin) { const t = clamp((performance.now() - riding.spin) / 6000, 0, 1); riding.yaw = smooth(t) * Math.PI * 2; if (t === 1) riding.spin = riding.yaw = 0; }
    const { v } = riding; riding.way += short(heading(v) - riding.way) * (1 - Math.exp(-dt * 3.5)); const yaw = riding.way + riding.yaw, sx = Math.sin(yaw) * v.back, sz = Math.cos(yaw) * v.back;
    let k = 0.25; while (k < 1 && high(v.x - sx * (k + 0.1), v.z + sz * (k + 0.1)) < v.y + v.up * k - 0.2) k += 0.05; // as far behind as the houses leave room
    riding.near += (k - riding.near) * (1 - Math.exp(-dt * (k < riding.near ? 22 : 3))); const n = riding.near;
    Object.assign(goal, { x: v.x - sx * n, y: v.y + v.up * n, z: v.z + sz * n, yaw, pitch: riding.pitch }); return true;
  }
  /** The camera of a craft: in the head of a walker, or behind the machine and never inside a building. */
  function sit(s, dt) {
    const c = CRAFT[s.kind]; if (!c.back) { Object.assign(goal, { x: s.x, y: s.y + c.up, z: s.z, yaw: s.yaw, pitch: s.tip, roll: 0 }); return; }
    if (!fingers.size && Math.abs(s.v) > 1) s.look -= Math.sin(s.look / 2) * 2 * (1 - Math.exp(-dt * 1.2)); // on the move the view comes back behind it
    const slip = s.kind === 'car' && s.side ? Math.atan2(s.side, Math.max(1, Math.abs(s.v))) : 0; s.way += (s.yaw + slip * 0.7 - s.way) * (1 - Math.exp(-dt * c.ease)); // in a drift it looks to where the car goes
    const yaw = s.way + s.look, eye = s.y + c.up, to = (p) => [Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p)], tilt = (up) => clamp(c.tilt + s.tip - up, -1.5, 0.6);
    const room = (p) => { const [x, y, z] = to(p); let d = 0; while (d < s.far && high(s.x - x * (d + 0.6), s.z - z * (d + 0.6)) < eye - y * (d + 0.6) - 0.25) d += 0.2; return d; };
    let up = 0; while (up < 1.2 && room(tilt(up)) < Math.min(s.far, c.back) * 0.7) up += 0.2; // with a wall behind it the camera looks over the roof
    s.rise += (up - s.rise) * (1 - Math.exp(-dt * 3)); const pitch = tilt(s.rise), free = room(pitch), [x, y, z] = to(pitch);
    s.near += (Math.min(free, s.far) - s.near) * (1 - Math.exp(-dt * (free < s.near ? 22 : 3)));
    Object.assign(goal, { x: s.x - x * s.near, y: Math.max(0.5, eye - y * s.near), z: s.z - z * s.near, yaw, pitch, roll: s.roll * c.lean + (s.jolt > 0.01 ? Math.sin(performance.now() / 14) * (s.jolt *= Math.exp(-dt * 5)) * 0.05 : 0) });
    const text = `${s.kind === 'car' ? '' : `ALT ${String(Math.round(s.y * 10)).padStart(4, '0')} `}SPD ${String(Math.round(Math.abs(s.v) * 10)).padStart(3, '0')} HDG ${String(((Math.round((s.yaw * 180) / Math.PI) % 360) + 360) % 360).padStart(3, '0')}${Math.abs(slip) > 0.15 ? ` DRIFT ${String(Math.round(Math.abs(slip) * 57.3)).padStart(2, '0')}` : ''}`;
    if (++ticks % 5 === 0) dial(text);
  }
  let ticks = 0;
  /** Gets into one of WAYS, from wherever the view or the last craft is. */
  function take(kind) {
    fly(true); if (kind === (craft?.kind ?? 'look') && !riding) return; load(); hand.px = -1; riding = null; const c = CRAFT[kind], was = craft, from = { ...cam }; ui.mode(kind); craft = null; goal.roll = 0;
    if (!c) { Object.assign(goal, cam, { roll: 0 }); move(-6, 0, 3); wake(); return; }
    const tip = cam.pitch - (c.back > 6 ? 0 : 0.16), ahead = [Math.sin(cam.yaw) * Math.cos(tip), Math.sin(tip), -Math.cos(cam.yaw) * Math.cos(tip)], s = { kind, r: c.r, x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, v: 0, side: 0, vy: 0, turn: 0, roll: 0, nose: 0, look: 0, tip: 0, rise: 0, far: c.back, near: c.back };
    if (was) Object.assign(s, { x: was.x, y: was.y, z: was.z, yaw: was.yaw }); else { const t = kind === 'foot' || kind === 'car' ? clamp(ahead[1] < -0.04 ? cam.y / -ahead[1] : 20, 0, 75) : 9; s.x += ahead[0] * t; s.y += ahead[1] * t; s.z += ahead[2] * t; } // on the ground one lands where one looks
    if (kind === 'foot' || kind === 'car') { if (!was || world.floor(s.x, s.z) > 0.3 || was.y > 1.5) { const land = (x, z, yaw) => street(plan, x, z, yaw, kind === 'car' ? 0.42 : 0.84), at = land(s.x, s.z, s.yaw), all = [0, 1.3, -1.3, 2.6, -2.6, 3.9, -3.9].map((k) => land(at.x + Math.sin(at.yaw) * k, at.z - Math.cos(at.yaw) * k, at.yaw)), mid = (v) => Math.abs(((v + 4.5) % 9) - 4.5); Object.assign(s, all.find((p) => Math.max(mid(p.x), mid(p.z)) > 2.4 && living.cars.every((c) => Math.hypot(c.x - p.x, c.z - p.z) > 1.4)) ?? all[0]); } s.y = high(s.x, s.z); } // not on a crossing, and not on another car
    else { s.y = Math.max(s.y, high(s.x, s.z) + (kind === 'jet' ? 9 : 1.5)); if (kind === 'jet') s.v = 44; }
    s.way = s.yaw; craft = s; sit(s, 0); const far = Math.hypot(goal.x - from.x, goal.y - from.y, goal.z - from.z); trip = still ? null : { from, at: performance.now(), ms: clamp(500 + far * 22, 700, 2400), lift: 0 }; wake();
  }
  const leave = () => { if (craft) { craft = null; goal.roll = 0; ui.mode('look'); } };
  function fly(go) {
    if (go === flying) return; settle(); leave(); flying = go; riding = trip = null; keys.clear(); root.classList.toggle('fly', go); ui.flying.hidden = !go; hand.px = -1;
    if (go) { load(); Object.assign(goal, cam, { sx: 0, sy: 0 }); if (!still) move(12, 0, 0); if (!typing(document.activeElement)) ui.flying.focus({ preventScroll: true }); } else ui.fly.focus({ preventScroll: true });
    measure(); wake();
  }
  /** A longer flight to a new view, over the roofs. */
  function travel(view) {
    fly(true); leave(); riding = null; const from = { ...cam }; Object.assign(goal, orbit(view), { sx: 0, sy: 0 });
    goal.yaw = from.yaw + short(goal.yaw - from.yaw);
    const far = Math.hypot(goal.x - from.x, goal.z - from.z); if (still) Object.assign(cam, goal); else trip = { from, at: performance.now(), ms: 700 + far * 7, lift: far * 0.16 }; wake();
  }

  on(ui.fly, 'click', () => fly(true)); on(ui.land, 'click', () => fly(false));
  // before the terminal hears it: Escape closes the terminal first, and leaves the flight only when none is open
  on(window, 'keydown', (e) => {
    settle(); if (!flying || typing(e.target)) return;
    if (e.key === 'Escape' && !document.querySelector('.term-win')) { if (riding) { riding = null; wake(); } else if (craft) take('look'); else fly(false); return; }
    if (e.metaKey || e.altKey || (/^(Space|Enter)$/.test(e.code) && e.target.closest?.('button, a'))) return; // those keys press the button that has the focus
    const m = MOVE[e.code], way = WAYS[e.key - 1]; if (m) { e.preventDefault(); keys.add(m); wake(); } else if (way) take(way); else if (e.key === 'Enter' && craft?.kind === 'foot') enter();
  }, { capture: true });
  on(window, 'keyup', (e) => keys.delete(MOVE[e.code])); on(window, 'blur', () => keys.clear());
  on(window, 'beforeunload', (e) => { if (flying && keys.has('d') && keys.has('f')) e.preventDefault(); }); // Ctrl and W closes a tab on Windows and Linux: down and forward here
  on(ui.flying, 'click', (e) => { const kind = e.target.closest('[data-way]')?.dataset.way; if (kind) take(kind); if (e.detail && flying) ui.flying.focus({ preventScroll: true }); }); // so that Space goes up and does not press it again
  for (const b of ui.flying.querySelectorAll('[data-hold]')) { let hold; on(b, 'pointerdown', () => { keys.add(hold = b.dataset.hold); wake(); }); for (const end of ['pointerup', 'pointercancel', 'pointerleave']) on(b, end, () => keys.delete(hold)); on(b, 'contextmenu', (e) => e.preventDefault()); }
  on(cv, 'contextmenu', (e) => { if (flying) e.preventDefault(); }); // on a Mac that is Ctrl and a click

  const fingers = new Map(); let moved = 0;
  on(cv, 'pointerdown', (e) => { settle(); moved = 0; fingers.set(e.pointerId, [e.clientX, e.clientY]); if (flying) cv.setPointerCapture(e.pointerId); });
  on(cv, 'pointermove', (e) => {
    if (!e.buttons) fingers.delete(e.pointerId); // let go over a sheet, where the city does not hear it
    const was = fingers.get(e.pointerId);
    if (was && flying) {
      const dx = e.clientX - was[0], dy = e.clientY - was[1], s = 0.02 + goal.y * 0.0022, turn = riding ?? goal; moved += Math.abs(dx) + Math.abs(dy); if (!craft) trip = null;
      if (craft) { const walks = craft.kind === 'foot'; craft[walks ? 'yaw' : 'look'] += dx * 0.0035; craft.tip = clamp(craft.tip - dy * 0.0035, -1.4, walks ? 1.4 : 0.8); }
      else if (fingers.size > 1) { riding = null; const o = [...fingers].find(([k]) => k !== e.pointerId)[1], gap = Math.hypot(e.clientX - o[0], e.clientY - o[1]) - Math.hypot(was[0] - o[0], was[1] - o[1]); move(gap * s * 1.5 + dy * s, -dx * s, 0); }
      else { turn.yaw += dx * 0.0035; turn.pitch = clamp(turn.pitch - dy * 0.0035, -1.5, 0.6); } // the view goes where the hand goes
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
  on(cv, 'wheel', (e) => { if (craft) { e.preventDefault(); craft.far = clamp(craft.far * (1 + e.deltaY * 0.001), CRAFT[craft.kind].back * 0.4, CRAFT[craft.kind].back * 4); wake(); } else if (flying) { e.preventDefault(); riding = trip = null; move(-e.deltaY * (0.02 + goal.y * 0.002), 0, 0); wake(); } }, { passive: false });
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
    if (CRAFT[word]) { take(word); return word === 'foot' ? 'the street' : `the ${word}`; }
    if (word === 'page') { fly(false); return 'the page'; }
    const to = views.find((p) => p.key === word || p.name.toLowerCase() === word) ?? views.find((p) => p.name.toLowerCase().includes(word));
    if (to) travel(to.view); return to?.name;
  }
  async function shine(ids) {
    const ref = new Map((await load())?.map((id, i) => [id, i])), hits = ids.map((id) => ref.get(id)).filter((i) => i !== undefined), all = lights();
    for (const i of hits) { const b = all.on(spot(i)); b(0, 0, 0, 0, 62, 0, 0.6, 0.45, '#ffe45c', { glow: 1.2 }); b(0, 0, 0, 0, tall(i) + 9, 0, 1.5, 1.1, '#ffe45c', { glow: 0.7 }); }
    found.set(all.data());
    if (hits.length) { // see them all, but not from the moon: the largest group near the first hit
      const near = hits.filter((i) => Math.hypot(X(i) - X(hits[0]), Z(i) - Z(hits[0])) < 90), x = near.reduce((s, i) => s + X(i), 0) / near.length, z = near.reduce((s, i) => s + Z(i), 0) / near.length;
      travel({ x, z, r: 34 + 1.5 * Math.max(...near.map((i) => Math.hypot(X(i) - x, Z(i) - z))), yaw: cam.yaw, pitch: -0.5 });
    } else wake();
    return hits.length;
  }
  const inLetters = (on = !ascii) => { ascii = on; ui.ascii(on); wake(); return on; };
  const setSky = (mode) => { sky = { day: 0, night: 1 }[mode] ?? null; wake(); };

  measure(); rail(); Object.assign(cam, goal); root.classList.add('map'); document.fonts.ready.then(() => { measure(); wake(); }); wake();
  const asked1 = location.hash.match(/^#go\/([\w-]+)$/); if (asked1) { settle(); go(asked1[1]); }
  return { go, light: shine, sky: setSky, ascii: inLetters, stop, names: views.map((v) => v.key), look: () => ({ ...cam, time, ratio, flying, riding: riding?.v.kind, craft: craft && { ...craft } }) };
}
