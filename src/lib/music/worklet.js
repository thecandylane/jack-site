// The parts of /music that the browser's own audio nodes cannot do: things that react to a gate on the exact sample
// (clock, sequencer, envelope, drums, plucked strings), the reverb, compiled Faust code, and the limiter that every
// sound passes last. This file runs in the audio thread. The build copies it as it is, so it imports nothing.
const TAU = Math.PI * 2, ON = 0.5; // a gate is on above this
const knob = (name, defaultValue, minValue = -1e6, maxValue = 1e6) => ({ name, defaultValue, minValue, maxValue, automationRate: 'k-rate' });
const ease = (seconds) => 1 - Math.exp(-1 / Math.max(1, seconds * sampleRate)); // the step per sample that covers 63% in this time

class Unit extends AudioWorkletProcessor {
  alive = true;
  constructor(o) {
    super();
    this.port.onmessage = ({ data }) => { if (data === 'end') this.alive = false; else this.told(data); };
  }
  told() {}
}
/** Registers a processor that gets its first settings with its options, before the first sample. */
const add = (name, Kind) => registerProcessor(name, class extends Kind {
  constructor(o) { super(o); if (o.processorOptions?.first) this.told(o.processorOptions.first); }
});

add('clock', class extends Unit {
  static parameterDescriptors = [knob('bpm', 110, 20, 400), knob('swing', 0, 0, 0.45)];
  phase = 0; // of one bar of four beats
  process(_, outs, p) {
    const step = p.bpm[0] / 240 / sampleRate, late = 1 + p.swing[0];
    for (let i = 0; i < outs[0][0].length; i++) {
      const eighth = (this.phase * 8) % 1, pair = eighth * 2; // two sixteenths; swing delays the second one
      outs[0][0][i] = pair < 0.5 || (pair >= late && pair < late + 0.5) ? 1 : 0;
      outs[1][0][i] = eighth < 0.5 ? 1 : 0;
      outs[2][0][i] = (this.phase * 4) % 1 < 0.5 ? 1 : 0;
      outs[3][0][i] = this.phase < 0.5 ? 1 : 0;
      if ((this.phase += step) >= 1) this.phase -= 1;
    }
    return this.alive;
  }
});

add('seq', class extends Unit {
  static parameterDescriptors = [knob('length', 16, 1, 16), knob('move', 0)];
  steps = []; at = -1; was = 0; note = 0; play = false;
  told(m) { this.steps = m.steps; }
  process([clock], [pitch, gate], p) {
    const c = clock[0], len = Math.round(p.length[0]);
    for (let i = 0; i < pitch[0].length; i++) {
      const now = c ? c[i] : 0;
      if (now > ON && this.was <= ON) {
        this.at = (this.at + 1) % len;
        const s = this.steps[this.at];
        this.play = typeof s === 'number';
        if (this.play) this.note = s;
        this.port.postMessage(this.at);
      }
      this.was = now;
      pitch[0][i] = (this.note + p.move[0]) / 12;
      gate[0][i] = this.play && now > ON ? 1 : 0;
    }
    return this.alive;
  }
});

add('env', class extends Unit {
  static parameterDescriptors = [knob('a', 0.005), knob('d', 0.2), knob('s', 0.5), knob('r', 0.3), knob('amount', 1)];
  v = 0; top = 1; rising = false; was = 0;
  process([gate], [out], p) {
    const g = gate[0], up = 1 / Math.max(1, p.a[0] * sampleRate), down = ease(p.d[0] / 3), off = ease(p.r[0] / 3), hold = Math.min(1, Math.max(0, p.s[0]));
    for (let i = 0; i < out[0].length; i++) {
      const now = g ? g[i] : 0;
      if (now > ON && this.was <= ON) { this.rising = true; this.top = now; } // the height of the gate is how hard the key was hit
      if (now <= ON) this.rising = false;
      this.was = now;
      if (this.rising) {
        this.v += up * this.top;
        if (this.v >= this.top) { this.v = this.top; this.rising = false; }
      } else this.v += now > ON ? (hold * this.top - this.v) * down : -this.v * off;
      out[0][i] = this.v * p.amount[0];
    }
    if (this.v < 1e-6) this.v = 0;
    return this.alive;
  }
});

