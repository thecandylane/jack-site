'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CHORDS, SCALES, TUNING, createPlayer, noteAt, notesOf, rake } from '@/lib/air/hands';
import { DEFAULT, KEYS, advice, cameraError, capoOf, chordName, guitarBoard, nameOf, rootOf } from '@/lib/air/guitar';
import { chainOf, dropModule, editModule, fitCode, packPatch, setChain, unpackPatch } from '@/lib/music/patch';
import { programOf } from '@/lib/music/faust';
import { keepBoard, keptBoard } from '@/lib/music/keep';
import { createEngine } from '@/lib/music/engine';
import { titleOf } from '../music/Board';
import Neck, { stepsOf } from './Neck';
import Sound from './Sound';

const MODES = [['chords', 'Chords'], ['solo', 'Solo']];
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
const QUIET = { step: null, bend: 0, chord: null };
const middle = (list) => (list.length ? list.toSorted((a, b) => a - b)[list.length >> 1] : null);
const push = (list, v) => { list.push(v); if (list.length > 90) list.shift(); };
const ms = (v) => `${Math.round(v)} ms`;

/** Sends the newest camera picture to the worker whenever it is free, and hands the answer on with its times. */
function follow(video, worker, answer) {
  let busy = null, next = null, seen = -1, gone = false;
  const wait = (f) => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(f) : requestAnimationFrame((now) => f(now, {})));
  const send = async (shot) => {
    busy = shot; next = null;
    try {
      const picture = await createImageBitmap(video);
      if (gone) return picture.close();
      shot.sent = performance.now();
      worker.postMessage({ picture, t: shot.t }, [picture]);
    } catch { busy = null; } // no picture this time
  };
  const each = (now, { captureTime }) => {
    if (gone) return;
    wait(each);
    if (video.currentTime === seen) return;
    seen = video.currentTime;
    const known = captureTime > 0 && now - captureTime < 2000, shot = { t: known ? captureTime : now, known };
    if (busy) next = shot; else send(shot);
  };
  worker.onmessage = ({ data }) => {
    const shot = busy;
    busy = null;
    if (gone) return;
    if (next) send(next);
    answer(data, shot);
  };
  wait(each);
  return () => { gone = true; };
}

