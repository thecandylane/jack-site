// The air guitar's ears: hand landmarks in, strums, single notes, slurs and bends out. Plain numbers only; the camera,
// the hand tracker and the sound live elsewhere, so all of this runs in a test.
//
// A frame is a list of 0 to 2 hands: { points, world }. `points` are the tracker's 21 landmarks in the camera's own
// picture, not mirrored, x and y from 0 to 1. `world` are the same 21 in metres; without them `points` are used.
//
// Nothing has to be chosen before playing. The hand that swings is the strumming hand. Wide swings are chords and small
// ones single notes, more so when the other hand keeps moving. Where that hand is on the neck picks the chord or the
// note, and all of them belong together, so no place on the neck sounds wrong.

const WRIST = 0, PALM = 9; // PALM is the middle finger's knuckle
const PICK = [3, 4, 6, 7, 8]; // the ends of thumb and index finger; the middle of five points shakes less than one tip
const FINGERS = [[6, 8], [10, 12], [14, 16], [18, 20]]; // middle joint and tip, index to little finger

// Open chords, low E string first; null is a string that is not played. They lie along the neck in this order, the first
// one farthest from the body, so their roots climb towards the body as they do on a guitar.
const X = null;
export const CHORDS = [
  { name: 'Em', frets: [0, 2, 2, 0, 0, 0] },
  { name: 'G', frets: [3, 2, 0, 0, 0, 3] },
  { name: 'Am', frets: [X, 0, 2, 2, 1, 0] },
  { name: 'C', frets: [X, 3, 2, 0, 1, 0] },
  { name: 'D', frets: [X, X, 0, 2, 3, 2] },
];
const OPEN = [40, 45, 50, 55, 59, 64]; // E A D G B E as MIDI notes
/** The notes of a chord as MIDI numbers, null for a silent string. */
export const notesOf = (chord) => chord.frets.map((f, i) => (f === null ? null : OPEN[i] + f));

// E minor pentatonic: its five notes fit each of the chords above.
export const SCALE = [0, 3, 5, 7, 10], ROOT = 52;
/** The hand reaches two octaves of it, and three more notes with stretched fingers. */
export const STEPS = 2 * SCALE.length + 3;
/** The MIDI note `step` places up the scale. */
export const noteAt = (step) => ROOT + 12 * Math.floor(step / SCALE.length) + SCALE[step % SCALE.length];

