// The modules of /music as plain data. One table feeds the board, the pedals, the link reader, the sound engine and
// the Pure Data export, so a module cannot exist in one and be missing from another (music.test.mjs checks that).
//
// Signals: audio is -1..1. Pitch is 1 per octave, 0 = middle C. A gate is above 0.5 while a note is held.
// Every knob is also a jack: a cable into it adds `cv` times the signal to the knob (`oct`: that many octaves).
const k = (label, min, max, def, more) => ({ label, min, max, def, ...more });
const HZ = { unit: 'Hz', log: true }, SEC = { unit: 's', log: true }, PCT = { unit: '%' };
const level = (def = 0.8, max = 1) => k('Level', 0, max, def, PCT);
const mix = (def) => k('Mix', 0, 1, def, PCT);
const WAVES = ['sine', 'triangle', 'sawtooth', 'square'];
const audio = { out: 'audio' };
export const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** A note 0..11 as the nearest one to middle C, -6..5 semitones away: what the Key's knob holds. */
export const nearC = (note) => ((note + 6) % 12) - 6;

export const MODULES = {
  // sources
  osc: { name: 'Oscillator', group: 'Sound', does: 'A steady tone that follows the pitch cable.', ins: ['pitch'], outs: audio,
    choices: { wave: WAVES }, knobs: { tune: k('Tune', -36, 36, 0, { unit: 'st', step: 1, cv: 12 }), fine: k('Fine', -50, 50, 0, { unit: 'ct', step: 1, cv: 50 }), level: level(0.5) } },
  noise: { name: 'Noise', group: 'Sound', does: 'Hiss, for wind, waves and snares.', ins: [], outs: audio,
    knobs: { tone: k('Tone', 100, 16000, 6000, { ...HZ, oct: 4 }), level: level(0.3) } },
  drum: { name: 'Drum', group: 'Sound', does: 'One drum hit for every gate.', ins: ['gate'], outs: audio,
    choices: { sound: ['kick', 'snare', 'hat', 'clap'] }, knobs: { tune: k('Tune', -12, 12, 0, { unit: 'st', step: 1, cv: 12 }), decay: k('Decay', 0.03, 1.2, 0.3, { ...SEC, cv: 0.5 }), level: level() } },
  guitar: { name: 'Guitar', group: 'Sound', does: 'Plays a riff, or your notes with the riff off.', ins: ['pitch', 'gate'], outs: audio,
    choices: { riff: ['picking', 'chords', 'blues', 'lead', 'slide', 'microtonal', 'heavy', 'off'] }, knobs: { bpm: k('Tempo', 50, 200, 100, { unit: 'bpm', step: 1, cv: 60 }), tone: k('Tone', 0, 1, 0.55, PCT), level: level() } },
  input: { name: 'Sound card', group: 'Sound', does: 'Your own guitar or microphone.', ins: [], outs: audio, extra: 40,
    knobs: { level: k('Gain', 0, 6, 1, { unit: 'x' }) } },
  // play
  keys: { name: 'Keyboard', group: 'Play', does: 'Notes from the keys below or a MIDI keyboard.', ins: [], outs: { pitch: 'pitch', gate: 'gate' },
    knobs: { glide: k('Glide', 0, 0.5, 0.01, { unit: 's' }) } },
  key: { name: 'Key', group: 'Play', does: 'Sets the key of every oscillator you wire to it.', ins: [], outs: { pitch: 'pitch' }, extra: 104,
    knobs: { note: k('Key', -6, 5, 0, { unit: 'note', step: 1, cv: 12 }) } },
  clock: { name: 'Clock', group: 'Play', does: 'Steady beats for sequencers and drums.', ins: [], outs: { s16: 'gate', s8: 'gate', s4: 'gate', bar: 'gate' },
    knobs: { bpm: k('Tempo', 40, 220, 110, { unit: 'bpm', step: 1, cv: 60 }), swing: k('Swing', 0, 0.4, 0, PCT) } },
  seq: { name: 'Sequencer', group: 'Play', does: 'A loop of up to 16 notes.', ins: ['clock'], outs: { pitch: 'pitch', gate: 'gate' }, w: 312, extra: 100, steps: 16,
    knobs: { length: k('Steps', 1, 16, 16, { step: 1 }), move: k('Move', -24, 24, 0, { unit: 'st', step: 1, cv: 12 }) } },
  // shape
  filter: { name: 'Filter', group: 'Shape', does: 'Takes away the highs or the lows.', ins: ['in'], outs: audio, pedal: '#35b877',
    choices: { mode: ['lowpass', 'highpass', 'bandpass'] }, knobs: { cutoff: k('Cutoff', 40, 12000, 1200, { ...HZ, oct: 4 }), res: k('Peak', 0, 20, 4, { unit: 'dB' }) } },
  env: { name: 'Envelope', group: 'Shape', does: 'How each note fades in and out.', ins: ['gate'], outs: { out: 'cv' },
    knobs: { a: k('Attack', 0.001, 3, 0.005, { ...SEC, cv: 1 }), d: k('Decay', 0.005, 4, 0.2, { ...SEC, cv: 1 }), s: k('Sustain', 0, 1, 0.5, PCT), r: k('Release', 0.005, 6, 0.3, { ...SEC, cv: 1 }), amount: k('Amount', -1, 1, 1, PCT) } },
  amp: { name: 'Amplifier', group: 'Shape', does: 'Volume. Send an envelope to its knob to shape each note.', ins: ['in'], outs: audio, knobs: { level: level(0) } },
  lfo: { name: 'Slow oscillator', group: 'Shape', does: 'Moves a knob up and down by itself.', ins: [], outs: { out: 'cv' },
    choices: { wave: WAVES }, knobs: { rate: k('Rate', 0.03, 20, 1, { ...HZ, cv: 10 }), depth: k('Depth', 0, 1, 0.3, PCT) } },
  mixer: { name: 'Mixer', group: 'Shape', does: 'Four sounds into one.', ins: ['in1', 'in2', 'in3', 'in4'], outs: audio,
    knobs: { a: k('One', 0, 1, 0.7, PCT), b: k('Two', 0, 1, 0.7, PCT), c: k('Three', 0, 1, 0.7, PCT), d: k('Four', 0, 1, 0.7, PCT) } },
  // effects: also pedals, each with its own colour. `first` and `last` say where a new one goes in the row, `off` that it starts switched off
  tuner: { name: 'Tuner', group: 'Effect', ins: ['in'], outs: audio, pedal: '#f2f2ea', first: true, off: true, extra: 84, knobs: {} },
  preamp: { name: 'Preamp', group: 'Effect', ins: ['in'], outs: audio, pedal: '#e9cf9a',
    knobs: { gain: k('Gain', 0.1, 8, 1, { unit: 'x', log: true, cv: 2 }), bass: k('Bass', -15, 15, 0, { unit: 'dB', cv: 15 }), mid: k('Middle', -15, 15, 0, { unit: 'dB', cv: 15 }), treble: k('Treble', -15, 15, 0, { unit: 'dB', cv: 15 }), bright: k('Presence', -15, 15, 0, { unit: 'dB', cv: 15 }) } },
  drive: { name: 'Drive', group: 'Effect', ins: ['in'], outs: audio, pedal: '#e8622c',
    choices: { kind: ['soft', 'hard', 'fuzz'] }, knobs: { gain: k('Drive', 1, 80, 8, { unit: 'x', log: true, cv: 30 }), tone: k('Tone', 400, 10000, 3500, { ...HZ, oct: 3 }), level: level(0.5) } },
  comp: { name: 'Compressor', group: 'Effect', ins: ['in'], outs: audio, pedal: '#d9a514',
    knobs: { sustain: k('Sustain', 0, 1, 0.5, PCT), level: level(0.7, 2) } },
  wah: { name: 'Envelope filter', group: 'Effect', does: 'A wah that opens when you play harder.', ins: ['in'], outs: audio, pedal: '#8cc63e',
    choices: { mode: ['bandpass', 'lowpass'] }, knobs: { sense: k('Sense', 0, 1, 0.4, PCT), low: k('Low', 80, 1000, 250, { ...HZ, cv: 400 }), peak: k('Peak', 1, 12, 4), level: level(1, 2) } },
  foot: { name: 'Wah', group: 'Effect', does: 'Rock it by hand, with the arrow keys or with a MIDI pedal.', ins: ['in'], outs: audio, pedal: '#a9b0b7',
    knobs: { pedal: k('Pedal', 400, 2200, 800, { ...HZ, cv: 900 }), peak: k('Peak', 1, 12, 5), level: level(2.5, 4) } }, // the sweep of Dunlop's GCB95, from its manual
  phaser: { name: 'Phaser', group: 'Effect', ins: ['in'], outs: audio, pedal: '#f0913a',
    knobs: { rate: k('Rate', 0.05, 8, 0.4, { ...HZ, cv: 4 }), depth: k('Depth', 0, 1, 0.8, PCT), back: k('Feedback', 0, 0.8, 0.3, PCT) } },
  octave: { name: 'Octave', group: 'Effect', does: 'Adds the note an octave below, and one above. Play one note at a time.', ins: ['in'], outs: audio, pedal: '#7f8ff5',
    knobs: { dry: k('Your note', 0, 1, 0.8, PCT), down: k('Below', 0, 1, 0.6, PCT), up: k('Above', 0, 1, 0, PCT) } },
  chorus: { name: 'Chorus', group: 'Effect', ins: ['in'], outs: audio, pedal: '#5b9ff0',
    knobs: { rate: k('Rate', 0.05, 8, 0.8, { ...HZ, cv: 4 }), depth: k('Depth', 0, 1, 0.4, PCT), mix: mix(0.5) } },
  tremolo: { name: 'Tremolo', group: 'Effect', ins: ['in'], outs: audio, pedal: '#2fb8b2',
    knobs: { rate: k('Rate', 0.5, 16, 5, { ...HZ, cv: 6 }), depth: k('Depth', 0, 1, 0.6, PCT) } },
  delay: { name: 'Delay', group: 'Effect', ins: ['in'], outs: audio, pedal: '#ab7df2',
    knobs: { time: k('Time', 0.01, 1.5, 0.35, { ...SEC, cv: 0.2 }), repeat: k('Repeats', 0, 0.95, 0.4, PCT), tone: k('Tone', 400, 12000, 4000, { ...HZ, oct: 3 }), mix: mix(0.35) } },
  reverb: { name: 'Reverb', group: 'Effect', ins: ['in'], outs: audio, pedal: '#ee6fa4',
    knobs: { size: k('Size', 0, 1, 0.7, PCT), damp: k('Damp', 0, 1, 0.4, PCT), mix: mix(0.3) } },
  loop: { name: 'Looper', group: 'Effect', does: 'Records what you play and repeats it, so you can play over it.', ins: ['in'], outs: audio, pedal: '#e87a7a', extra: 40, knobs: { level: level(1, 2) } },
  beat: { name: 'Drums', group: 'Effect', does: 'A simple beat to play over. With it on, the Looper keeps your loop in time.', ins: ['in'], outs: audio, pedal: '#9fd0e6', last: true,
    choices: { beat: ['rock', 'shuffle', 'funk', 'slow', 'click'] }, knobs: { bpm: k('Tempo', 40, 220, 100, { unit: 'bpm', step: 1, cv: 60 }), level: level(0.5) } },
  cab: { name: 'Speaker', group: 'Effect', ins: ['in'], outs: audio, pedal: '#b39d84',
    knobs: { bass: k('Bass', -12, 12, 0, { unit: 'dB', cv: 12 }), mid: k('Middle', -12, 12, 0, { unit: 'dB', cv: 12 }), treble: k('Treble', -12, 12, 0, { unit: 'dB', cv: 12 }) } },
  faust: { name: 'Your code', group: 'Effect', does: 'A module you write in Faust.', ins: ['in'], outs: audio, pedal: '#dfe3e6', code: true, extra: 40, knobs: {} },
  // listen
  scope: { name: 'Scope', group: 'Listen', does: 'Draws the sound that passes through it.', ins: ['in'], outs: audio, w: 208, extra: 104, knobs: {} },
  out: { name: 'Output', group: 'Listen', ins: ['in'], outs: {}, knobs: { level: level(0.8) } },
};
export const GROUPS = ['Sound', 'Play', 'Shape', 'Effect', 'Listen'];