const BEATS = { // one bar of kick, snare and hat, in 16 steps or in 12 for a shuffle; X is hit harder than x
  rock: ['X.......X.x.....', '....X.......X...', 'X.x.X.x.X.x.X.x.'],
  shuffle: ['X.....X.....', '...X.....X..', 'X.xX.xX.xX.x'],
  funk: ['X.x.......X..x..', '....X..x.x..X..x', 'X.x.X.x.X.x.X.x.'],
  slow: ['X.........x.....', '........X.......', 'X...x...X...x...'],
  click: ['................', '................', 'X...x...x...x...'],
};
add('beat', class extends Unit {
  // Gates for three drums. The bar runs on while the pedal is off, so that a beat switched back on still fits the loop.
  static parameterDescriptors = [knob('bpm', 100, 20, 400)];
  rows = BEATS.rock; going = false; phase = 0; gap = true;
  told({ beat, going, fresh }) {
    if (beat) this.rows = BEATS[beat];
    if (going !== undefined) this.going = going;
    if (fresh) { this.phase = 0; this.gap = true; }
  }
  process(_, outs, p) {
    const step = p.bpm[0] / 240 / sampleRate, size = this.rows[0].length;
    for (let i = 0; i < outs[0][0].length; i++) {
      const at = this.phase * size, open = this.going && !this.gap && at % 1 < 0.5;
      this.rows.forEach((row, n) => { const c = row[Math.floor(at)]; outs[n][0][i] = !open || c === '.' ? 0 : c === 'X' ? 1 : 0.6; });
      if (this.gap) { this.gap = false; continue; } // one empty sample, or a first hit right after another would not be one
      if ((this.phase += step) >= 1) this.phase -= 1;
    }
    return this.alive;
  }
});

add('drum', class extends Unit {
  static parameterDescriptors = [knob('tune', 0), knob('decay', 0.3, 0.005, 5), knob('level', 0.8)];
  kind = 'kick'; was = 0; t = 1e9; phase = 0; low = 0; low2 = 0; hit = 1;
  told(m) { this.kind = m.sound; }
  process([gate], [out], p) {
    const g = gate[0], o = out[0], ratio = 2 ** (p.tune[0] / 12), decay = p.decay[0], kind = this.kind;
    for (let i = 0; i < o.length; i++) {
      const now = g ? g[i] : 0;
      if (now > ON && this.was <= ON) { this.t = 0; this.phase = 0; this.hit = now; }
      this.was = now;
      const t = this.t++ / sampleRate;
      if (t > decay * 8) { o[i] = 0; continue; }
      const fade = Math.exp(-t / (decay / 2)), white = Math.random() * 2 - 1;
      let s;
      if (kind === 'kick') {
        this.phase += TAU * ratio * (48 + 170 * Math.exp(-t / 0.028)) / sampleRate;
        s = Math.sin(this.phase) * fade + white * 0.25 * Math.exp(-t / 0.003);
      } else if (kind === 'snare') {
        this.phase += TAU * ratio * (185 + 60 * Math.exp(-t / 0.02)) / sampleRate;
        this.low += (white - this.low) * 0.18;
        s = Math.sin(this.phase) * 0.55 * Math.exp(-t / 0.06) + (white - this.low) * 0.6 * fade;
      } else if (kind === 'hat') {
        this.low += (white - this.low) * Math.min(0.9, 0.55 * ratio);
        this.low2 += (white - this.low - this.low2) * 0.5;
        s = (white - this.low - this.low2) * 0.9 * fade;
      } else {
        const burst = t < 0.03 ? Math.exp(-(t % 0.01) / 0.004) : fade; // three quick hits, then the tail
        const f = Math.min(0.5, 0.16 * ratio);
        this.low += (white - this.low) * f;
        this.low2 += (this.low - this.low2) * f * 0.5;
        s = (this.low - this.low2) * 1.7 * burst;
      }
      o[i] = s * p.level[0] * this.hit;
    }
    return this.alive;
  }
});