// The knobs. Lengths are in hands (wrist to middle knuckle, 95 mm), so standing nearer or farther changes nothing. Set
// with made-up hands and with two minutes of a real guitar in front of a laptop's camera.
export const TUNING = {
  aspect: 16 / 9, // the picture's width over its height
  lead: 70, // ms: how far ahead a moving hand is followed, to win back part of the camera's delay
  edge: 0.05, // hands: how far past the strings counts as through
  speed: 1, slow: 300, // hands a second, and ms for a swing at that speed: a slower hand passes in silence, on its way back for the next down stroke
  travel: 0.1, // hands: a swing shorter than this is a hand that shakes. On film a still one shakes by 0.01
  wide: 0.3, sure: 0.8, // hands: from here on a swing rings the whole chord and not half of it, and is a chord for certain
  habit: 0.25, tip: [3, 0.12, -0.8], // what a stroke says about chords or solo: for each hand wider than `habit`, for going on as before, for a neck hand that moved
  drift: 3000, // ms: how slowly the strings follow a hand that is not swinging, and the neck a guitar that is tilted
  jump: 25, // hands a second: a hand cannot be faster, so the tracker was wrong about this picture
  gap: 250, // ms: a hand lost for longer than this starts afresh
  rest: 1000, // ms: both hands gone for this long is the end of the song. The next one measures the neck again
  hold: 60, // ms: how long a finger shape must last before it counts
  neck: [0.95, 0.5], // where the neck begins and ends, as parts of the longest reach between the hands so far. Two octaves lie on it
  bend: [0.08, 0.5, 2], // hands of push where a bend begins and ends, and the semitones it reaches
  ring: 4000, // ms: how long after a pick the note can still be bent or hammered
  swap: 4, // wide swings of the neck hand, while the other one rests, that make it the strumming hand
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (dt, over) => 1 - Math.exp(-dt / over);

/** How far the points lie from their middle, seen from the front. */
function spread(p, wide = 1) {
  const x = p.reduce((s, q) => s + q.x * wide, 0) / p.length, y = p.reduce((s, q) => s + q.y, 0) / p.length;
  return Math.sqrt(p.reduce((s, q) => s + (q.x * wide - x) ** 2 + (q.y - y) ** 2, 0));
}
/** The length of a hand in the picture. The tracker's guess in metres gives it for a hand that points at the camera too. */
export function handOf({ points: p, world }, aspect) {
  if (world) return 0.095 * spread(p, aspect) / spread(world);
  return dist({ x: p[WRIST].x * aspect, y: p[WRIST].y }, { x: p[PALM].x * aspect, y: p[PALM].y });
}

/** How many of the four fingers are stretched out. The thumb is left out: the tracker is unsure of it on a fist. */
export const fingersUp = (p) => FINGERS.filter(([joint, tip]) => dist(p[tip], p[WRIST]) > 1.1 * dist(p[joint], p[WRIST])).length;

/** When each string sounds after the first one, in ms: a fast strum is tight, a slow one rolls. The way up only catches the high strings. */
export function rake(notes, { dir, speed, strings = 6 }) {
  const step = clamp(40 / speed, 3, 18), order = notes.map((n, i) => [n, i]).filter(([n]) => n !== null);
  return (dir === 'up' ? order.reverse().slice(0, 4) : order).slice(0, strings).map(([note, string], i) => ({ note, string, after: i * step }));
}

/** A value that changes only after it has been the same for `hold` ms. */
function steady(first) {
  let now = first, next = first, since = 0;
  return (v, t, hold) => {
    if (v !== next) { next = v; since = t; }
    if (next !== now && t - since >= hold) now = next;
    return now;
  };
}

/** Counts the wide swings of one hand, up and down, in the last two seconds. */
function swings() {
  let top = null, dir = 0, wide = [];
  return (y, size, t) => {
    if (top === null) top = y;
    else if ((y - top) * dir > 0) top = y;
    else if (Math.abs(y - top) > 0.4 * size) { dir = Math.sign(y - top); top = y; wide.push(t); }
    wide = wide.filter((w) => t - w < 2000);
    return wide.length;
  };
}

/** One player. Call frame() for every camera picture, with its time in ms; it says what was played. */
export function createPlayer(settings = {}) {
  const T = { ...TUNING, ...settings };
  const seen = { strum: null, fret: null }; // where each hand was last: { x, y, t }
  const shape = steady(0);
  let fingers = 0;
  let lefty = false, busy = null; // which hand strums: the right one, until the left one is seen to do it
  let line = null, turn = null, side = 0, last = null; // the strings' height, where the swing last turned, the pick's side (-1 above, 1 below) and last spot
  let body = null, size = null, reach = 0; // where the guitar's body is, a hand's length, the longest way between the hands
  let place = 0, zone = 0; // where the neck hand is, in scale notes and in chords
  let neck = null; // which way the neck points, as { x, y } of length 1. A guitar is seldom held level
  let held = null; // the single note that rings: { step, x, y, t }
  let mood = 0, spotted = null; // above 0 the player strums chords, below 0 it is a solo; and the place on the neck at the last stroke
  let home = null, string = 0; // the chord strummed last while the hand is still on it, and its string picked last
  let way = 0, out = 0; // which side the string is pushed to, and when it was last off its place

  /** The hand that swings while the other one rests is the strumming hand. */
  function hands2(a, b, t) {
    busy ??= [swings(), swings()];
    const [l, r] = [a, b].map((h, i) => busy[i](h.points[WRIST].y, handOf(h, T.aspect), t)), strums = lefty ? r : l, frets = lefty ? l : r;
    if (frets >= T.swap && !strums) { lefty = !lefty; busy = line = neck = held = home = last = null; reach = 0; }
  }
  // Which hand is which goes by place, not by the tracker's left/right label, which flips when a hand turns over. In the
  // camera's own picture a right-handed player's strumming hand is on the left.
  function sort(hands, t) {
    const at = (h) => h.points[WRIST].x;
    if (hands.length > 1) {
      const [a, b] = [...hands].sort((p, q) => at(p) - at(q));
      hands2(a, b, t);
      return lefty ? { strum: b, fret: a } : { strum: a, fret: b };
    }
    const [h] = hands;
    if (!h) return {};
    const w = h.points[WRIST], away = (s) => (s && t - s.t < 1000 ? Math.hypot(s.x - w.x, s.y - w.y) : Infinity);
    const s = away(seen.strum), f = away(seen.fret);
    const strums = s === f ? (at(h) < 0.5) !== lefty : s < f; // neither was seen lately: go by the half it is in
    return strums ? { strum: h } : { fret: h };
  }

  /** Did a hand at height y, moving by v, go through the strings? */
  function cross(y, v, t) {
    const at = y + v * T.lead, off = (at - line) / size, travel = Math.abs(at - turn) / size;
    const now = off > T.edge ? 1 : off < -T.edge ? -1 : side, speed = Math.abs(v) * 1000 / size;
    if (now === side) return null;
    side = now;
    return speed >= T.speed && travel >= T.travel && travel / speed * 1000 <= T.slow && Math.sign(v) === now ? { dir: now > 0 ? 'down' : 'up', speed, travel, at: t } : null;
  }

  /** The strumming hand blurs when it is fastest, so the tracker often loses it in the middle of a stroke. It goes on as it went. */
  const coast = (t) => (last && t - last.t <= T.gap ? cross(last.y + last.v * (t - last.t), last.v, t) : null);

  /** Follows the strumming hand and finds the strings: they lie in the middle of its swing. */
  function listen(h, t) {
    const p = h.points, hand = handOf(h, T.aspect);
    if (!(hand > 0)) return null;
    const y = PICK.reduce((sum, k) => sum + p[k].y, 0) / PICK.length;
    const dt = last ? t - last.t : Infinity, x = p[WRIST].x * T.aspect;
    if (dt <= 0) return null; // the same picture twice
    if (dt > T.gap) { line = turn = y; side = 0; last = { y, t, v: 0 }; body = { x, y: p[WRIST].y }; size = hand; return null; }
    const v = (y - last.y) / dt; // picture heights per ms
    if (Math.abs(v) * 1000 > T.jump * size) return coast(t);
    if (v * last.v < 0) { // the hand turned round
      if (Math.abs(last.y - turn) > 3 * T.edge * hand) line += ((last.y + turn) / 2 - line) * 0.6;
      turn = last.y;
    }
    last = { y, t, v: v || last.v };
    line += (y - line) * ease(dt, T.drift);
    body.x += (x - body.x) * ease(dt, 1000);
    body.y += (p[WRIST].y - body.y) * ease(dt, T.drift); // slower, because this is the way it swings
    size += (hand - size) * ease(dt, 1000);
    return cross(y, v, t);
  }

  /** Follows the line from the body to the fretting hand. It turns slowly, so a push across the neck does not count as a turn. */
  function aim(t) {
    const x = seen.fret.x * T.aspect - body.x, y = seen.fret.y - body.y, d = Math.hypot(x, y);
    if (d < size) return; // hands this close say nothing about the neck
    reach += Math.max(0, d - reach) * (reach ? ease(t - neck.t, 200) : 1); // only ever longer, and one wrong picture hardly counts
    const k = neck ? ease(t - neck.t, T.drift) : 1, nx = (neck?.x ?? 0) * (1 - k) + k * x / d, ny = (neck?.y ?? 0) * (1 - k) + k * y / d, l = Math.hypot(nx, ny) || 1;
    neck = { x: nx / l, y: ny / l, t };
  }

  /** How far the ringing string is pushed across the neck, in semitones. Both ways raise it, as on a guitar. */
  function bent(t) {
    if (!held || !neck || t - held.t > T.ring) return 0;
    const [from, to, most] = T.bend;
    const push = (neck.x * (seen.fret.y - held.y) - neck.y * (seen.fret.x - held.x) * T.aspect) / size;
    // A shaking hand is vibrato: only the side it went to first raises the note, or it would wobble twice as fast as the hand.
    if (Math.abs(push) > from) { way ||= Math.sign(push); out = t; } else if (t - out > 250) way = 0;
    return most * clamp((way * push - from) / (to - from), 0, 1);
  }

  const NOTES = 2 * SCALE.length;
  /** Where n places on the neck lie in the picture, low to high, or null before both hands were seen. */
  function marks(n) {
    if (!neck) return null;
    const [from, to] = T.neck;
    return Array.from({ length: n }, (_, i) => { const far = (from + (to - from) * (i + 0.5) / n) * reach; return { x: (body.x + neck.x * far) / T.aspect, y: body.y + neck.y * far }; });
  }

  /** Which of n places the neck hand is at; `was` is its last one. A shaking hand stays where it is. */
  function spot(was, n) {
    if (!neck) return was;
    const [from, to] = T.neck, d = (seen.fret.x * T.aspect - body.x) * neck.x + (seen.fret.y - body.y) * neck.y;
    const at = (d / reach - from) / (to - from) * n;
    return at < was - 0.25 || at > was + 1.25 ? clamp(Math.floor(at), 0, n - 1) : was;
  }
  /** The scale note under the neck hand. Each stretched finger after the first one adds a note. */
  const step = () => place + Math.max(0, fingers - 1);

  /** What a swing through the strings plays. */
  function strike(hit, t) {
    // Chords or a solo? Nobody says so, and one stroke alone does not show it. So each stroke tips the scales a little:
    // a wide swing towards chords, a small one and a neck hand on the move towards a solo. While that hand stays, so does the answer.
    const [width, stays, moves] = T.tip;
    mood = hit.travel >= T.sure ? 1 : clamp(0.6 * mood + width * (hit.travel - T.habit) + (spotted !== null && spotted !== place ? moves : stays * Math.sign(mood)), -1, 1);
    spotted = place;
    if (mood > 0 || !neck) { // with one hand in view there is no note to pick
      held = null; home = place; string = 0;
      return { kind: 'strum', chord: CHORDS[zone], strings: hit.travel >= T.wide ? 6 : 3, ...hit };
    }
    if (home !== null) { // small swings over a chord that is still held pick its strings one by one, up and back down
      const notes = notesOf(CHORDS[zone]).filter((n) => n !== null), top = notes.length - 1, at = string++ % (2 * top);
      return { kind: 'pick', note: notes[at > top ? 2 * top - at : at], ...hit };
    }
    const s = step(), again = held?.step === s && bent(t) > 0; // a bent note can be picked again
    held = again ? { ...held, t } : { step: s, x: seen.fret.x, y: seen.fret.y, t };
    return { kind: 'pick', note: noteAt(s), ...hit };
  }
  /** A hammer-on, a pull-off or a slide: the neck hand moves on while the string rings. */
  function slur(t) {
    const s = step();
    if (!held || t - held.t > T.ring || s === held.step || bent(t) > 0.3) return null; // a bent string keeps its note
    held = { step: s, x: seen.fret.x, y: seen.fret.y, t: held.t };
    return { kind: 'slur', note: noteAt(s), at: t };
  }

  return {
    frame(hands, t) {
      const { strum, fret } = sort(hands, t);
      for (const [k, h] of [['strum', strum], ['fret', fret]]) if (h) seen[k] = { x: h.points[WRIST].x, y: h.points[WRIST].y, t };
      if (fret) fingers = shape(fingersUp(fret.world ?? fret.points), t, T.hold);
      const away = t - Math.max(seen.strum?.t ?? t, seen.fret?.t ?? t) > T.rest;
      if (away) { neck = held = home = null; spotted = null; reach = place = zone = mood = 0; }
      const hit = strum ? listen(strum, t) : coast(t);
      if (strum && fret && body) aim(t);
      zone = spot(zone, CHORDS.length); place = spot(place, NOTES);
      if (place !== home) home = null;
      const played = hit ? strike(hit, t) : slur(t), bend = bent(t);
      return { played, bend, step: bend > 0.3 ? held.step : step(), place, note: held && noteAt(held.step), chord: CHORDS[zone], zone, single: Boolean(held), away, line, lefty, neck: neck && { chords: marks(CHORDS.length), notes: marks(NOTES) }, sees: { strum: !!strum, fret: !!fret } };
    },
  };
}