export default function Air() {
  const [state, setState] = useState('off'), [note, say] = useState('Press start, or play the neck below with a mouse or the keys.'), [tip, setTip] = useState('');
  const [set, setSet] = useState({ key: 'A', scale: 'Minor pentatonic', mode: 'chords', lefty: false }), [volume, setVolume] = useState(0.8);
  const [now, setNow] = useState(QUIET), [lag, setLag] = useState(null);
  const [board, setBoard] = useState(DEFAULT), [from, setFrom] = useState('Air guitar'), [mine, setMine] = useState(null); // from is null on the visitor's own board
  const [editing, setEditing] = useState(null), [version, setVersion] = useState(0); // version goes up when code is compiled
  const video = useRef(null), canvas = useRef(null), audio = useRef(null), run = useRef(null), patch = useRef(board), yours = useRef(null), live = useRef({}), upstroke = useRef(false);
  const root = rootOf(set.key), capo = capoOf(set.key, set.scale), scale = SCALES[set.scale];
  live.current = { ...set, root, capo, notes: scale, volume };

  // ---------- sound ----------
  const hush = () => { const a = audio.current; if (a?.engine) { a.engine.volume(0); a.sleep = setTimeout(() => a.ctx.suspend(), 150); } };
  /** The engine, awake. The first call must come from a click or a key press. */
  const wake = useCallback(() => {
    let a = audio.current;
    if (!a) {
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // an iPhone's silent switch would mute the page
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      let bad = 0;
      a = audio.current = { ctx, ready: createEngine(ctx).then((e) => {
        e.sync(patch.current); e.volume(live.current.volume);
        e.on.error = (id, text) => { const m = patch.current.modules.find((x) => x.id === id); if (m) say(`${titleOf(m)}: ${text}.`); };
        e.on.bad = () => {
          e.restart();
          if (++bad <= 5) return;
          bad = 0;
          const why = 'A pedal keeps making numbers that are not sound, so the page stopped. Take that pedal off or choose another board.';
          if (run.current) stop(why); else { hush(); say(why); }
        };
        a.engine = e;
        return e;
      }) };
      a.ready.catch((e) => { audio.current = null; say(`This browser could not start the sound: ${e.message}`); });
    }
    clearTimeout(a.sleep);
    a.ctx.resume();
    a.engine?.volume(live.current.volume);
    return a.ready;
  }, []);
  const loud = (v) => { setVolume(v); audio.current?.engine?.volume(v); };
  const strum = (engine, chord, dir, speed) => {
    const hit = Math.min(1, 0.25 + speed / 16) * (dir === 'up' ? 0.8 : 1); // a hand on its way back up is heard as a soft stroke
    for (const s of rake(notesOf(chord, live.current.capo), { dir, speed })) engine.noteOn(s.note, hit, s.after);
  };

  // ---------- the same guitar by mouse and keys ----------
  const act = useRef(null);
  act.current ??= {
    pick(step) { wake().then((e) => e.noteOn(noteAt(step, live.current.notes, live.current.root), 0.8), () => {}); setNow({ ...QUIET, step }); },
    slur(step) { audio.current?.engine?.slur(noteAt(step, live.current.notes, live.current.root)); setNow({ ...QUIET, step }); },
    bend(by, over) { audio.current?.engine?.bend(by, over); setNow((n) => ({ ...n, bend: by })); },
    chord(i) { // null mutes
      upstroke.current = !upstroke.current;
      wake().then((e) => (i === null ? e.mute() : strum(e, CHORDS[i], upstroke.current ? 'down' : 'up', 9)), () => {});
      setNow({ ...QUIET, chord: i });
    },
  };

  // ---------- camera ----------
  const stop = useCallback((why = 'Stopped. The camera is off.') => {
    const r = run.current;
    if (!r) return;
    run.current = null;
    r.gone = true;
    delete document.documentElement.dataset.busy;
    clearInterval(r.clock);
    r.unfollow?.();
    r.stream?.getTracks().forEach((t) => t.stop());
    r.worker?.terminate(); // never close(): on close the library would send its usage counts
    if (video.current) video.current.srcObject = null;
    canvas.current?.getContext('2d').clearRect(0, 0, canvas.current.width, canvas.current.height);
    hush();
    setState('off'); setTip(''); setLag(null); setNow(QUIET); say(why);
  }, []);

  const start = async () => {
    if (run.current) return;
    if (!navigator.mediaDevices?.getUserMedia) return say('This browser cannot open a camera. The keys below play the same guitar.');
    if (document.featurePolicy?.allowsFeature('camera') === false) return say('This page needs a full load before it may ask for the camera. Reload it and press start again.');
    const r = run.current = { gone: false, hands: [], reach: [], find: [], every: [], lost: [], last: 0, light: 1, tip: '' };
    document.documentElement.dataset.busy = 'camera'; // the rain behind the page holds still and leaves its time to the hands
    setState('starting'); say('Asking for the camera.');
    const sound = wake();
    try {
      r.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } } });
    } catch (e) { return r.gone ? undefined : stop(cameraError(e.name)); }
    if (r.gone) return r.stream.getTracks().forEach((t) => t.stop());
    r.stream.getVideoTracks()[0].onended = () => { if (!r.gone) stop('The camera was unplugged or taken by another app.'); };
    try {
      const v = video.current;
      v.srcObject = r.stream;
      await v.play();
      if (r.gone) return;
      say('The camera is on. Getting the hand tracker, about 22 MB the first time. The first start can take 10 seconds.');
      const engine = await sound;
      if (r.gone) return; // stopped while the sound woke up: start no worker that nobody would end
      r.worker = new Worker(new URL('./tracker.worker.js', import.meta.url));
      await new Promise((ok, no) => {
        r.worker.onmessage = ({ data }) => (data.ready ? ok() : no(new Error(data.error)));
        r.worker.onerror = (e) => no(new Error(e.message || 'its file did not load'));
        r.worker.postMessage({});
      });
      if (r.gone) return;
      r.worker.onerror = null;
      play(r, engine, v);
      setState('on'); say('Ready. Stretch one hand out as if it holds the neck, and strum with the other.');
    } catch (e) { if (!r.gone) stop(`The hand tracker could not start: ${e.message}. The keys below play the same guitar.`); }
  };

  function play(r, engine, v) {
    const settings = () => { const { mode, scale: s, lefty, root: k } = live.current; return { mode, scale: s, lefty, root: k, aspect: v.videoWidth / v.videoHeight }; };
    const player = r.player = createPlayer(settings()), eye = Object.assign(document.createElement('canvas'), { width: 16, height: 12 }).getContext('2d', { willReadFrequently: true });
    let away = true, bend = 0, struck = 0;
    r.tune = () => player.set(settings());

    r.unfollow = follow(v, r.worker, (data, shot) => {
      if (data.error) return stop(`The hand tracker stopped: ${data.error}. Press start to try again.`);
      const { hands, t } = data, f = player.frame(hands, t), p = f.played;
      if (p?.kind === 'strum') strum(engine, p.chord, p.dir, p.speed);
      if (p?.kind === 'pick') engine.noteOn(p.note, Math.min(1, 0.4 + p.speed / 12));
      if (p?.kind === 'slur') engine.slur(p.note);
      if (f.picking && (f.bend !== bend || p?.kind === 'pick')) engine.bend(bend = f.bend);
      if (f.away && !away) engine.mute();
      away = f.away;

      const done = performance.now();
      if (p && p.kind !== 'slur') struck = done;
      if (shot.known) push(r.reach, shot.sent - shot.t);
      push(r.find, done - shot.sent);
      if (r.last) push(r.every, done - r.last);
      r.last = done; r.hands = hands;
      if (f.sees.fret) push(r.lost, f.sees.strum ? 0 : 1);
      setNow((n) => {
        const step = f.picking ? f.under : null, chord = f.picking || !f.neck ? null : f.zone, up = Math.round(f.bend * 10) / 10;
        return n.step === step && n.chord === chord && n.bend === up ? n : { step, chord, bend: up };
      });
      draw(canvas.current, v, hands, f, live.current, done - struck < 140);
    });

    r.clock = setInterval(() => {
      eye.drawImage(v, 0, 0, 16, 12);
      const px = eye.getImageData(0, 0, 16, 12).data;
      let sum = 0;
      for (let k = 0; k < px.length; k += 4) sum += px[k] * 0.3 + px[k + 1] * 0.6 + px[k + 2] * 0.1;
      const every = middle(r.every) ?? 0, text = advice({ hands: r.hands, aspect: v.videoWidth / v.videoHeight, light: sum / (px.length / 4) / 255, every, lost: r.lost.reduce((a, b) => a + b, 0) / 90 });
      if (text === r.tip) setTip(text); // the same twice in a row, so it does not flicker
      r.tip = text;
      const { baseLatency = 0, outputLatency } = engine.ctx;
      if (r.find.length > 5) setLag({ reach: middle(r.reach), find: middle(r.find), out: (baseLatency + (outputLatency ?? 0)) * 1000, whole: outputLatency !== undefined, every });
    }, 600);
  }
  useEffect(() => { run.current?.tune?.(); }, [set]);

  // ---------- the board: the page's own, a ready-made one, or the visitor's from a link, from this tab or changed here ----------
  const put = useCallback((next, name) => {
    patch.current = next;
    if (name === null) { yours.current = next; setMine(next); }
    setBoard(next); setFrom(name);
    audio.current?.engine?.sync(next);
  }, []);
  const sounds = useRef(null);
  sounds.current ??= {
    box: (el) => el?.scrollIntoView({ block: 'nearest' }),
    change(fn) {
      const next = fn(patch.current);
      if (next === patch.current) return;
      put(next, null);
      keepBoard(next).then((kept) => { if (kept && location.hash.startsWith('#p=')) history.replaceState(null, '', location.pathname); }); // or a reload would open the link's older board
    },
    turn: (id, port, v) => sounds.current.change((p) => editModule(p, id, (m) => ({ knobs: { ...m.knobs, [port]: v } }))),
    stomp: (id) => sounds.current.change((p) => editModule(p, id, (m) => ({ on: !m.on }))),
    code: setEditing,
    pick(b) { setEditing(null); put(guitarBoard(b.make()), b.name); say(`You are playing through “${b.name}”.`); },
    back() { setEditing(null); put(yours.current, null); say('Your board is back.'); },
    open: async () => { location.href = `/music#p=${await packPatch(patch.current)}`; },
  };
  sounds.current.compiled = (text, program) => { // CodeBox shows an error thrown here
    const own = patch.current.modules.find((m) => m.id === editing);
    if (!program.ins) {
      const why = 'This code makes its own sound and has no input, so a guitar cannot go through it. The music page can play it.';
      if (own.code === text) { sounds.current.change((p) => dropModule(setChain(p, chainOf(p).ids.filter((x) => x !== own.id)), own.id)); say(`${why} It is off the floor.`); }
      throw new Error(why);
    }
    setVersion((v) => v + 1);
    sounds.current.change((p) => fitCode(editModule(p, own.id, () => ({ code: text })), own.id));
  };

  useEffect(() => {
    const read = async (first) => {
      const link = location.hash.startsWith('#p=');
      if (!link && first !== true) return;
      try {
        const sent = link ? await unpackPatch(location.hash.slice(3)) : await keptBoard();
        if (!sent || (!link && yours.current)) return;
        const next = guitarBoard(sent), code = next.modules.some((m) => m.type === 'faust' && m.code && !programOf(m.code));
        if (!chainOf(next).out) throw new Error('This board has no output.');
        setEditing(null);
        put(next, null);
        say(`Playing through ${link ? 'the board from the link' : 'the board you changed last in this tab'}. ${code ? 'It holds code someone wrote. The sound passes it by until you read and compile it below.' : 'Press start.'}`);
      } catch (e) { say(`${e.message} The page kept its own guitar.`); }
    };
    read(true);
    addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, [put]);

  useEffect(() => {
    const off = () => stop();
    addEventListener('pagehide', off);
    return () => { removeEventListener('pagehide', off); off(); audio.current?.ctx.close(); audio.current = null; };
  }, [stop]);

  const on = state !== 'off', choose = (more) => setSet((s) => ({ ...s, ...more }));
  const ringing = now.step === null ? null : noteAt(now.step, scale, root), total = lag && (lag.reach ?? 0) + lag.find + lag.out;
  return (
    <div className="mu air" onPointerDown={(e) => e.stopPropagation() /* a press here is not a press on the falling letters */}>
      <div className="mu-top">
        <button type="button" className="mu-play" aria-pressed={on} onClick={on ? () => stop() : start}>{on ? '■ stop' : '▶ start'}</button>
        <label className="mu-vol"><span>volume</span><input type="range" min="0" max="1" step="0.01" value={volume} onChange={(e) => loud(+e.target.value)} /></label>
        <p role="status">{note}</p>
      </div>
      <p className="air-size">Start opens your camera and downloads the hand tracker from this site, about 22 MB the first time. The pictures are read on your computer and then dropped. None are sent or stored.</p>

      <div className="mu-bar">
        <label>key <select value={set.key} onChange={(e) => choose({ key: e.target.value })}>{KEYS.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>scale <select value={set.scale} onChange={(e) => choose({ scale: e.target.value })}>{Object.keys(SCALES).map((s) => <option key={s}>{s}</option>)}</select></label>
        <span className="mu-bar air-modes" role="group" aria-label="How to play">{MODES.map(([id, name]) => <button key={id} type="button" className="mu-btn" aria-pressed={set.mode === id} onClick={() => choose({ mode: id })}>{name}</button>)}</span>
        <button type="button" className="mu-btn" aria-pressed={set.lefty} onClick={() => choose({ lefty: !set.lefty })}>Left-handed</button>
      </div>

      <div className="air-stage">
        <div className="air-picture" data-on={on}>
          <video ref={video} muted playsInline aria-label="Your camera, mirrored" />
          <canvas ref={canvas} aria-hidden="true" />
          {!on && <p>The camera is off.</p>}
          {tip && <p className="tip" role="status">{tip}</p>}
        </div>
        <div className="air-now">
          <p className="big" aria-hidden="true">{ringing !== null ? nameOf(ringing) : now.chord !== null ? chordName(CHORDS[now.chord], capo) : '–'}</p>
          <p className="muted">{ringing !== null ? (now.bend > 0 ? `bent up ${now.bend.toFixed(1)} semitones` : 'single note') : now.chord !== null ? 'chord' : 'nothing held'}</p>
          <div className="air-chords" role="group" aria-label="Chords">
            {CHORDS.map((c, i) => <button key={c.name} type="button" className="mu-btn" aria-pressed={now.chord === i} onClick={() => act.current.chord(i)}><b>{chordName(c, capo)}</b><span>key {i + 1}</span></button>)}
          </div>
          {lag && (
            <div className="air-lag">
              <p><b>{lag.reach === null ? 'At least ' : 'About '}{ms(total)}</b> from hand to sound, as far as this page can measure.</p>
              <ul>
                <li>{lag.reach === null ? 'Camera to page: this browser does not say.' : `Camera to page: ${ms(lag.reach)}, measured.`}</li>
                <li>Finding your hands: {ms(lag.find)}, measured.</li>
                <li>Page to speaker: {ms(lag.out)}, {lag.whole ? 'as the browser reports it.' : 'and this browser leaves part of it out.'}</li>
                <li>Not known: the time inside the camera, and in wireless headphones.</li>
                <li>Pictures read: {Math.round(1000 / lag.every)} a second. A strum can wait {ms(lag.every)} for the next one. The page looks up to {TUNING.lead} ms ahead to win some of this back.</li>
              </ul>
            </div>
          )}
        </div>
      </div>

      <Neck steps={stepsOf(scale)} scale={scale} root={root} now={now} lefty={set.lefty} act={act.current} />

      <section className="mu-box">
        <h2>How to play</h2>
        <ul>
          <li><b>Stand back</b> so that both arms fit in the picture, with a lot of light in front of you. In little light a fast hand blurs, and the page loses it.</li>
          <li><b>The neck</b> is drawn between your hands. It is as long as your longest reach so far. Drop both hands for a second to stop the sound and measure it again.</li>
          <li><b>Chords:</b> strum with one hand. The place of the other hand on the neck picks the chord. A real guitar in your hands works too.</li>
          <li><b>Solo:</b> press Solo, then pick up and down. Move the other hand away from you for low notes and closer for high ones. The big dots are the root of the scale.</li>
          <li><b>More notes:</b> a second, third or fourth stretched finger goes one note up the scale each. Change fingers without picking to slur.</li>
          <li><b>Bend:</b> pick a note, then push the neck hand across the neck.</li>
          <li><b>Vibrato:</b> shake the neck hand while the note rings.</li>
          <li><b>No camera:</b> press the neck, slide sideways to slur and up or down to bend. On a keyboard, A to &apos; are the notes, Z and X change the octave, Shift bends, 1 to 4 are the chords, and 0 mutes.</li>
        </ul>
      </section>

      <Sound board={board} from={from} mine={Boolean(mine)} version={version} editing={editing} act={sounds.current} say={say} />
    </div>
  );
}

/** Draws the hands, the neck between them, and the line where the strings hang under the strumming hand. */
function draw(c, v, hands, f, { lefty, notes, capo }, struck) {
  if (!c) return;
  if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
  const g = c.getContext('2d'), look = getComputedStyle(c), { width: w, height: h } = c;
  const neck = look.getPropertyValue('--accent'), pick = look.getPropertyValue('--key');
  g.clearRect(0, 0, w, h);
  g.lineWidth = w / 200; g.lineCap = g.lineJoin = 'round';
  const row = [...hands].sort((a, b) => (a.points[0].x - b.points[0].x) * (lefty ? -1 : 1)); // the strumming hand first
  row.forEach(({ points }, i) => {
    const strums = row.length > 1 ? i === 0 : f.sees.strum;
    g.strokeStyle = g.fillStyle = strums ? pick : neck;
    g.beginPath();
    for (const bone of BONES) bone.forEach((k, j) => g[j ? 'lineTo' : 'moveTo'](points[k].x * w, points[k].y * h));
    g.stroke();
    for (const p of points) { g.beginPath(); g.arc(p.x * w, p.y * h, w / 160, 0, 7); g.fill(); }
    if (strums && f.line !== null) {
      g.lineWidth = struck ? w / 80 : w / 320;
      g.beginPath(); g.moveTo((points[0].x - 0.14) * w, f.line * h); g.lineTo((points[0].x + 0.14) * w, f.line * h); g.stroke();
      g.lineWidth = w / 200;
    }
  });
  if (!f.neck) return;
  const dot = ({ x, y }, r) => { g.beginPath(); g.arc(x * w, y * h, r, 0, 7); g.fill(); };
  g.strokeStyle = g.fillStyle = look.getPropertyValue('--fg');
  g.lineWidth = w / 320;
  g.beginPath(); g.moveTo(f.neck[0].x * w, f.neck[0].y * h); g.lineTo(f.neck.at(-1).x * w, f.neck.at(-1).y * h); g.stroke();
  const bg = look.getPropertyValue('--bg'), at = f.neck[f.picking ? f.place : f.zone];
  if (f.picking) {
    f.neck.forEach((p, i) => dot(p, i % notes.length ? w / 130 : w / 70));
    g.fillStyle = bg; dot(at, w / 34); g.fillStyle = neck; dot(at, w / 44);
    return;
  }
  const [a, b] = f.neck, r = Math.min(w / 22, 0.45 * Math.hypot((a.x - b.x) * w, (a.y - b.y) * h));
  g.font = `${r * 0.8}px ${look.getPropertyValue('--t')}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  f.neck.forEach((p, i) => {
    const here = p === at;
    g.fillStyle = here ? neck : bg; dot(p, r); g.stroke();
    g.save(); g.translate(p.x * w, p.y * h); g.scale(-1, 1); // the picture is a mirror, the letters are not
    g.fillStyle = here ? bg : g.strokeStyle; g.fillText(chordName(CHORDS[i], capo), 0, r * 0.05); g.restore();
  });
}
