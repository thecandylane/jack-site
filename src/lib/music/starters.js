// The ready-made patches and the ready-made Faust code. Each patch goes through the same strict reader as a link.
import { MODULES } from './modules.js';
import { readPatch, tidy } from './patch.js';

/** `boxes` maps an id to its settings that are not the default; `wires` is a text of `from.port>to.port`. */
export function board(name, boxes, wires) {
  const modules = Object.entries(boxes).map(([id, set]) => {
    const type = id.replace(/\d+$/, ''), m = { id, type, knobs: {}, choices: {} };
    for (const [key, v] of Object.entries(set)) {
      if (Object.hasOwn(MODULES[type].knobs, key)) m.knobs[key] = v;
      else if (MODULES[type].choices?.[key]) m.choices[key] = v;
      else m[key] = v;
    }
    return m;
  });
  const cables = wires.trim().split(/\s+/).map((w) => w.split('>').flatMap((end) => end.split('.')));
  return tidy(readPatch({ v: 1, name, modules, cables }));
}
/** Sixteen steps from text: a number is a note in semitones from middle C, a dot is a rest. */
const steps = (s) => s.trim().split(/\s+/).map((x) => (x === '.' ? null : +x));

const LIST = [
  ['Night drive', 'Drums, bass and a lead, all from one clock.', () => board('Night drive', {
    clock1: { bpm: 108 },
    seq1: { steps: steps('0 . . . 0 . . . 0 . . . 0 . 0 .') }, seq2: { steps: steps('. . . . 0 . . . . . . . 0 . . .') },
    seq3: { steps: steps('-3 -7 0 -5 . . . . . . . . . . . .'), length: 4 },
    seq4: { steps: steps('0 . 0 0 . 0 0 . 0 . 0 0 . 12 0 7') }, seq5: { steps: steps('0 . 7 12 . 14 . 7 12 . 19 . 14 12 . 7') },
    drum1: { sound: 'kick', decay: 0.32, level: 0.9 }, drum2: { sound: 'snare', decay: 0.22, level: 0.55 }, drum3: { sound: 'hat', decay: 0.06, level: 0.3 },
    osc1: { wave: 'sawtooth', tune: -24, level: 0.6 }, env1: { a: 0.002, d: 0.18, s: 0.25, r: 0.08 }, filter1: { cutoff: 220, res: 6 }, amp1: {},
    osc2: { wave: 'sawtooth', fine: -8, level: 0.35 }, osc3: { wave: 'square', fine: 7, level: 0.25 }, env2: { a: 0.004, d: 0.25, s: 0.15, r: 0.2 }, lfo1: { rate: 0.07, depth: 0.35 }, filter2: { cutoff: 900, res: 5 }, amp2: {},
    delay1: { time: 0.4167, repeat: 0.45, mix: 0.4 }, reverb1: { size: 0.75, mix: 0.3 }, mixer1: { a: 0.8, b: 0.6, c: 0.5, d: 0.8 }, mixer2: { a: 0.8, b: 0.55 }, scope1: {}, out1: {},
  }, `clock1.s16>seq1.clock clock1.s16>seq2.clock clock1.bar>seq3.clock clock1.s16>seq4.clock clock1.s16>seq5.clock clock1.s8>drum3.gate
      seq1.gate>drum1.gate seq2.gate>drum2.gate seq3.pitch>osc1.pitch seq4.pitch>osc1.pitch seq4.gate>env1.gate osc1.out>filter1.in env1.out>filter1.cutoff filter1.out>amp1.in env1.out>amp1.level
      seq3.pitch>osc2.pitch seq5.pitch>osc2.pitch seq3.pitch>osc3.pitch seq5.pitch>osc3.pitch seq5.gate>env2.gate osc2.out>filter2.in osc3.out>filter2.in lfo1.out>filter2.cutoff filter2.out>amp2.in env2.out>amp2.level
      amp2.out>delay1.in delay1.out>reverb1.in drum1.out>mixer1.in1 drum2.out>mixer1.in2 drum3.out>mixer1.in3 amp1.out>mixer1.in4 mixer1.out>mixer2.in1 reverb1.out>mixer2.in2 mixer2.out>scope1.in scope1.out>out1.in`)],
  ['Acid line', 'One oscillator, a sharp filter and drive.', () => board('Acid line', {
    clock1: { bpm: 126 }, seq1: { steps: steps('-24 -24 -12 -24 -21 . -24 -12 -24 -9 -24 -14 . -24 -12 -21') }, osc1: { wave: 'sawtooth', level: 0.7 },
    env1: { a: 0.001, d: 0.16, s: 0, r: 0.05, amount: 0.75 }, env2: { a: 0.001, d: 0.3, s: 0.5, r: 0.03 }, lfo1: { wave: 'triangle', rate: 0.06, depth: 0.4 }, filter1: { cutoff: 380, res: 17 }, amp1: {},
    drive1: { kind: 'soft', gain: 5, tone: 5500, level: 0.45 }, delay1: { time: 0.357, repeat: 0.35, mix: 0.25 }, drum1: { sound: 'kick', decay: 0.3, level: 0.8 }, out1: {},
  }, `clock1.s16>seq1.clock seq1.pitch>osc1.pitch seq1.gate>env1.gate seq1.gate>env2.gate osc1.out>filter1.in env1.out>filter1.cutoff lfo1.out>filter1.cutoff filter1.out>amp1.in env2.out>amp1.level
      amp1.out>drive1.in drive1.out>delay1.in delay1.out>out1.in clock1.s4>drum1.gate drum1.out>out1.in`)],
  ['Keys to play', 'A warm lead for the keys below. It is silent until you press one.', () => board('Keys to play', {
    keys1: { glide: 0.04 }, osc1: { wave: 'sawtooth', fine: -6, level: 0.45 }, osc2: { wave: 'square', tune: -12, fine: 5, level: 0.35 }, env1: { a: 0.01, d: 0.6, s: 0.4, r: 0.4, amount: 0.5 }, env2: { a: 0.008, d: 0.4, s: 0.75, r: 0.35 },
    filter1: { cutoff: 750, res: 5 }, amp1: {}, chorus1: { rate: 0.6, depth: 0.35, mix: 0.5 }, delay1: { time: 0.33, repeat: 0.35, mix: 0.3 }, reverb1: { size: 0.7, mix: 0.3 }, scope1: {}, out1: {},
  }, `keys1.pitch>osc1.pitch keys1.pitch>osc2.pitch keys1.gate>env1.gate keys1.gate>env2.gate osc1.out>filter1.in osc2.out>filter1.in env1.out>filter1.cutoff filter1.out>amp1.in env2.out>amp1.level
      amp1.out>chorus1.in chorus1.out>delay1.in delay1.out>reverb1.in reverb1.out>scope1.in scope1.out>out1.in`)],
  ['Slow weather', 'Wind and a chord that never quite repeats.', () => board('Slow weather', {
    osc1: { wave: 'triangle', tune: -15, level: 0.5 }, osc2: { wave: 'sawtooth', tune: -8, fine: 4, level: 0.25 }, osc3: { wave: 'sawtooth', tune: -3, fine: -5, level: 0.22 }, osc4: { wave: 'sine', tune: 11, level: 0.12 },
    lfo1: { rate: 0.05, depth: 0.45 }, lfo2: { rate: 0.083, depth: 0.12 }, lfo3: { rate: 0.031, depth: 0.5 }, noise1: { tone: 1400, level: 0.35 }, filter1: { cutoff: 600, res: 5 }, filter2: { mode: 'bandpass', cutoff: 700, res: 8 },
    amp1: { level: 0.35 }, mixer1: { a: 0.7, b: 0.5 }, chorus1: { rate: 0.2, depth: 0.6 }, reverb1: { size: 0.95, damp: 0.3, mix: 0.55 }, out1: { level: 0.9 },
  }, `osc1.out>filter1.in osc2.out>filter1.in osc3.out>filter1.in osc4.out>filter1.in lfo1.out>filter1.cutoff lfo2.out>osc4.level noise1.out>filter2.in lfo3.out>filter2.cutoff lfo1.out>amp1.level filter2.out>amp1.in
      filter1.out>mixer1.in1 amp1.out>mixer1.in2 mixer1.out>chorus1.in chorus1.out>reverb1.in reverb1.out>out1.in`)],
  ['Dub echo', 'A cable from the echo back to its start makes the loop.', () => board('Dub echo', {
    clock1: { bpm: 76 }, seq1: { steps: steps('. . . . 0 . . . . . . . 0 . . 0') }, seq2: { steps: steps('-24 . . -24 . . -17 . -24 . -21 . . -19 . .'), move: -3 },
    osc1: { wave: 'sawtooth', tune: -3, level: 0.35 }, osc2: { wave: 'sawtooth', tune: 0, level: 0.35 }, osc3: { wave: 'sawtooth', tune: 4, level: 0.35 },
    env1: { a: 0.002, d: 0.12, s: 0, r: 0.08 }, filter1: { mode: 'bandpass', cutoff: 1100, res: 3 }, amp1: {}, delay1: { time: 0.592, repeat: 0, tone: 6000, mix: 1 }, filter2: { mode: 'bandpass', cutoff: 900, res: 1 }, lfo1: { rate: 0.11, depth: 0.3 }, amp2: { level: 0.75 },
    osc4: { wave: 'triangle', level: 0.9 }, env2: { a: 0.004, d: 0.5, s: 0.3, r: 0.1 }, amp3: {}, drum1: { sound: 'kick', decay: 0.4, level: 0.8 }, reverb1: { size: 0.8, mix: 0.25 }, out1: {},
  }, `clock1.s16>seq1.clock clock1.s16>seq2.clock clock1.s4>drum1.gate seq1.gate>env1.gate osc1.out>filter1.in osc2.out>filter1.in osc3.out>filter1.in filter1.out>amp1.in env1.out>amp1.level amp1.out>delay1.in delay1.out>filter2.in lfo1.out>filter2.cutoff
      filter2.out>amp2.in amp2.out>delay1.in delay1.out>reverb1.in amp1.out>reverb1.in seq2.pitch>osc4.pitch seq2.gate>env2.gate osc4.out>amp3.in env2.out>amp3.level amp3.out>out1.in drum1.out>out1.in reverb1.out>out1.in`)],
  ['Clean guitar', 'Four pedals on a picked guitar.', () => board('Clean guitar', {
    guitar1: { riff: 'picking', bpm: 92, tone: 0.6 }, comp1: { sustain: 0.45, level: 1.5 }, chorus1: { rate: 0.7, depth: 0.4 }, delay1: { time: 0.489, repeat: 0.35, mix: 0.3 }, reverb1: { size: 0.75, mix: 0.35 }, out1: {},
  }, 'guitar1.out>comp1.in comp1.out>chorus1.in chorus1.out>delay1.in delay1.out>reverb1.in reverb1.out>out1.in')],
  ['Long jam', 'The harder a note is picked, the wider its filter opens. Stomp the octave pedal to add a note below.', () => board('Long jam', {
    guitar1: { riff: 'blues', bpm: 96, tone: 0.7 }, wah1: { mode: 'bandpass', sense: 0.45, low: 320, peak: 3.5, level: 2 }, octave1: { on: false, dry: 0.8, down: 0.5, up: 0.15 }, drive1: { kind: 'soft', gain: 6, tone: 5200, level: 0.7 },
    phaser1: { rate: 0.25, depth: 0.7, back: 0.2 }, delay1: { time: 0.36, repeat: 0.3, mix: 0.22 }, cab1: { bass: 1, mid: 2, treble: 3 }, reverb1: { size: 0.65, mix: 0.25 }, out1: {},
  }, 'guitar1.out>wah1.in wah1.out>octave1.in octave1.out>drive1.in drive1.out>phaser1.in phaser1.out>delay1.in delay1.out>cab1.in cab1.out>reverb1.in reverb1.out>out1.in')],
  ['Loud guitar', 'Drive into a speaker. Stomp the drive to hear what it does.', () => board('Loud guitar', {
    guitar1: { riff: 'heavy', bpm: 122, tone: 0.7 }, comp1: { sustain: 0.4, level: 0.9 }, drive1: { kind: 'hard', gain: 38, tone: 5000, level: 0.5 }, cab1: { bass: 4, mid: -3, treble: 3 }, delay1: { on: false, time: 0.37, repeat: 0.3, mix: 0.25 }, reverb1: { size: 0.5, mix: 0.18 }, out1: {},
  }, 'guitar1.out>comp1.in comp1.out>drive1.in drive1.out>cab1.in cab1.out>delay1.in delay1.out>reverb1.in reverb1.out>out1.in')],
];
export const STARTERS = LIST.map(([name, about, make]) => ({ name, about, make }));