// Riffs: [sixteenth, MIDI notes, how long they ring in sixteenths, spread of the strum in ms], `bars` long, then again.
const pick = (bar, notes) => [0, 2, 3, 4, 5, 4, 3, 2].map((n, i) => [bar * 16 + i * 2, [notes[n]], i ? 8 : 16, 0]);
const strum = (bar, notes) => [[0, 7, 14], [6, 3, 9], [8, 7, 12], [12, 3, 9], [14, 3, 9]].map(([at, len, ms]) => [bar * 16 + at, at === 6 || at === 14 ? notes.slice(-4).reverse() : notes, len, ms]);
const shuffle = (bar, root) => [7, 7, 9, 7, 10, 7, 9, 7].map((up, i) => [bar * 16 + i * 2 + (i % 2 ? 0.6 : 0), [root, root + up], i % 2 ? 1.3 : 2.2, 3]);
const heavy = (bar, roots) => [[0, 0, 3], [3, 0, 0.8], [4, 0, 0.8], [5, 0, 0.8], [6, 1, 3], [9, 0, 0.8], [10, 0, 0.8], [11, 0, 0.8], [12, 2, 4]]
  .map(([at, r, len]) => [bar * 16 + at, len > 2 ? [roots[r], roots[r] + 7, roots[r] + 12] : [40], len, 4]);
const RIFFS = {
  picking: { bars: 4, hits: [...pick(0, [45, 52, 57, 60, 64, 67]), ...pick(1, [41, 48, 53, 57, 60, 64]), ...pick(2, [48, 52, 55, 60, 64, 67]), ...pick(3, [43, 50, 55, 59, 62, 67])] },
  chords: { bars: 4, hits: [...strum(0, [40, 47, 52, 55, 62, 64]), ...strum(1, [48, 52, 55, 62, 64]), ...strum(2, [43, 47, 50, 55, 62, 67]), ...strum(3, [50, 57, 62, 66])] },
  blues: { bars: 4, hits: [...shuffle(0, 40), ...shuffle(1, 45), ...shuffle(2, 40), ...shuffle(3, 47)] },
  lead: { bars: 4, hits: [[0, 59, 2], [2, 62, 2], [4, 64, 4], [8, 67, 2], [10, 64, 2], [12, 62, 4], [16, 59, 2], [18, 57, 2], [20, 55, 4], [24, 57, 2], [26, 59, 6], [34, 64, 2], [36, 67, 2], [38, 69, 4], [42, 67, 2],
    [44, 69, 2], [46, 71, 6], [52, 74, 2], [54, 71, 2], [56, 69, 2], [58, 67, 2], [60, 64, 4]].map(([at, note, len]) => [at, [note], len, 0]) },
  // Played with a slide: the last number is where each note comes from, in semitones above or below it.
  slide: { bars: 4, hits: [[0, 64, 3, -2], [3, 68, 3, -1], [6, 71, 6, -2], [12, 73, 2, -2], [14, 71, 2, 2], [16, 74, 5, -3], [21, 71, 3, 3], [24, 68, 7, -1], [32, 69, 3, -2], [35, 73, 3, -1], [38, 76, 9, -3],
    [48, 71, 3, -2], [51, 69, 3, 2], [54, 67, 3, 2], [57, 64, 7, -2]].map(([at, note, len, from]) => [at, [note], len, 0, from]) },
  // Notes that end in .5 lie between two frets. The scale is Hüseyni on F sharp, over two droning strings.
  microtonal: { bars: 4, hits: [...[[0, 61, 3], [3, 62.5, 1], [4, 61, 2], [6, 59, 2], [8, 57, 2], [10, 59, 2], [12, 55.5, 4], [16, 54, 2], [18, 55.5, 2], [20, 57, 2], [22, 59, 2], [24, 57, 3], [27, 55.5, 1], [28, 54, 4],
    [32, 64, 3], [35, 62.5, 1], [36, 61, 2], [38, 62.5, 2], [40, 64, 2], [42, 66, 2], [44, 62.5, 4], [48, 61, 2], [50, 59, 2], [52, 57, 2], [54, 55.5, 2], [56, 57, 2], [58, 55.5, 2], [60, 54, 4]].map(([at, note, len]) => [at, [note], len, 0]),
  ...Array.from({ length: 32 }, (_, i) => [i * 2, [i % 2 ? 49 : 42], 1.5, 0])].sort((a, b) => a[0] - b[0]) },
  heavy: { bars: 2, hits: [...heavy(0, [40, 43, 45]), ...heavy(1, [40, 46, 45])] },
};

