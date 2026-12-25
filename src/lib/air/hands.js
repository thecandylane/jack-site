// The air guitar's ears: hand landmarks in, strums, single notes, slurs and bends out. Plain numbers only; the camera,
// the hand tracker and the sound live elsewhere, so all of this runs in a test.
//
// A frame is a list of 0 to 2 hands: { points, world }. `points` are the tracker's 21 landmarks in the camera's own
// picture, not mirrored, x and y from 0 to 1. `world` are the same 21 in metres; without them `points` are used.
//
// Nothing has to be chosen before playing. Both hands point along the neck, and that tells which one strums. A fast stroke
// is a chord and a slow one a single note. The shape of the neck hand picks the chord, its place on the neck the note,
// and all of them belong together, so no wrong guess sounds wrong.
import { shapeReader } from './shapes.js';

const WRIST = 0, PALM = 9; // PALM is the middle finger's knuckle
const THUMB = [3, 4]; // its end. A single note is picked by turning the wrist, which moves the thumb and hardly the hand

// Open chords, low E string first; null is a string that is not played.
const X = null;
export const CHORDS = [
  { name: 'Em', frets: [0, 2, 2, 0, 0, 0] },
  { name: 'G', frets: [3, 2, 0, 0, 0, 3] },
  { name: 'Am', frets: [X, 0, 2, 2, 1, 0] },
  { name: 'C', frets: [X, 3, 2, 0, 1, 0] },
  { name: 'D', frets: [X, X, 0, 2, 3, 2] },
  { name: 'F', frets: [1, 3, 3, 2, 1, 1] },
];
/** Beyond the middle of the neck its place picks the chord, whatever the shape: these two, the last one next to the body. */
export const NEAR = ['C', 'D'].map((n) => CHORDS.findIndex((c) => c.name === n));
const ZONES = 5; // equal parts of the neck; the first three belong to the shapes
const OPEN = [40, 45, 50, 55, 59, 64]; // E A D G B E as MIDI notes
/** The notes of a chord as MIDI numbers, null for a silent string. */
export const notesOf = (chord) => chord.frets.map((f, i) => (f === null ? null : OPEN[i] + f));

// E minor pentatonic: its five notes fit each of the chords above.
export const SCALE = [0, 3, 5, 7, 10], ROOT = 52;
/** The hand reaches two octaves of it; the mouse and the keys three more notes. */
export const PLACES = 2 * SCALE.length, STEPS = PLACES + 3;
/** The MIDI note `step` places up the scale. */
export const noteAt = (step) => ROOT + 12 * Math.floor(step / SCALE.length) + SCALE[step % SCALE.length];

