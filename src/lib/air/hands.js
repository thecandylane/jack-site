// The air guitar's ears: hand landmarks in, strums, chords, single notes and bends out. Plain numbers only; the camera,
// the hand tracker and the sound live elsewhere, so all of this runs in a test.
//
// A frame is a list of 0 to 2 hands: { points, world }. `points` are the tracker's 21 landmarks in the camera's own
// picture, not mirrored, x and y from 0 to 1. `world` are the same 21 in metres; without them `points` are used.
//
// An open strumming hand plays chords. Thumb and index finger together hold a pick and play one note at a time.

const WRIST = 0, THUMB_TIP = 4, INDEX_TIP = 8, PALM = 9; // PALM is the middle finger's knuckle
const FINGERS = [[6, 8], [10, 12], [14, 16], [18, 20]]; // middle joint and tip, index to little finger

// Open chords, low E string first; null is a string that is not played. The number of stretched fingers picks one.
const X = null;
export const CHORDS = [
  { name: 'Muted', frets: [X, X, X, X, X, X] },
  { name: 'G', frets: [3, 2, 0, 0, 0, 3] },
  { name: 'C', frets: [X, 3, 2, 0, 1, 0] },
  { name: 'D', frets: [X, X, 0, 2, 3, 2] },
  { name: 'Em', frets: [0, 2, 2, 0, 0, 0] },
];
const OPEN = [40, 45, 50, 55, 59, 64]; // E A D G B E as MIDI notes
/** The notes of a chord as MIDI numbers, null for a silent string. A capo moves every chord up together. */
export const notesOf = (chord, capo = 0) => chord.frets.map((f, i) => (f === null ? null : OPEN[i] + f + capo));