add('guitar', class extends Unit {
  static parameterDescriptors = [knob('bpm', 100, 20, 400), knob('tone', 0.55, 0, 1), knob('level', 0.8)];
  // Karplus and Strong's plucked string (1983): a burst of noise goes round a delay line that loses its highs.
  strings = Array.from({ length: 6 }, () => ({ line: new Float32Array(4096), at: 0, len: 100, want: 100, bend: 0, low: 0, keep: 0, left: 0, wait: -1, note: 0, ring: 0, hit: 1 }));
  riff = 'picking'; beat = 0; next = 0; was = 0; last = null; glide = ease(0.01); slow = ease(0.035); // the string plucked last is the one that bends and slurs
  told(m) {
    if (m.riff) { this.riff = m.riff; this.beat = 0; this.next = 0; }
    if (m.pluck !== undefined) this.pluck(m.pluck, 2.5, (m.wait ?? 0) * sampleRate / 1000, m.hit);
    if (m.over) this.glide = ease(m.over / 3000);
    if (this.last && m.bend !== undefined) this.last.bend = m.bend;
    if (this.last && m.slur !== undefined) { this.last.note = m.slur; this.last.keep = this.fade(this.last); }
    if (m.mute) for (const s of this.strings) { s.keep *= 0.8; s.wait = -1; }
  }
  pluck(note, ring, wait, hit = 1, from) {
    const s = from !== undefined ? this.strings[0] : this.strings.find((x) => x.note === note) ?? this.strings.reduce((a, b) => (a.left < b.left ? a : b));
    this.last = s;
    Object.assign(s, { note, ring, hit, from, age: 0, bend: 0, wait: Math.round(wait), left: Math.round(wait + (ring + 0.15) * sampleRate) });
  }
  fade = (s) => 0.001 ** (1 / (440 * 2 ** ((s.note - 69) / 12) * Math.max(0.08, s.ring)));
  shake = (s) => (s.from === undefined ? 0 : 0.2 * Math.sin(TAU * 5.5 * s.age) * Math.min(1, Math.max(0, s.age - 0.2) * 4)); // a slide trembles once it has arrived
  size = (s, bright, bend = s.bend + this.shake(s)) => Math.min(4000, Math.max(2, sampleRate / (440 * 2 ** ((s.note + bend - 69) / 12)) - (1 - bright) / bright)); // the damping delays the wave a little too
  start(s, tone, bright) {
    s.want = this.size(s, bright);
    s.len = s.from === undefined ? s.want : this.size(s, bright, s.from);
    s.keep = this.fade(s);
    const n = Math.ceil(s.len) + 1, burst = new Float32Array(n), soft = 0.12 + 0.75 * tone, near = Math.max(1, Math.round(n * 0.17));
    let low = 0, top = 1e-6;
    for (let i = 0; i < n; i++) burst[i] = low += (Math.random() * 2 - 1 - low) * soft;
    const mean = burst.reduce((a, b) => a + b) / n, put = burst.map((v, i) => v - mean - (burst[(i - near + n) % n] - mean) * 0.7); // plucked near the bridge
    for (const v of put) top = Math.max(top, Math.abs(v));
    for (let i = 0; i < n; i++) s.line[(s.at - n + i + 4096) & 4095] = put[i] * 0.5 * s.hit / top;
  }
  process([pitch, gate], [out], p) {
    const o = out[0], g = gate[0], r = RIFFS[this.riff], tone = p.tone[0], sixteenth = sampleRate * 15 / p.bpm[0], bright = 0.35 + 0.6 * tone;
    for (const s of this.strings) if (s.left > 0 && s.wait < 0) { s.want = this.size(s, bright); s.age += o.length / sampleRate; }
    for (let i = 0; i < o.length; i++) {
      if (r) {
        while (this.next < r.hits.length && r.hits[this.next][0] <= this.beat) {
          const [, notes, len, ms, from] = r.hits[this.next++];
          notes.forEach((n, j) => this.pluck(n, len * sixteenth / sampleRate * (len < 1 ? 0.7 : 1.6), j * ms / 1000 * sampleRate, 1, from));
        }
        if ((this.beat += 1 / sixteenth) >= r.bars * 16) { this.beat -= r.bars * 16; this.next = 0; }
      }
      const now = g ? g[i] : 0;
      if (now > ON && this.was <= ON) this.pluck(Math.max(24, Math.min(100, Math.round(60 + 12 * (pitch[0] ? pitch[0][i] : 0)))), 2.5, 0, now);
      this.was = now;
      let sum = 0;
      for (const s of this.strings) {
        if (s.wait >= 0 && s.wait-- === 0) this.start(s, tone, bright);
        if (s.left <= 0) continue;
        s.left--;
        s.len += (s.want - s.len) * (s.from === undefined ? this.glide : this.slow);
        const back = s.at - s.len, whole = Math.floor(back), part = back - whole;
        const v = s.line[(whole + 4096) & 4095] * (1 - part) + s.line[(whole + 4097) & 4095] * part;
        s.low += (v - s.low) * bright;
        s.line[s.at] = s.low * s.keep;
        s.at = (s.at + 1) & 4095;
        sum += v;
      }
      o[i] = sum * p.level[0];
    }
    return this.alive;
  }
});