// The knobs. Lengths are in hands (wrist to middle knuckle, 95 mm), so standing nearer or farther changes nothing. Set
// with 25 minutes of film of one player: on a guitar, where the sound says what was played, and without one.
export const TUNING = {
  aspect: 16 / 9, // the picture's width over its height
  flick: 0.5, least: 0.03, // hands a second, and hands: a thumb that sets off downwards like this plays. On film a still one shakes by 0.01
  chord: 2.8, // hands a second: from here on a stroke is a chord. On film half the strums reach 4 and half the single notes 1
  full: 3.5, // hands a second: from here on a strum rings the whole chord and not half of it
  edge: 0.05, travel: 0.1, // hands: how far past the strings an up stroke is through, and the shortest one that counts
  soon: 400, brisk: 3, // ms after the last stroke, or hands a second: a later and slower way up is silent, the hand only goes back for the next down stroke
  drift: 3000, // ms: how slowly the strings follow a hand that is not swinging, and the neck a guitar that is tilted
  jump: 25, // hands a second: a hand cannot be faster, so the tracker was wrong about this picture
  gap: 250, // ms: a hand lost for longer than this starts afresh
  rest: 1000, // ms: both hands gone for this long is the end of the song. The next one measures the neck again
  hold: 90, // ms: how long the neck hand must stay at a place before a ringing note slides there, so a shaking hand does not
  turned: 0.5, // how clearly both hands must point the other way before they swap roles. Pointing straight along the neck is 1 each
  neck: [0.95, 0.5], // where the neck begins and ends, as parts of the longest reach between the hands so far. Two octaves lie on it
  bend: [0.08, 0.5, 2], // hands of push where a bend begins and ends, and the semitones it reaches
  ring: 4000, // ms: how long after a pick the note can still be bent or slid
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

/** One player. Call frame() for every camera picture, with its time in ms; it says what was played. */
export function createPlayer(settings = {}) {
  const T = { ...TUNING, ...settings };
  const seen = { strum: null, fret: null }; // where each hand was last: { x, y, t }
  const settled = steady(0), shape = shapeReader(CHORDS.map((c) => c.name));
  let lefty = false, facing = 0, paired = 0; // which hand strums, which way both hands point (right-handed above 0), and when both were last seen
  let line = null, turn = null, side = 0, last = null; // the strings' height, where the swing last turned, the pick's side (-1 above, 1 below) and last spot
  let struck = -1e9, fired = null, top = 0, pace = 0; // the last stroke's time, what this swing has played, its top speed, and that of the strokes before
  let body = null, size = null, reach = 0; // where the guitar's body is, a hand's length, the longest way between the hands
  let place = 0, zone = 0, chord = 0; // where the neck hand is, in scale notes and in fifths of the neck, and the chord it holds
  let neck = null; // which way the neck points, as { x, y } of length 1. A guitar is seldom held level
  let held = null; // the single note that rings: { step, x, y, t }
  let home = null, string = 0; // the chord strummed last while the hand is still on it, and its string picked last
  let way = 0, out = 0; // which side the string is pushed to, and when it was last off its place

  /** On a guitar both hands point the way the neck does: the strumming hand towards the other one, the neck hand away from it. Which one swings says less: in a solo it is the neck hand. */
  function face(a, b, t) {
    const way = ({ points: p }) => { const x = (p[PALM].x - p[WRIST].x) * T.aspect; return x / (Math.hypot(x, p[PALM].y - p[WRIST].y) || 1); };
    facing += (way(a) + way(b) - facing) * ease(Math.min(t - paired, 100), 700); paired = t;
    if (facing * (lefty ? -1 : 1) < -T.turned) { lefty = !lefty; line = neck = held = home = last = null; reach = 0; }
  }
  // Which hand is which goes by place, not by the tracker's left/right label, which flips when a hand turns over. In the
  // camera's own picture a right-handed player's strumming hand is on the left.
  function sort(hands, t) {
    const at = (h) => h.points[WRIST].x;
    if (hands.length > 1) {
      const [a, b] = [...hands].sort((p, q) => at(p) - at(q));
      face(a, b, t);
      return lefty ? { strum: b, fret: a } : { strum: a, fret: b };
    }
    const [h] = hands;
    if (!h) return {};
    const w = h.points[WRIST], away = (s) => (s && t - s.t < 1000 ? Math.hypot(s.x - w.x, s.y - w.y) : Infinity);
    const s = away(seen.strum), f = away(seen.fret);
    const strums = s === f ? (at(h) < 0.5) !== lefty : s < f; // neither was seen lately: go by the half it is in
    return strums ? { strum: h } : { fret: h };
  }

  /** Does a hand at height y, moving by v, play? Down as soon as it sets off, which wins back the camera's delay; up when it passes the strings. */
  function cross(y, v, t) {
    const off = (y - line) / size, was = side, speed = Math.abs(v) * 1000 / size, travel = Math.abs(y - turn) / size, loud = Math.max(speed, pace);
    side = off > T.edge ? 1 : off < -T.edge ? -1 : side;
    top = Math.max(top, speed);
    if (v > 0) {
      if (speed < T.flick || travel < T.least || fired === 'chord' || (fired && speed < T.chord)) return null; // a note whose stroke gets faster was a chord after all
      fired = !neck || loud >= T.chord ? 'chord' : 'note'; struck = t;
      return { dir: 'down', chord: fired === 'chord', speed: loud, at: t };
    }
    if (side === was || side > 0) return null;
    const since = t - struck; struck = t;
    if (loud < T.chord || speed < T.flick || travel < T.travel || (since > T.soon && speed < T.brisk)) return null; // single notes are picked downwards
    return { dir: 'up', chord: true, speed: loud, at: t };
  }

  /** The strumming hand blurs when it is fastest, so the tracker often loses it in the middle of a stroke. It goes on as it went. */
  const coast = (t) => (last && t - last.t <= T.gap ? cross(last.y + last.v * (t - last.t), last.v, t) : null);

  /** Follows the strumming hand and finds the strings: they lie in the middle of its swing. */
  function listen(h, t) {
    const p = h.points, hand = handOf(h, T.aspect);
    if (!(hand > 0)) return null;
    const y = THUMB.reduce((sum, k) => sum + p[k].y, 0) / THUMB.length;
    const dt = last ? t - last.t : Infinity, x = p[WRIST].x * T.aspect;
    if (dt <= 0) return null; // the same picture twice
    if (dt > T.gap) { line = turn = y; side = top = 0; fired = null; last = { y, t, v: 0 }; body = { x, y: p[WRIST].y }; size = hand; return null; }
    const v = (y - last.y) / dt; // picture heights per ms
    if (Math.abs(v) * 1000 > T.jump * size) return coast(t);
    if (v * last.v < 0) { // the hand turned round
      if (Math.abs(last.y - turn) > 3 * T.edge * hand) line += ((last.y + turn) / 2 - line) * 0.6;
      if (fired && last.v > 0) pace = pace ? (pace + 2 * top) / 3 : top; // one or two strokes turn chords into a solo and back
      turn = last.y; top = 0; fired = null;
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
  /** What a stroke plays. */
  function strike({ chord: whole, ...hit }, t) {
    if (whole) {
      held = null; home = place; string = 0;
      return { kind: 'strum', chord: CHORDS[chord], strings: hit.speed >= T.full ? 6 : 3, ...hit };
    }
    if (home !== null) { // small strokes over a chord that is still held pick its strings one by one, up and back down
      const notes = notesOf(CHORDS[chord]).filter((n) => n !== null), high = notes.length - 1, at = string++ % (2 * high);
      return { kind: 'pick', note: notes[at > high ? 2 * high - at : at], ...hit };
    }
    const again = held?.step === place && bent(t) > 0; // a bent note can be picked again
    held = again ? { ...held, t } : { step: place, x: seen.fret.x, y: seen.fret.y, t };
    return { kind: 'pick', note: noteAt(place), ...hit };
  }
  /** A slide: the neck hand moves on while the string rings. */
  function slur(t) {
    const s = settled(place, t, T.hold);
    if (!held || t - held.t > T.ring || t - held.t < T.hold || s !== place || s === held.step || bent(t) > 0.3) return null; // a bent string keeps its note
    held = { step: s, x: seen.fret.x, y: seen.fret.y, t: held.t };
    return { kind: 'slur', note: noteAt(s), at: t };
  }

  return {
    frame(hands, t) {
      const { strum, fret } = sort(hands, t);
      for (const [k, h] of [['strum', strum], ['fret', fret]]) if (h) seen[k] = { x: h.points[WRIST].x, y: h.points[WRIST].y, t };
      const away = t - Math.max(seen.strum?.t ?? t, seen.fret?.t ?? t) > T.rest;
      if (away) { neck = held = home = null; reach = place = zone = pace = 0; }
      const hit = strum ? listen(strum, t) : coast(t);
      if (strum && fret && body) aim(t);
      const formed = fret?.world ? shape(fret.world, t, lefty) : chord;
      zone = spot(zone, ZONES); place = spot(place, PLACES); chord = NEAR[zone - ZONES + NEAR.length] ?? formed;
      if (Math.abs(place - home) > 1) home = null; // a hand that holds a chord in the air drifts a little
      const played = hit ? strike(hit, t) : slur(t), bend = bent(t);
      return { played, bend, place: bend > 0.3 ? held.step : place, note: held && noteAt(held.step), chord, zone, single: Boolean(held), away, line, lefty, neck: neck && { chords: marks(ZONES), notes: marks(PLACES) }, sees: { strum: !!strum, fret: !!fret } };
    },
  };
}
