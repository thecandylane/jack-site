// Turns a patch into sound. `sync(patch)` compares the patch with what is already playing and changes only the
// difference, so every edit, undo and loaded link goes through one path. The browser's own audio nodes do most of the
// work; worklet.js does the rest. It also runs on an OfflineAudioContext, which is how the starters are checked.
//
// Another page can use it without the board:
//   const music = await createEngine(new AudioContext({ latencyHint: 'interactive' }));  // after a click
//   music.sync(await unpackPatch(link));  music.noteOn(64, 0.9);  music.noteOff(64);
import { MODULES } from './modules.js';
import { loopCables } from './patch.js';
import { programOf, specOf } from './faust.js';

const MIDDLE_C = 261.6256;
const curve = (f, n = 8193) => Float32Array.from({ length: n }, (_, i) => f((i / (n - 1)) * 2 - 1));
// Drive reaches 80 times, so its curves cover -80..80. A square-root curve in front gives the quiet part most points.
const BEND = { soft: Math.tanh, hard: (x) => Math.max(-0.8, Math.min(0.8, x)), fuzz: (x) => Math.sign(x) * (1 - Math.exp(-Math.abs(x) * 3)) * (x > 0 ? 0.95 : 0.7) };
const bendCurve = (kind) => curve((x) => BEND[kind](Math.sign(x) * x * x * 80));
const ROOT = curve((x) => Math.sign(x) * Math.sqrt(Math.abs(x))), STRAIGHT = curve((x) => x, 3);
const ONE = { channelCount: 1, channelCountMode: 'explicit' }; // both ears go into one, as in a pedal
const plug = (n) => (Array.isArray(n) ? n : [n, 0]); // a jack is a node, or a node and which of its jacks