export const CODE = [
  { name: 'Octave fuzz', code: `// The absolute value of a wave sounds an octave higher.
import("stdfaust.lib");
gain   = hslider("gain[scale:log]", 20, 1, 100, 0.1) : si.smoo;
octave = hslider("octave", 0.4, 0, 1, 0.01) : si.smoo;
tone   = hslider("tone[unit:Hz][scale:log]", 3000, 300, 9000, 1) : si.smoo;
level  = hslider("level", 0.35, 0, 1, 0.01) : si.smoo;
up(x)  = (x * (1 - octave) + abs(x) * octave) : fi.dcblocker;
process = up : *(gain) : ma.tanh : fi.lowpass(2, tone) : *(level);
` },
  { name: 'Phaser', code: `// Notches that sweep up and down.
import("stdfaust.lib");
rate     = hslider("rate[unit:Hz][scale:log]", 0.4, 0.05, 8, 0.01);
feedback = hslider("feedback", 0.5, 0, 0.9, 0.01) : si.smoo;
process  = pf.phaser2_mono(4, 0, 1000, 150, 1.5, 3000, rate, 1, feedback, 0);
` },
  { name: 'Auto wah', code: `// The harder you play, the higher the filter opens.
import("stdfaust.lib");
sense = hslider("sense", 0.7, 0, 1, 0.01) : si.smoo;
low   = hslider("low[unit:Hz][scale:log]", 350, 100, 1000, 1) : si.smoo;
sharp = hslider("sharp", 5, 1, 12, 0.1) : si.smoo;
level = hslider("level", 0.6, 0, 1, 0.01) : si.smoo;
follow = an.amp_follower_ar(0.005, 0.15);
process(x) = x : fi.resonlp(min(6000, low + 6000 * sense * follow(x)), sharp, level);
` },
  { name: 'Pitch shifter', code: `// Two moving windows of sound, read faster or slower than they were written.
import("stdfaust.lib");
shift = hslider("shift", 7, -12, 12, 1);
mix   = hslider("mix", 0.5, 0, 1, 0.01) : si.smoo;
process(x) = x * (1 - mix) + ef.transpose(1500, 300, shift, x) * mix;
` },
  { name: 'Large hall', code: `// Fons Adriaensen's zita-rev1, from Faust's own library.
import("stdfaust.lib");
time = hslider("time[unit:s][scale:log]", 4, 0.5, 12, 0.1);
low  = hslider("low[unit:s][scale:log]", 3, 0.5, 12, 0.1);
mix  = hslider("mix", 0.4, 0, 1, 0.01) : si.smoo;
wet  = re.zita_rev1_stereo(20, 200, 6000, low, time, 48000);
process(x) = (x, x) <: (*(1 - mix), *(1 - mix)), (wet : *(mix), *(mix)) :> _, _;
` },
  { name: 'Bell', code: `// An instrument: cable a pitch and a gate into the knobs with those names.
import("stdfaust.lib");
pitch  = hslider("pitch", 0, -4, 4, 0.001);
gate   = button("gate");
ring   = hslider("ring[unit:s][scale:log]", 2, 0.1, 8, 0.01);
bright = hslider("bright", 0.5, 0, 1, 0.01) : si.smoo;
f      = 261.6256 * pow(2, pitch);
fade   = en.ar(0.001, ring, gate > 0.5);
process = os.osc(f + os.osc(f * 3.5) * f * 4 * bright * fade) * fade * fade * 0.4;
` },
];
