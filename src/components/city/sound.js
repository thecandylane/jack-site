// The rain one can switch on over the city: filtered noise, and now and then a drop with a note in it. Nothing is
// loaded, and nothing sounds before the visitor presses the button.
const NOTES = [523.25, 587.33, 698.46, 783.99, 880, 1046.5, 1174.66]; // no two of them clash

let ctx, out, timer;

function start() {
  ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
  const noise = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
  for (const c of [0, 1]) { const a = noise.getChannelData(c); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
  for (const [type, frequency, level] of [['bandpass', 3400, 0.12], ['lowpass', 380, 0.15]]) { // the hiss, and the city under it
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = noise; source.loop = true; filter.type = type; filter.frequency.value = frequency; filter.Q.value = 0.4; gain.gain.value = level;
    source.connect(filter).connect(gain).connect(out); source.start();
  }
  document.addEventListener('visibilitychange', () => { if (timer) document.hidden ? ctx.suspend() : ctx.resume(); });
}

function drop() {
  if (document.hidden || Math.random() < 0.55) return;
  const t = ctx.currentTime, tone = ctx.createOscillator(), gain = ctx.createGain(), side = ctx.createStereoPanner();
  tone.frequency.setValueAtTime(NOTES[Math.floor(Math.random() * NOTES.length)] * (Math.random() < 0.3 ? 2 : 1), t);
  gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.006 + Math.random() * 0.024, t + 0.006); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  side.pan.value = Math.random() * 1.6 - 0.8; tone.connect(gain).connect(side).connect(out); tone.start(t); tone.stop(t + 0.4);
}

/** Switches the rain on or off, softly. Call it from a click: a browser lets nothing sound before one. */
export function rain(on) {
  if (!ctx) { if (!on) return; start(); }
  clearInterval(timer); timer = on ? setInterval(drop, 170) : 0;
  if (on) ctx.resume();
  out.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, on ? 0.6 : 0.15);
  if (!on) setTimeout(() => { if (!timer) ctx.suspend(); }, 900);
}