export async function createEngine(ctx, worklet = new URL('./worklet.js', import.meta.url)) {
  await ctx.audioWorklet.addModule(String(worklet));
  const live = new Map(), wires = new Map(), offline = ctx.length > 0;
  const on = { step() {}, meter() {}, error() {}, bad() {}, tape() {}, loop() {} }; // the page sets these
  let patch = { modules: [], cables: [] }, card = null, hiss;

  const gain = (v = 1) => new GainNode(ctx, { gain: v });
  const steady = (v = 0) => { const n = new ConstantSourceNode(ctx, { offset: v }); n.start(); return n; };
  const filter = (type, frequency, o) => new BiquadFilterNode(ctx, { type, frequency, Q: 0, ...o });
  const unit = (name, { inputs = 1, outputs = 1, channels = 1, first, ...o } = {}) =>
    new AudioWorkletNode(ctx, name, { numberOfInputs: inputs, numberOfOutputs: outputs, outputChannelCount: Array(outputs).fill(channels), processorOptions: { first }, ...o });
  /** Holds a loop within -4..4, so repeats turned past the top get loud but never endless. */
  const leash = () => { const a = gain(0.25), b = gain(4); a.connect(new WaveShaperNode(ctx, { curve: STRAIGHT })).connect(b); return [a, b]; };
  const slide = (p, v, now) => {
    if (now || offline || ctx.state !== 'running') { p.cancelScheduledValues(0); p.value = v; } else p.setTargetAtTime(v, ctx.currentTime, 0.012);
  };

  const master = gain(), volume = gain(), limiter = unit('limiter', { channels: 2 });
  const ear = new AnalyserNode(ctx, { fftSize: 8192 }), heard = new Float32Array(8192); // hears the sound card before any pedal
  master.connect(volume).connect(limiter).connect(ctx.destination);
  limiter.port.onmessage = ({ data }) => (data.bad ? on.bad() : data.tape ? on.tape(data) : on.meter(data));

  // A knob: the audio parameters it sets (base + scale * value), and where a cable goes when that is somewhere else.
  const dial = (params, { scale = 1, base = 0, jack } = {}) => ({ params: [params].flat(), scale, base, jack });
  const dials = (node, ...names) => Object.fromEntries(names.map((n) => [n, dial(node.parameters.get(n))]));
  /** One knob for wet and dry: the dry sound drops by `keep` when the knob is full. */
  const blend = (dry, wet, keep) => { const c = steady(), less = gain(-keep); wet.gain.value = 0; c.connect(wet.gain); c.connect(less).connect(dry.gain); return { ...dial(c.offset), stop: c }; };
  /** An effect with a switch: the sound goes past it when it is off, without a click, and echoes still ring out. */
  const effect = (first, last, o) => {
    const input = gain(), send = gain(), past = gain(0), out = gain();
    input.connect(send).connect(first);
    input.connect(past).connect(out);
    last.connect(out);
    return { ins: { in: input }, outs: { out }, power: (yes, now) => { slide(send.gain, yes ? 1 : 0, now); slide(past.gain, yes ? 0 : 1, now); }, ...o };
  };

  /** Does a looper hold something? Then the drums have to keep their place in the bar. */
  const looping = () => [...live.values()].some((n) => n.type === 'loop' && n.state !== 'empty');

  const BUILD = {
    osc(m) {
      const o = new OscillatorNode(ctx, { type: m.choices.wave, frequency: MIDDLE_C }), pitch = gain(1200), tune = steady(), fine = steady(), out = gain();
      for (const n of [pitch, tune, fine]) n.connect(o.detune);
      o.connect(out); o.start();
      return { ins: { pitch }, outs: { out }, dials: { tune: dial(tune.offset, { scale: 100 }), fine: dial(fine.offset), level: dial(out.gain) }, choose: (v) => { o.type = v; }, stop: [o, tune, fine] };
    },
    noise() {
      if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); hiss.copyToChannel(Float32Array.from({ length: hiss.length }, () => Math.random() * 2 - 1), 0); }
      const n = new AudioBufferSourceNode(ctx, { buffer: hiss, loop: true }), f = filter('lowpass', 6000), out = gain();
      n.connect(f).connect(out); n.start();
      return { ins: {}, outs: { out }, dials: { tone: dial(f.frequency, { jack: [f.detune] }), level: dial(out.gain) }, stop: [n] };
    },
    drum(m) {
      const n = unit('drum', { first: m.choices });
      return { unit: n, ins: { gate: n }, outs: { out: n }, dials: dials(n, 'tune', 'decay', 'level'), choose: (sound) => n.port.postMessage({ sound }) };
    },
    guitar(m) {
      const n = unit('guitar', { inputs: 2, first: m.choices });
      return { unit: n, ins: { pitch: [n, 0], gate: [n, 1] }, outs: { out: n }, dials: dials(n, 'bpm', 'tone', 'level'), choose: (riff) => n.port.postMessage({ riff }) };
    },
    // One channel, so a guitar in the left jack of a sound card is heard in both ears.
    input() { const out = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' }); card?.connect(out); return { ins: {}, outs: { out }, dials: { level: dial(out.gain) } }; },
    keys() {
      const pitch = steady(), gate = steady(), n = { ins: {}, outs: { pitch, gate }, stop: [pitch, gate], held: [], glide: 0 };
      n.dials = { glide: { set: (v) => { n.glide = v; } } };
      return n;
    },
    key() {
      const pitch = steady(), p = pitch.offset;
      let set = false; // the first value stands at once, every later one glides there in about a second
      return { ins: {}, outs: { pitch }, dials: { note: { scale: 1 / 12, jack: [p], set: (v) => { if (set && !offline) p.setTargetAtTime(v / 12, ctx.currentTime, 0.25); else p.value = v / 12; set = true; } } }, stop: [pitch] };
    },
    clock() {
      const n = unit('clock', { inputs: 0, outputs: 4 });
      return { unit: n, ins: {}, outs: { s16: [n, 0], s8: [n, 1], s4: [n, 2], bar: [n, 3] }, dials: dials(n, 'bpm', 'swing') };
    },
    seq(m) {
      const n = unit('seq', { outputs: 2, first: { steps: m.steps } });
      n.port.onmessage = ({ data }) => on.step(m.id, data);
      return { unit: n, ins: { clock: n }, outs: { pitch: [n, 0], gate: [n, 1] }, dials: dials(n, 'length', 'move') };
    },
    filter(m) {
      const a = filter(m.choices.mode), b = filter(m.choices.mode); // two in a row: 24 dB an octave
      a.connect(b);
      let peak = 0;
      const set = (v) => { peak = v; const band = a.type === 'bandpass'; slide(a.Q, band ? 0.6 : 0); slide(b.Q, band ? 0.5 + v / 2 : v); };
      return effect(a, b, { dials: { cutoff: dial([a.frequency, b.frequency], { jack: [a.detune, b.detune] }), res: { set, scale: 1, jack: [b.Q] } }, choose: (v) => { a.type = b.type = v; set(peak); } });
    },
    env() { const n = unit('env'); return { unit: n, ins: { gate: n }, outs: { out: n }, dials: dials(n, 'a', 'd', 's', 'r', 'amount') }; },
    amp() { const g = gain(0); return { ins: { in: g }, outs: { out: g }, dials: { level: dial(g.gain) } }; },
    lfo(m) {
      const o = new OscillatorNode(ctx, { type: m.choices.wave }), out = gain();
      o.connect(out); o.start();
      return { ins: {}, outs: { out }, dials: { rate: dial(o.frequency), depth: dial(out.gain) }, choose: (v) => { o.type = v; }, stop: [o] };
    },
    mixer() {
      const out = gain(), [a, b, c, d] = [0, 1, 2, 3].map(() => { const g = gain(); g.connect(out); return g; });
      return { ins: { in1: a, in2: b, in3: c, in4: d }, outs: { out }, dials: { a: dial(a.gain), b: dial(b.gain), c: dial(c.gain), d: dial(d.gain) } };
    },
    drive(m) {
      const tight = filter('highpass', 70), push = gain(), fit = gain(1 / 80), root = new WaveShaperNode(ctx, { curve: ROOT }), level = filter('highpass', 20); // fuzz bends one side more; the last filter centres it again
      const bend = new WaveShaperNode(ctx, { curve: bendCurve(m.choices.kind), oversample: '4x' }), tone = filter('lowpass'), out = gain();
      tight.connect(push).connect(fit).connect(root).connect(bend).connect(level).connect(tone).connect(out);
      return effect(tight, out, { dials: { gain: dial(push.gain), tone: dial(tone.frequency, { jack: [tone.detune] }), level: dial(out.gain) }, choose: (v) => { bend.curve = bendCurve(v); } });
    },
    tuner() { // it hears what comes in, on or off; on, it lets nothing out
      const a = new AnalyserNode(ctx, { fftSize: 4096 }), input = gain(), out = gain();
      input.connect(a); input.connect(out);
      return { ins: { in: input }, outs: { out }, analyser: a, power: (yes, now) => slide(out.gain, yes ? 0 : 1, now) };
    },
    preamp() {
      const push = gain(), bass = filter('lowshelf', 180), mid = filter('peaking', 480, { Q: 0.7 }), treble = filter('highshelf', 1600), bright = filter('peaking', 3200, { Q: 0.9 });
      push.connect(bass).connect(mid).connect(treble).connect(bright);
      return effect(push, bright, { dials: { gain: dial(push.gain), bass: dial(bass.gain), mid: dial(mid.gain), treble: dial(treble.gain), bright: dial(bright.gain) } });
    },
    comp() {
      const c = new DynamicsCompressorNode(ctx, { ratio: 6, knee: 12, attack: 0.004, release: 0.18 }), out = gain();
      c.connect(out);
      return effect(c, out, { dials: { sustain: dial(c.threshold, { scale: -45, base: -4 }), level: dial(out.gain) } });
    },
    wah(m) { const n = unit('wah', { ...ONE, first: m.choices }); return effect(n, n, { unit: n, dials: dials(n, 'sense', 'low', 'peak', 'level'), choose: (mode) => n.port.postMessage({ mode }) }); },
    foot() { const n = unit('wah', ONE); n.parameters.get('sense').value = 0; return effect(n, n, { unit: n, dials: { ...dials(n, 'peak', 'level'), pedal: dial(n.parameters.get('low')) } }); },
    phaser() { const n = unit('phaser', ONE); return effect(n, n, { unit: n, dials: dials(n, 'rate', 'depth', 'back') }); },
    octave() { const n = unit('octave', ONE); return effect(n, n, { unit: n, dials: dials(n, 'dry', 'down', 'up') }); },
    chorus() {
      const input = gain(), dry = gain(), wet = gain(), out = gain(), ears = new ChannelMergerNode(ctx, { numberOfInputs: 2 }), o = new OscillatorNode(ctx), swing = gain(0), flip = gain(-1);
      const [a, b] = [0.013, 0.017].map((delayTime, i) => { const d = new DelayNode(ctx, { maxDelayTime: 0.05, delayTime }); input.connect(d).connect(ears, 0, i); return d; });
      input.connect(dry).connect(out); ears.connect(wet).connect(out);
      o.connect(swing).connect(a.delayTime); swing.connect(flip).connect(b.delayTime); o.start();
      return effect(input, out, { dials: { rate: dial(o.frequency), depth: dial(swing.gain, { scale: 0.006 }), mix: blend(dry, wet, 0.4) }, stop: [o] });
    },
    tremolo() { // the volume is 1 - depth + depth * wave, so it never passes 1
      const g = gain(), o = new OscillatorNode(ctx), swing = gain(0), less = gain(-1), depth = steady();
      o.connect(swing).connect(g.gain); depth.connect(swing.gain); depth.connect(less).connect(g.gain); o.start();
      return effect(g, g, { dials: { rate: dial(o.frequency), depth: dial(depth.offset, { scale: 0.5 }) }, stop: [o, depth] });
    },
    delay() {
      const input = gain(), dry = gain(), wet = gain(), out = gain(), d = new DelayNode(ctx, { maxDelayTime: 2.5 }), tone = filter('lowpass'), back = gain(), [a, b] = leash();
      input.connect(dry).connect(out);
      input.connect(d).connect(tone).connect(wet).connect(out);
      tone.connect(back).connect(a); b.connect(d);
      return effect(input, out, { dials: { time: dial(d.delayTime), repeat: dial(back.gain), tone: dial(tone.frequency, { jack: [tone.detune] }), mix: blend(dry, wet, 0.3) } });
    },
    reverb() { const n = unit('reverb', { channels: 2 }); return effect(n, n, { unit: n, dials: dials(n, 'size', 'damp', 'mix') }); },
    loop(m) {
      const n = unit('loop', { channels: 2 });
      const o = { unit: n, state: 'empty', ins: { in: n }, outs: { out: n }, dials: dials(n, 'level') };
      n.port.onmessage = ({ data }) => { o.state = data; on.loop(m.id, data); };
      on.loop(m.id, 'empty');
      return o;
    },
    beat(m) {
      const n = unit('beat', { inputs: 0, outputs: 3, first: m.choices }), input = gain(), level = gain(), out = gain();
      const kit = [['kick', 0.32, 0.9], ['snare', 0.2, 0.5], ['hat', 0.06, 0.28]].map(([sound, decay, loud], i) => {
        const d = unit('drum', { first: { sound } });
        d.parameters.get('decay').value = decay; d.parameters.get('level').value = loud;
        n.connect(d, i); d.connect(level);
        return d;
      });
      input.connect(out); level.connect(out);
      return { unit: n, kit, ins: { in: input }, outs: { out }, dials: { ...dials(n, 'bpm'), level: dial(level.gain) }, choose: (beat) => n.port.postMessage({ beat }), power: (going) => n.port.postMessage({ going, fresh: going && !looping() }) };
    },
    cab() {
      const low = filter('highpass', 80), bass = filter('lowshelf', 160), mid = filter('peaking', 650, { Q: 0.8 }), treble = filter('highshelf', 2200), bite = filter('peaking', 2600, { Q: 1.2, gain: 4 }), a = filter('lowpass', 4600), b = filter('lowpass', 5200);
      low.connect(bass).connect(mid).connect(treble).connect(bite).connect(a).connect(b);
      return effect(low, b, { dials: { bass: dial(bass.gain), mid: dial(mid.gain), treble: dial(treble.gain) } });
    },
    faust(m) {
      const p = programOf(m.code);
      if (!p) { const g = gain(); return { ins: { in: g }, outs: { out: g } }; } // not compiled yet: the sound passes through
      const names = Object.keys(p.knobs), knobs = names.map((k) => p.knobs[k]);
      const n = unit('faust', { inputs: 1 + names.length, channels: Math.min(2, p.outs), channelCount: Math.max(1, p.ins), channelCountMode: 'explicit', processorOptions: {
        program: { module: p.module, size: p.size, ins: p.ins, outs: p.outs, controls: knobs.map(({ index, min, max }) => ({ index, min, max })) }, cv: knobs.map((k) => k.cv), values: names.map((k, i) => m.knobs[k] ?? knobs[i].def) } });
      n.port.onmessage = ({ data }) => on.error(m.id, data.error);
      n.onprocessorerror = () => on.error(m.id, 'it could not start');
      const o = { unit: n, dials: Object.fromEntries(names.map((k, i) => [k, { set: (value) => n.port.postMessage({ knob: i, value }), jack: [[n, i + 1]], cv: 1 }])) };
      return p.ins ? effect(n, n, o) : { ...o, ins: {}, outs: { out: n } };
    },
    scope() { const a = new AnalyserNode(ctx, { fftSize: 2048 }); return { ins: { in: a }, outs: { out: a }, analyser: a }; },
    out() { const g = gain(); g.connect(master); return { ins: { in: g }, outs: {}, dials: { level: dial(g.gain) } }; },
  };

  function remove(id) {
    const n = live.get(id);
    for (const u of [n.unit, ...(n.kit ?? [])]) u?.port.postMessage('end');
    for (const s of n.stop ?? []) s.stop();
    for (const d of Object.values(n.dials ?? {})) d.stop?.stop();
    if (n.type === 'input') try { card?.disconnect(n.outs.out); } catch { /* it was never connected */ }
    for (const jack of [...Object.values(n.outs), ...Object.values(n.ins)]) plug(jack)[0].disconnect();
    live.delete(id);
  }

  /** Makes one cable and returns the function that removes it, or null when its end does not exist (yet). */
  function wire([from, out, to, port], loop) {
    const [src, jack = 0] = plug(live.get(from).outs[out]), b = live.get(to), k = specOf(patch.modules.find((m) => m.id === to)).knobs[port], d = b.dials?.[port];
    let line = [], ends = [];
    if (b.ins[port]) ends = [plug(b.ins[port])];
    else if (d && k) {
      line = [gain(d.cv ?? (k.oct ? k.oct * 1200 : (k.cv ?? k.max - k.min) * d.scale))];
      ends = (d.jack ?? d.params).map(plug);
    } else return null;
    if (loop) line = [...leash(), new DelayNode(ctx, { maxDelayTime: 0.1, delayTime: 128 / ctx.sampleRate }), ...line];
    // `leash` is already joined inside; the rest of the line is not.
    for (let i = loop ? 2 : 1; i < line.length; i++) line[i - 1].connect(line[i]);
    const last = line.at(-1), joins = line.length ? [[src, jack, line[0], 0], ...ends.map((e) => [last, 0, ...e])] : ends.map((e) => [src, jack, ...e]);
    const join = (how, [a, o, t, i]) => (t instanceof AudioParam ? a[how](t, o) : a[how](t, o, i));
    for (const j of joins) join('connect', j);
    return () => { for (const j of joins) try { join('disconnect', j); } catch { /* it went with its module */ } };
  }

  function sync(next) {
    const gone = new Set(live.keys()), fresh = new Set();
    patch = next;
    for (const m of next.modules) {
      const code = m.type === 'faust' ? programOf(m.code) : undefined;
      let n = live.get(m.id);
      gone.delete(m.id);
      if (n && (n.type !== m.type || n.code !== code)) { remove(m.id); n = null; }
      const now = !n;
      if (now) {
        n = Object.assign(BUILD[m.type](m), { type: m.type, code, at: {}, chosen: Object.values(m.choices)[0], steps: m.steps });
        live.set(m.id, n);
        fresh.add(m.id);
      }
      const [choice] = Object.values(m.choices);
      if (n.chosen !== choice) n.choose(n.chosen = choice);
      for (const [name, v] of Object.entries(m.knobs)) {
        const d = n.dials?.[name];
        if (!d || n.at[name] === v) continue;
        n.at[name] = v;
        if (d.set) d.set(v); else for (const p of d.params) slide(p, d.base + d.scale * v, now);
      }
      if (n.on !== m.on) n.power?.(n.on = m.on, now);
      if (n.steps !== m.steps) n.unit.port.postMessage({ steps: n.steps = m.steps });
    }
    for (const id of gone) remove(id);
    const loops = loopCables(next), want = new Map(next.cables.map((c) => [`${c.join(' ')}${loops.has(c) ? ' loop' : ''}`, c]));
    for (const [key, w] of wires) if (!want.has(key) || w.ids.some((id) => fresh.has(id) || !live.has(id))) { w.cut(); wires.delete(key); }
    for (const [key, c] of want) if (!wires.has(key)) { const cut = wire(c, loops.has(c)); if (cut) wires.set(key, { cut, ids: [c[0], c[2]] }); }
  }

  // ---------- notes: the last key pressed sounds; letting it go returns to the one before ----------
  const of = (type) => patch.modules.filter((m) => m.type === type).map((m) => [m, live.get(m.id)]);
  const tune = (n, note) => {
    const t = ctx.currentTime, v = (note - 60) / 12, p = n.pitch;
    p.cancelScheduledValues(t);
    if (n.glide > 0.002 && n.held.length > 1) p.setTargetAtTime(v, t, n.glide / 3); else p.setValueAtTime(v, t);
  };
  const guitars = (message) => { // to every guitar whose riff is off and that no cable plays
    for (const [m, n] of of('guitar')) if (m.choices.riff === 'off' && !patch.cables.some((c) => c[2] === m.id && c[3] === 'gate')) n.unit.port.postMessage(message);
  };
  const string = (note) => Math.max(24, Math.min(100, note));
  const gate = (n, v, wait = 0) => n.gate.setValueAtTime(v, ctx.currentTime + wait);

  return {
    ctx, on, sync,
    /** Plays a MIDI note on every keyboard module, and on every guitar whose riff is off. `hit` is 0..1; `wait`, in ms, is for the guitars alone. */
    noteOn(note, hit = 0.8, wait = 0) {
      const height = 0.55 + 0.45 * hit;
      for (const [, n] of of('keys')) {
        n.pitch ??= n.outs.pitch.offset; n.gate ??= n.outs.gate.offset;
        n.held = [...n.held.filter((x) => x !== note), note];
        tune(n, note);
        n.gate.cancelScheduledValues(0);
        if (n.held.length > 1) { gate(n, 0); gate(n, height, 0.004); } else gate(n, height); // over a held note: down and up, so the envelope starts over
      }
      guitars({ pluck: string(note), hit: height, wait });
    },
    /** The guitar string plucked last goes to a new note, or is pushed up by semitones, while it rings. `over` is in ms. */
    slur: (note, over = 20) => guitars({ slur: string(note), over }),
    bend: (semitones, over = 40) => guitars({ bend: semitones, over }),
    /** A hand laid on the guitar's strings. */
    mute: () => guitars({ mute: true }),
    noteOff(note) {
      for (const [, n] of of('keys')) {
        const top = n.held.at(-1);
        n.held = n.held.filter((x) => x !== note);
        if (!n.held.length) { n.gate?.cancelScheduledValues(0); if (n.gate) gate(n, 0); } else if (top === note) tune(n, n.held.at(-1));
      }
    },
    /** Presses the switch of a looper, or clears it. */
    loop(id, clear) {
      const { latency = 0 } = card?.mediaStream.getAudioTracks()[0]?.getSettings() ?? {}; // Firefox does not tell it, so there what is added sits a little late
      const drums = patch.modules.find((m) => m.type === 'beat' && m.on);
      live.get(id)?.unit.port.postMessage({ clear, beat: drums && 60 / drums.knobs.bpm, lag: card ? latency + (ctx.baseLatency || 0) + (ctx.outputLatency || 0) : 0 });
    },
    /** Builds everything again, so clocks and riffs start from the first beat together. A looper keeps what it recorded, and the drums under it their beat. */
    restart() { const kept = looping() ? ['loop', 'beat'] : ['loop']; for (const w of wires.values()) w.cut(); wires.clear(); for (const [id, n] of [...live]) if (!kept.includes(n.type)) remove(id); sync(patch); },
    volume: (v) => slide(volume.gain, v),
    record: (yes) => limiter.port.postMessage({ record: yes }),
    analyser: (id) => live.get(id)?.analyser,
    /** The sound card's last 0.09 seconds, before any pedal. */
    ear() { ear.getFloatTimeDomainData(heard); return heard.subarray(4096); },
    /** The visitor's own sound card as a media stream, or null to let go of it. */
    listen(stream) {
      card?.disconnect();
      card = stream && new MediaStreamAudioSourceNode(ctx, { mediaStream: stream });
      if (!card) return;
      card.connect(ear);
      for (const [, n] of of('input')) card.connect(n.outs.out);
    },
    /** The loudest moment of the sound card's last 0.2 seconds, 0..1. */
    heard() { ear.getFloatTimeDomainData(heard); return heard.reduce((a, v) => Math.max(a, Math.abs(v)), 0); },
  };
}