add('wah', class extends Unit {
  // After the Mu-Tron III: how loud you play moves the filter. With Sense at 0, Low alone moves it: that is the foot wah. The filter is Andrew Simper's state-variable form.
  static parameterDescriptors = [knob('sense', 0.4, 0, 1), knob('low', 250, 40, 3000), knob('peak', 4, 0.7, 20), knob('level', 1)];
  mode = 'bandpass'; power = 0; a = 0; b = 0; up = ease(0.004); down = ease(0.1);
  told(m) { this.mode = m.mode; }
  process([[x]], [[out]], p) {
    const width = 1 / p.peak[0], band = this.mode === 'bandpass', gain = p.level[0] * (band ? width : Math.sqrt(width));
    for (let i = 0; i < out.length; i++) {
      const v = (x ? x[i] : 0) + 1e-20, e = v * v; // the tiny number keeps a fading tail away from the slowest floats
      this.power += (e - this.power) * (e > this.power ? this.up : this.down);
      const g = Math.tan(Math.PI * Math.min(6000, p.low[0] + 12000 * p.sense[0] * Math.sqrt(this.power)) / sampleRate);
      const a1 = 1 / (1 + g * (g + width)), rest = v - this.b, a = a1 * (this.a + g * rest), b = this.b + g * a;
      this.a = 2 * a - this.a;
      this.b = 2 * b - this.b;
      out[i] = (band ? a : b) * gain;
    }
    return this.alive;
  }
});

add('phaser', class extends Unit {
  // Four all-pass stages that sweep together, added to the sound that went in: two notches that move.
  static parameterDescriptors = [knob('rate', 0.4, 0.01, 20), knob('depth', 0.8, 0, 1), knob('back', 0.3, 0, 0.8)];
  at = 0; last = 0; z = [0, 0, 0, 0];
  process([[x]], [[out]], p) {
    const step = p.rate[0] / sampleRate, back = p.back[0];
    for (let i = 0; i < out.length; i++) {
      if ((this.at += step) >= 1) this.at -= 1;
      const v = (x ? x[i] : 0) + 1e-20, hz = 180 * 2 ** (Math.abs(this.at * 2 - 1) * p.depth[0] * 3.6), c = Math.exp(-TAU * hz / sampleRate);
      let s = v + this.last * back;
      for (let n = 0; n < 4; n++) { const y = this.z[n] - c * s; this.z[n] = s + c * y; s = y; }
      this.last = s;
      out[i] = (v + s * (1 - back / 2)) * 0.6;
    }
    return this.alive;
  }
});

