// What /air needs besides the hands and the sound: the board it plays through, keys and chord names, and what to tell
// a player whose hands cannot be followed. Plain data in and out, so all of it runs in a test.
import { chainOf, cutCable, dropModule, editModule, setSource } from '../music/patch.js';
import { STARTERS, board } from '../music/starters.js';
import { SCALES } from './hands.js';

export const DEFAULT = () => board('Air guitar', {
  guitar1: { riff: 'off', tone: 0.68 }, comp1: { sustain: 0.55, level: 1.1 }, drive1: { kind: 'soft', gain: 9, tone: 4200, level: 0.45 }, cab1: { bass: 2, mid: 1, treble: 2 },
  delay1: { time: 0.36, repeat: 0.28, mix: 0.2 }, reverb1: { size: 0.65, mix: 0.25 }, out1: {},
}, 'guitar1.out>comp1.in comp1.out>drive1.in drive1.out>cab1.in cab1.out>delay1.in delay1.out>reverb1.in reverb1.out>out1.in');

/** Any board from the music page, with a guitar the hands can play: its own one, or a new one before its pedals. */
export function guitarBoard(patch) {
  for (const m of patch.modules) if (m.type === 'keys') patch = dropModule(patch, m.id); // a held key would never be let go here
  if (!patch.modules.some((m) => m.type === 'guitar')) patch = setSource(patch, 'guitar');
  for (const m of patch.modules) {
    if (m.type !== 'guitar') continue;
    for (const c of patch.cables) if (c[2] === m.id && (c[3] === 'gate' || c[3] === 'pitch')) patch = cutCable(patch, c);
    patch = editModule(patch, m.id, () => ({ choices: { riff: 'off' } }));
  }
  return patch;
}

/** The boards to choose from: this page's own one, and the ready-made ones that have pedals in front of the output. */
export const BOARDS = [{ name: 'Air guitar', make: DEFAULT }, ...STARTERS.filter((s) => chainOf(s.make()).ids.length)];

export const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const nameOf = (midi) => KEYS[midi % 12];
/** The lowest root on the low E string, as a MIDI note. */
export const rootOf = (key) => 40 + ((KEYS.indexOf(key) + 8) % 12);
/** How far the four open chords move so that they fit the key: G is home in a major scale, E minor in a minor one. */
export function capoOf(key, scale) {
  const minor = SCALES[scale].includes(3) && !SCALES[scale].includes(4), up = (KEYS.indexOf(key) - (minor ? 4 : 7) + 12) % 12;
  return up > 6 ? up - 12 : up;
}
export const chordName = ({ name }, capo) => name.replace(/^[A-G](?!u)/, (n) => KEYS[(KEYS.indexOf(n) + capo + 12) % 12]);

/** Why the camera did not open, by the name of the browser's error. */
export const cameraError = (name) => ({
  NotAllowedError: 'The camera was not allowed. Allow it in the browser’s settings for this site, or play with the keys below.',
  NotFoundError: 'No camera was found. The keys below play the same guitar.',
  NotReadableError: 'The camera is in use by another app. Close that app and press start again.',
}[name] ?? 'The camera could not be opened. The keys below play the same guitar.');

const length = ({ points: p }, aspect) => Math.hypot((p[0].x - p[9].x) * aspect, p[0].y - p[9].y); // wrist to middle knuckle, in picture heights
/** The one thing that would help most now, or ''. `light` is 0..1, `every` is the ms between two answers of the tracker, `lost` the part of them without the strumming hand. */
export function advice({ hands, aspect, light, every, lost = 0 }) {
  if (light < 0.16) return 'It is too dark to see your hands. Turn on a light in front of you.';
  if (!hands.length) return 'No hands in view. Show both, from wrist to fingertips.';
  const size = Math.max(...hands.map((h) => length(h, aspect)));
  if (size > 0.23) return 'You are too close. Step back until both arms fit.';
  if (size < 0.045) return 'You are too far away. Come closer.';
  const at = hands.map((h) => h.points[0].x), right = Math.min(...at) < 0.06, left = Math.max(...at) > 0.94; // the camera's own picture: the player's right is on its left
  if (right && left) return 'Your hands are nearly out of the picture. Step back a little.';
  if (right || left) return `Your ${right ? 'right' : 'left'} hand is nearly out of the picture. Move a little to your ${right ? 'left' : 'right'}.`;
  if (lost > 0.08 && hands.length) return 'Your strumming hand blurs when it is fast. More light in front of you helps.';
  if (hands.length < 2) return 'Only one hand in view. Bring the other one in.';
  if (every > 70) return `This computer finds hands ${Math.round(1000 / every)} times a second, which is slow. Play slower, or close other tabs.`;
  return '';
}