// A module's size and where its jacks sit, in pixels. The board places the jacks from these numbers and draws the
// cables from the same ones, so nothing has to be measured in the page.
export const BOX = { w: 184, head: 32, jack: 30, choice: 38, knob: 84, perRow: 3, pad: 8 };
export function layout(spec) {
  const w = spec.w ?? BOX.w, outs = Object.keys(spec.outs), knobs = Object.keys(spec.knobs), at = {};
  spec.ins.forEach((p, i) => { at[p] = [0, BOX.head + BOX.jack * (i + 0.5)]; });
  outs.forEach((p, i) => { at[p] = [w, BOX.head + BOX.jack * (i + 0.5)]; });
  const choiceY = BOX.head + BOX.jack * Math.max(spec.ins.length, outs.length);
  const extraY = choiceY + BOX.choice * Object.keys(spec.choices ?? {}).length;
  const knobY = extraY + (spec.extra ?? 0), col = Math.floor((w - BOX.pad * 2) / BOX.perRow);
  knobs.forEach((p, i) => { at[p] = [BOX.pad + col * ((i % BOX.perRow) + 0.5), knobY + BOX.knob * Math.floor(i / BOX.perRow) + 26]; });
  return { w, h: knobY + BOX.knob * Math.ceil(knobs.length / BOX.perRow) + BOX.pad, at, choiceY, extraY, knobY, col };
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** A knob's value as 0..1 of its travel, and back. */
export const toTurn = (k, v) => (k.log ? Math.log(v / k.min) / Math.log(k.max / k.min) : (v - k.min) / (k.max - k.min));
export const fromTurn = (k, t) => {
  const v = k.log ? k.min * (k.max / k.min) ** clamp(t, 0, 1) : k.min + (k.max - k.min) * clamp(t, 0, 1);
  return clamp(k.step ? Math.round(v / k.step) * k.step : v, k.min, k.max);
};
export function show(k, v) {
  if (k.unit === '%') return `${Math.round(v * 100)}%`;
  if (k.unit === 'Hz') return v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${v < 10 ? v.toFixed(2) : Math.round(v)} Hz`;
  if (k.unit === 's') return v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`;
  if (k.unit === 'note') return NOTES[(Math.round(v) + 12) % 12];
  const n = k.step >= 1 ? Math.round(v) : +v.toFixed(Math.abs(v) >= 10 ? 1 : 2);
  return k.unit ? `${n} ${k.unit}` : `${n}`;
}