add('octave', class extends Unit {
  // Below: the lows of the note, turned upside down on every second wave, as the octave dividers of the 1970s did it.
  // Above: the wave folded up around zero, which doubles its pitch.
  static parameterDescriptors = [knob('dry', 0.8, 0, 1), knob('down', 0.6, 0, 1), knob('up', 0, 0, 1)];
  a = 0; b = 0; mid = 0; top = 0; ready = false; side = 1; soft = ease(1 / (TAU * 250)); slow = ease(0.004); fall = ease(0.05);
  process([[x]], [[out]], p) {
    for (let i = 0; i < out.length; i++) {
      const v = (x ? x[i] : 0) + 1e-20, was = this.b;
      this.a += (v - this.a) * this.soft;
      this.b += (this.a - this.b) * this.soft;
      this.top = Math.max(Math.abs(this.b), this.top * (1 - this.fall));
      if (this.b > this.top * 0.3) this.ready = true; // a real wave, not a ripple near zero
      if (this.ready && was > 0 && this.b <= 0) { this.side = -this.side; this.ready = false; }
      const fold = Math.abs(v);
      this.mid += (fold - this.mid) * this.slow;
      out[i] = v * p.dry[0] + this.b * this.side * 2 * p.down[0] + (fold - this.mid) * 1.5 * p.up[0];
    }
    return this.alive;
  }
});

add('loop', class extends Unit {
  // One switch: record, loop, add to it, stop adding. The sound that comes in always passes through.
  static parameterDescriptors = [knob('level', 1, 0, 2)];
  state = 'empty'; tape = null; at = 0; size = 0; end = 0; tail = 0; beat = 0; lag = 0; feed = 0; soft = ease(0.005);
  go(state) { this.port.postMessage(this.state = state); }
  /** `lag` is how late the guitar arrives, in seconds; `beat` is one beat of the drums, when they play. */
  told({ clear, lag = 0, beat = 0 }) {
    if (clear) { this.tape = null; this.end = 0; this.go('empty'); return; }
    if (this.end) return; // it closes by itself, at the end of this beat
    lag = Math.round(lag * sampleRate);
    if (this.state === 'empty' || this.state === 'record') { this.lag = lag; this.beat = beat * sampleRate; }
    if (this.state === 'empty') { this.tape = [0, 1].map(() => new Float32Array(60 * sampleRate)); this.at = 0; this.go('record'); } // made only when needed: 23 MB
    else if (this.state === 'record') { if (this.at > 0.1 * sampleRate) this.fit(); }
    else { this.tail = 0; this.lag = Math.min(this.size - 1, lag); this.go(this.state === 'play' ? 'over' : 'play'); }
  }
  /** Without drums a loop is as long as it was played. With them it is a whole number of beats, or the two would drift apart. */
  fit() {
    const { beat } = this, most = this.tape[0].length;
    if (!beat) { this.lag = 0; this.close(this.at); return; }
    const size = Math.round(beat * Math.min(Math.max(1, Math.round(this.at / beat)), Math.floor(most / beat)));
    if (size > this.at) this.end = size; else this.close(size);
  }
  close(size) {
    const late = this.at - size, spill = Math.min(late, this.lag = Math.min(size - 1, this.lag));
    this.tail = this.lag - spill; // what was played before the end is still on its way, and belongs to the start of the tape
    this.size = size; this.at = (late + this.lag) % size; this.end = 0; this.feed = Math.min(1, spill / 256);
    for (const t of this.tape) for (let i = 0; i < 256; i++) { t[i] *= i / 256; t[this.size - 1 - i] *= i / 256; } // no click where the end meets the start
    for (const t of this.tape) for (let i = 0; i < spill; i++) t[i] += t[size + i] * Math.min(1, i / 256);
    this.go('play');
  }
  process([x], [out], p) {
    const l = x[0], r = x[1] ?? l;
    for (let i = 0; i < out[0].length; i++) {
      const a = l && Number.isFinite(l[i]) ? l[i] : 0, b = r && Number.isFinite(r[i]) ? r[i] : 0;
      out[0][i] = a; out[1][i] = b;
      if (!this.tape) continue;
      const [t, u] = this.tape;
      if (this.state === 'record') { t[this.at] = a; u[this.at] = b; if (++this.at === (this.end || t.length)) { if (this.end) this.close(this.end); else this.fit(); } continue; }
      out[0][i] += t[this.at] * p.level[0]; out[1][i] += u[this.at] * p.level[0];
      this.feed += ((this.state === 'over' || this.tail > 0 ? 1 : 0) - this.feed) * this.soft;
      if (this.tail > 0) this.tail--;
      if (this.feed > 1e-4) { const w = (this.at - this.lag + this.size) % this.size; t[w] += a * this.feed; u[w] += b * this.feed; } // a guitar arrives late by the delay of the sound card, so it is written that much earlier
      if (++this.at === this.size) this.at = 0;
    }
    return this.alive;
  }
});

