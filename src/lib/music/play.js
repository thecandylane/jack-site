// What a player's hands need besides the pedals: which note is that, how fast are those taps, how loud is this guitar.
// Plain numbers in and out, so all of it runs in a test.
import { clamp } from './modules.js';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * The pitch of one ringing string in Hz, or null when there is none. The McLeod Pitch Method: slide the wave over
 * itself and take the first shift where it fits nearly as well as it ever does. "A smarter way to find pitch",
 * P. McLeod and G. Wyvill, 2005; the same method as in ianprime0509/pitchy.
 */
export function pitchOf(x, rate) {
  const longest = Math.min(Math.floor(rate / 38), x.length >> 1), n = x.length - longest, fit = new Float32Array(longest + 1); // 38 Hz is just below a bass guitar's low E
  let power = 0;
  for (let i = 0; i < n; i++) power += x[i] * x[i];
  if (!(power / n > 4e-6)) return null; // quieter than 0.002: hiss
  for (let lag = 0; lag <= longest; lag++) {
    let both = 0, each = 0;
    for (let i = 0; i < n; i++) { const a = x[i], b = x[i + lag]; both += a * b; each += a * a + b * b; }
    fit[lag] = each ? 2 * both / each : 0;
  }
  const tops = [];
  let at = 0;
  while (at < longest && fit[at] > 0) at++; // the wave always fits itself without a shift
  for (let top = 0; at < longest; at++) { // the best shift between two crossings of zero
    if (fit[at] > 0 && (!top || fit[at] > fit[top])) top = at;
    if (top && (fit[at] <= 0 || at === longest - 1)) { if (top < longest - 1) tops.push(top); top = 0; }
  }
  const best = Math.max(0, ...tops.map((t) => fit[t]));
  if (best < 0.85) return null; // a chord or noise
  const t = tops.find((s) => fit[s] >= best * 0.93), a = fit[t - 1], b = fit[t], c = fit[t + 1];
  return rate / (t + (a - c) / (2 * (a - 2 * b + c) || 1)); // the top of a parabola through three points lies between two samples
}

/** The nearest note to a pitch, and how far off it is in cents: below 0 is flat. A is 440 Hz. */
export function noteOf(hz) {
  const midi = 69 + 12 * Math.log2(hz / 440), near = Math.round(midi);
  return { name: NAMES[((near % 12) + 12) % 12], octave: Math.floor(near / 12) - 1, cents: Math.round((midi - near) * 100) };
}

/** Adds a tap, in ms, to the ones before. Two seconds without one starts over; five taps are enough to know the speed. */
export const tap = (taps, now) => [...(now - taps.at(-1) < 2000 ? taps : []), now].slice(-5);
/** The seconds between taps, or null after only one. */
export const beatOf = (taps) => (taps.length < 2 ? null : (taps.at(-1) - taps[0]) / (taps.length - 1) / 1000);

const LOUD = 0.75, SURE = 30; // where a hard strum should peak (the built-in guitar's does), and how many looks at a ringing string it takes
/**
 * Automatic gain, one look at a time: `peak` is the loudest moment before the Gain knob, `most` the end of that knob.
 * It listens to the first three seconds of playing and sets the knob once. After that it only turns down what gets too
 * loud, so a quiet passage stays quiet. Returns the next state; `gain` is there when the knob has to move.
 */
export function autoGain({ top = 0, looks = 0, set = false }, peak, now, most) {
  const next = { top: Math.max(top, peak), looks: looks + (peak > 0.015 ? 1 : 0), set };
  if (!set && next.looks >= SURE) return { ...next, set: true, gain: clamp(LOUD / next.top, 0.1, most) };
  if (peak * now > 1) return { ...next, gain: clamp(LOUD / peak, 0.1, most) };
  return next;
}