// Scales in semitones above the root. A solo only lands on these, so 'Every fret' is the one that allows wrong notes.
export const SCALES = {
  'Minor pentatonic': [0, 3, 5, 7, 10],
  Blues: [0, 3, 5, 6, 7, 10],
  'Major pentatonic': [0, 2, 4, 7, 9],
  Major: [0, 2, 4, 5, 7, 9, 11],
  Minor: [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  'Harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'Every fret': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};
/** The MIDI note `step` places up a scale from its root. */
export const noteAt = (step, scale, root) => root + 12 * Math.floor(step / scale.length) + scale[step % scale.length];

// The knobs. Lengths are in hands (wrist to middle knuckle), so standing nearer or farther changes nothing. All of them
// were set with made-up hands: they need a turn with a real camera.
export const TUNING = {
  mode: 'auto', // 'chords' and 'solo' hold one way of playing; 'auto' goes by the pick
  scale: 'Minor pentatonic',
  root: 45, // A
  lefty: false,
  aspect: 4 / 3, // the picture's width over its height
  lead: 50, // ms: how far ahead a moving hand is followed, to win back part of the camera's delay
  strum: { edge: 0.15, speed: 2.5 }, // edge, hands: how far past the strings counts as through.
  pick: { edge: 0.08, speed: 2 }, // speed, hands a second: slower than this, the hand passes in silence
  drift: 3000, // ms: how slowly the strings follow a hand that is not swinging, and the neck a guitar that is tilted
  gap: 200, // ms: a hand lost for longer than this starts afresh
  hold: 60, // ms: how long a finger shape must last before it counts
  near: 2.5, far: 6.5, // hands between the wrists, along the neck: the high and the low end of the neck. Two octaves lie between them
  bend: [0.08, 0.5, 2], // hands of push where a bend begins and ends, and the semitones it reaches
  ring: 4000, // ms: how long after a pick the note can still be bent or hammered
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (dt, over) => 1 - Math.exp(-dt / over);

/** How many of the four fingers are stretched out. The thumb is left out: the tracker is unsure of it on a fist. */
export const fingersUp = (p) => FINGERS.filter(([joint, tip]) => dist(p[tip], p[WRIST]) > 1.1 * dist(p[joint], p[WRIST])).length;

/** When each string sounds after the first one, in ms: a fast strum is tight, a slow one rolls. */
export function rake(notes, { dir, speed }) {
  const step = clamp(40 / speed, 3, 18), order = notes.map((n, i) => [n, i]).filter(([n]) => n !== null);
  if (dir === 'up') order.reverse();
  return order.map(([note, string], i) => ({ note, string, after: i * step }));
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
  const shape = steady(0), pinch = steady(false);
  let fingers = 0, picking = false, wasPinched = false;
  let line = null, turn = null, side = 0, last = null; // the strings' height, where the swing last turned, the pick's side (-1 above, 1 below) and last spot
  let body = null, size = null, place = 0; // where the guitar's body is, a hand's length, the place on the neck in scale notes
  let neck = null; // which way the neck points, as { x, y } of length 1. A guitar is seldom held level
  let held = null; // the note that rings in a solo: { step, x, y, t }
  let way = 0, out = 0; // which side the string is pushed to, and when it was last off its place

  // Which hand is which goes by place, not by the tracker's left/right label, which flips when a hand turns over. In the
  // camera's own picture a right-handed player's strumming hand is on the left.
  function sort(hands, t) {
    const at = (h) => h.points[WRIST].x;
    if (hands.length > 1) {
      const [a, b] = [...hands].sort((p, q) => at(p) - at(q));
      return T.lefty ? { strum: b, fret: a } : { strum: a, fret: b };
    }
    const [h] = hands;
    if (!h) return {};
    const w = h.points[WRIST], away = (s) => (s && t - s.t < 1000 ? Math.hypot(s.x - w.x, s.y - w.y) : Infinity);
    const s = away(seen.strum), f = away(seen.fret);
    const strums = s === f ? (at(h) < 0.5) !== T.lefty : s < f; // neither was seen lately: go by the half it is in
    return strums ? { strum: h } : { fret: h };
  }

  /** Did the strumming hand go through the strings? */
  function listen(p, t) {
    const hand = dist({ x: p[WRIST].x * T.aspect, y: p[WRIST].y }, { x: p[PALM].x * T.aspect, y: p[PALM].y });
    if (!(hand > 0)) return null;
    const y = (p[THUMB_TIP].y + p[INDEX_TIP].y) / 2; // where a pick would be
    const dt = last ? t - last.t : Infinity, x = p[WRIST].x * T.aspect;
    if (dt <= 0) return null; // the same picture twice
    if (dt > T.gap) { line = turn = y; side = 0; last = { y, t, v: 0 }; body = { x, y: p[WRIST].y }; size = hand; neck = null; return null; }
    const v = (y - last.y) / dt; // picture heights per ms
    const { edge, speed: least } = picking ? T.pick : T.strum;
    if (v * last.v < 0) { // the hand turned round: the strings lie in the middle of its swing
      if (Math.abs(last.y - turn) > 3 * edge * hand) line += ((last.y + turn) / 2 - line) * 0.6;
      turn = last.y;
    }
    last = { y, t, v: v || last.v };
    line += (y - line) * ease(dt, T.drift);
    body.x += (x - body.x) * ease(dt, 1000);
    body.y += (p[WRIST].y - body.y) * ease(dt, T.drift); // slower, because this is the way it swings
    size += (hand - size) * ease(dt, 1000);
    const off = (y + v * T.lead - line) / hand, speed = Math.abs(v) * 1000 / hand;
    const now = off > edge ? 1 : off < -edge ? -1 : side;
    if (now === side) return null;
    side = now;
    return speed >= least && Math.sign(v) === now ? { dir: now > 0 ? 'down' : 'up', speed, at: t } : null;
  }

  /** Follows the line from the body to the fretting hand. It turns slowly, so a push across the neck does not count as a turn. */
  function aim(t) {
    const x = seen.fret.x * T.aspect - body.x, y = seen.fret.y - body.y, d = Math.hypot(x, y);
    if (d < size) return; // hands this close say nothing about the neck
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

  const grid = () => { const count = 2 * SCALES[T.scale].length; return { most: count - 1, wide: (T.far - T.near) / count }; };
  /** Where each place in the scale lies in the picture, low to high, or null before both hands were seen. */
  function marks() {
    if (!neck) return null;
    const { most, wide } = grid();
    return Array.from({ length: most + 1 }, (_, i) => { const far = (T.far - (i + 0.5) * wide) * size; return { x: (body.x + neck.x * far) / T.aspect, y: body.y + neck.y * far }; });
  }

  /** The place in the scale that the fretting hand holds, or null for a muted string. */
  function step() {
    if (!fingers || !neck) return null;
    const { most, wide } = grid();
    const at = (T.far - ((seen.fret.x * T.aspect - body.x) * neck.x + (seen.fret.y - body.y) * neck.y) / size) / wide;
    if (at < place - 0.25 || at > place + 1.25) place = clamp(Math.floor(at), 0, most); // a shaking hand stays where it is
    return place + fingers - 1;
  }

  const noteOf = (s) => noteAt(s, SCALES[T.scale], T.root);
  function solo(hit, t) {
    const bend = bent(t), s = bend > 0.3 && !hit ? held.step : step(); // a bent string keeps its note
    if (s === null) { held = null; return null; }
    if (hit) {
      held = held?.step === s && bend > 0 ? { ...held, t } : { step: s, x: seen.fret.x, y: seen.fret.y, t }; // a bent note can be picked again
      return { kind: 'pick', note: noteOf(s), ...hit };
    }
    if (!held || t - held.t > T.ring || s === held.step) return null;
    held = { step: s, x: seen.fret.x, y: seen.fret.y, t: held.t };
    return { kind: 'slur', note: noteOf(s), at: t }; // a hammer-on, a pull-off or a slide: the string rings on
  }

  return {
    set(more) { Object.assign(T, more); },
    frame(hands, t) {
      const { strum, fret } = sort(hands, t);
      for (const [k, h] of [['strum', strum], ['fret', fret]]) if (h) seen[k] = { x: h.points[WRIST].x, y: h.points[WRIST].y, t };
      if (fret) fingers = shape(fingersUp(fret.world ?? fret.points), t, T.hold);
      if (strum) {
        const p = strum.world ?? strum.points;
        wasPinched = dist(p[THUMB_TIP], p[INDEX_TIP]) < (wasPinched ? 0.45 : 0.3) * dist(p[WRIST], p[PALM]);
        const held = pinch(wasPinched, t, 2 * T.hold);
        picking = T.mode === 'auto' ? held : T.mode === 'solo';
      }
      const hit = strum ? listen(strum.points, t) : null;
      if (strum && fret && body) aim(t);
      if (!picking) held = null;
      const played = picking ? solo(hit, t) : hit && { kind: 'strum', chord: CHORDS[fingers], ...hit };
      const under = picking ? (bent(t) > 0.3 ? held.step : step()) : null; // the place in the scale under the hand, also before it is picked
      return { played, bend: bent(t), under, note: held && noteOf(held.step), chord: CHORDS[fingers], picking, line, neck: marks(), sees: { strum: !!strum, fret: !!fret } };
    },
  };
}