add('reverb', class extends Unit {
  // Freeverb by Jezar at Dreampoint (public domain): eight combs, then four all-passes, once for each ear.
  static parameterDescriptors = [knob('size', 0.7, 0, 1), knob('damp', 0.4, 0, 1), knob('mix', 0.3, 0, 1)];
  ears = [0, 23].map((spread) => {
    const line = (n) => ({ b: new Float32Array(Math.round((n + spread) * sampleRate / 44100)), i: 0, low: 0 });
    return { combs: [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(line), passes: [556, 441, 341, 225].map(line) };
  });
  process([input], [out], p) {
    const keep = 0.7 + 0.28 * p.size[0], damp = p.damp[0] * 0.4, wet = p.mix[0] * 3, dry = 1 - p.mix[0] * 0.6, l = input[0], r = input[1] ?? l;
    for (let i = 0; i < out[0].length; i++) {
      const a = l ? l[i] : 0, b = r ? r[i] : 0, x = (a + b) * 0.015;
      for (let e = 0; e < 2; e++) {
        let sum = 0;
        for (const c of this.ears[e].combs) {
          const y = c.b[c.i];
          c.low = y * (1 - damp) + c.low * damp;
          c.b[c.i] = x + c.low * keep + 1e-20; // the tiny number keeps a fading tail away from the slowest floats
          if (++c.i === c.b.length) c.i = 0;
          sum += y;
        }
        for (const c of this.ears[e].passes) {
          const y = c.b[c.i];
          c.b[c.i] = sum + y * 0.5;
          if (++c.i === c.b.length) c.i = 0;
          sum = y - sum;
        }
        out[e][i] = (e ? b : a) * dry + sum * wet;
      }
    }
    return this.alive;
  }
});

// Runs one compiled Faust program. Input 0 is its sound; input n is the cable into its knob n - 1. (faustwasm's own
// processor file gives a program no jacks for its knobs, and its other way needs blob: scripts, which this site refuses.)
const MATH = {};
for (const f of ['abs', 'acos', 'asin', 'atan', 'atan2', 'ceil', 'cos', 'exp', 'floor', 'log', 'log10', 'pow', 'round', 'sin', 'sqrt', 'tan', 'acosh', 'asinh', 'atanh', 'cosh', 'sinh', 'tanh']) MATH[`_${f}`] = MATH[`_${f}f`] = Math[f];
MATH._max_ = MATH._max_f = Math.max;
MATH._min_ = MATH._min_f = Math.min;
MATH._fmod = MATH._fmodf = (x, y) => x % y;
MATH._remainder = MATH._remainderf = (x, y) => x - Math.round(x / y) * y;
MATH._isnan = MATH._isnanf = Number.isNaN;
MATH._isinf = MATH._isinff = (x) => Math.abs(x) === Infinity;
MATH._copysign = MATH._copysignf = (x, y) => (Object.is(Math.sign(y), -0) || y < 0 ? -Math.abs(x) : Math.abs(x));

add('faust', class extends Unit {
  constructor(o) {
    super(o);
    const { program, values, cv } = o.processorOptions;
    const host = { ...MATH, memoryBase: 0, tableBase: 0, memory: new WebAssembly.Memory({ initial: 100 }), table: new WebAssembly.Table({ initial: 0, element: 'anyfunc' }) };
    this.dsp = new WebAssembly.Instance(program.module, { env: host }).exports;
    Object.assign(this, { program, values, cv, sent: [] });
    // Memory, in bytes: the program's own state, the two lists of channel addresses, then 128 samples for each channel.
    const { size, ins, outs } = program, { memory } = this.dsp, start = ((size + 7) & ~7) + (ins + outs) * 4, end = start + (ins + outs) * 512;
    this.lists = (size + 7) & ~7;
    if (memory.buffer.byteLength < end) memory.grow(Math.ceil((end - memory.buffer.byteLength) / 65536));
    this.dsp.init(0, sampleRate);
    const list = new Int32Array(memory.buffer, this.lists, ins + outs);
    this.channels = Array.from(list, (_, c) => { list[c] = start + c * 512; return new Float32Array(memory.buffer, start + c * 512, 128); });
  }
  told(m) { this.values[m.knob] = m.value; }
  process(ins, [out]) {
    const { program, channels, dsp } = this;
    if (!dsp) return false;
    try {
      program.controls.forEach((c, i) => {
        const cable = ins[i + 1][0], v = Math.min(c.max, Math.max(c.min, this.values[i] + (cable ? cable[0] * this.cv[i] : 0)));
        if (v !== this.sent[i]) dsp.setParamValue(0, c.index, this.sent[i] = v);
      });
      for (let c = 0; c < program.ins; c++) { const x = ins[0][c] ?? ins[0][0]; if (x) channels[c].set(x); else channels[c].fill(0); }
      dsp.compute(0, 128, this.lists, this.lists + program.ins * 4);
      out.forEach((o, c) => o.set(channels[program.ins + c]));
    } catch (e) { this.dsp = null; this.port.postMessage({ error: String(e.message ?? e) }); } // a program that crashes goes silent
    return this.alive;
  }
});

// The last stop for every sound. It turns the volume down at once when a peak passes 0.9 and lets go slowly, so nothing
// clips and nobody's ears are hurt. A sample that is not a number becomes silence and is reported. It adds no delay.
add('limiter', class extends Unit {
  gain = 1; peak = 0; loud = 0; count = 0; tape = null; fill = 0; bad = false; free = ease(0.12);
  told({ record }) {
    if (!record && this.tape) this.flush(true);
    this.tape = record ? [new Float32Array(8192), new Float32Array(8192)] : null;
    this.fill = 0;
  }
  flush(last) { this.port.postMessage({ tape: this.tape.map((t) => t.slice(0, this.fill)), last }); this.fill = 0; }
  process([input], [[left, right]]) {
    const l = input[0], r = input[1] ?? l;
    for (let i = 0; i < left.length; i++) {
      let a = l ? l[i] : 0, b = r ? r[i] : 0;
      if (!Number.isFinite(a + b)) { a = b = 0; if (!this.bad) this.port.postMessage({ bad: this.bad = true }); }
      const top = Math.max(Math.abs(a), Math.abs(b));
      this.gain += (1 - this.gain) * this.free;
      if (top * this.gain > 0.9) this.gain = 0.9 / top;
      left[i] = a *= this.gain;
      right[i] = b *= this.gain;
      this.loud = Math.max(this.loud, top);
      this.peak = Math.max(this.peak, top * this.gain);
      if (this.tape) { this.tape[0][this.fill] = a; this.tape[1][this.fill] = b; if (++this.fill === 8192) this.flush(false); }
    }
    if ((this.count += left.length) >= 2048) { this.port.postMessage({ peak: this.peak, loud: this.loud }); this.count = this.peak = this.loud = 0; this.bad = false; }
    return this.alive;
  }
});
