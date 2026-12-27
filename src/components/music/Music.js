'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MODULES, fromTurn } from '@/lib/music/modules';
import { LIMITS, addCable, addLast, addModule, chainOf, editModule, fitCode, joinGuitar, makeModule, packPatch, readPatch, sourceOf, swapGuitar, unpackPatch } from '@/lib/music/patch';
import { programOf, specOf } from '@/lib/music/faust';
import { forgetBoard, keepBoard, keptBoard, saveBoard, savedBoards } from '@/lib/music/keep';
import { autoGain, pitchOf } from '@/lib/music/play';
import { createEngine } from '@/lib/music/engine';
import { STARTERS } from '@/lib/music/starters';
import { pdFolder, toPd } from '@/lib/music/pd';
import { wav } from '@/lib/music/wav';
import Board, { LOOP, titleOf } from './Board';
import Pedals from './Pedals';
import Keys from './Keys';
import CodeBox from './CodeBox';

const EMPTY = () => readPatch({ v: 1, name: 'My patch', modules: [{ id: 'out1', type: 'out', x: 420, y: 60 }], cables: [] });
const TAPE = 300; // seconds; five minutes is about 58 MB
const ms = (s) => `${Math.round(s * 1000)} ms`;
const listens = (p) => p.modules.some((m) => m.type === 'keys' || (m.type === 'guitar' && m.choices.riff === 'off'));

function save(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type })), a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const MCP = 'https://schliewesystems.com/mcp';

export default function Music() {
  const [patch, setPatch] = useState(STARTERS[0].make), [starter, setStarter] = useState(STARTERS[0].name), [view, setView] = useState('board');
  const [state, setState] = useState('off'), [volume, setVolume] = useState(0.8), [note, say] = useState('Press play.');
  const [version, setVersion] = useState(0); // goes up when code is compiled, because that changes what a module is
  const [editing, setEditing] = useState(null), [codeOpen, setCodeOpen] = useState(false), [taping, setTaping] = useState(0), [missing, setMissing] = useState(null);
  const [card, setCard] = useState(null), [midi, setMidi] = useState(null), [mapping, setMapping] = useState(false), [past, setPast] = useState(0);
  const sound = useRef(null), stream = useRef(null), meter = useRef(null), codeBox = useRef(null);
  const held = useRef(new Set()), old = useRef([]), lastKey = useRef(null), tape = useRef([]), map = useRef({}), aim = useRef(null), touched = useRef(false);
  const [loops, setLoops] = useState({}); // what each looper is doing
  const own = useRef(false), guitars = useRef({}); // does the visitor's own guitar play, and how both guitars were set last
  const [auto, setAuto] = useState(false), ears = useRef(null); // automatic gain, and what it has heard so far
  const [saved, setSaved] = useState([]), nameBox = useRef(null);
  const now = useRef({});
  now.current = { ...now.current, patch: now.current.patch ?? patch, starter, state, volume, mapping, loops };

  // ---------- the patch ----------
  const put = useCallback((next) => { now.current.patch = next; setPatch(next); }, []);
  const remember = () => { old.current = [...old.current.slice(-59), { patch: now.current.patch, starter: now.current.starter, touched: touched.current, own: own.current }]; setPast(old.current.length); };
  /** This board with this guitar plugged in, set the way it was last. */
  const swap = (board, type, plug = joinGuitar) => {
    for (const m of [sourceOf(now.current.patch), sourceOf(board)]) if (m) guitars.current[m.type] = m;
    const next = plug(board, type), set = guitars.current[type];
    return next === board || !set ? next : editModule(next, sourceOf(next).id, () => ({ knobs: set.knobs, choices: set.choices }));
  };
  /** Every edit goes through here. Edits with the same key, such as one turn of a knob, are one step to undo. */
  const change = useCallback((fn, key) => {
    const was = now.current.patch, next = fn(was);
    if (next === was) return;
    if (!key || key !== lastKey.current) remember();
    lastKey.current = key;
    touched.current = true;
    put(next);
    keepBoard(next);
  }, [put]);
  const undo = () => {
    const was = old.current.pop();
    if (!was) return;
    if (stream.current) own.current = was.own;
    // A step from before the guitar was plugged in, or from before it was unplugged, holds the wrong one.
    const next = own.current ? swap(was.patch, 'input') : stream.current || sourceOf(now.current.patch)?.type === 'guitar' ? swap(was.patch, 'guitar', swapGuitar) : was.patch;
    lastKey.current = null; setPast(old.current.length); setStarter(was.starter);
    touched.current = was.touched;
    put(next); keepBoard(next);
    if (!was.touched) history.replaceState(null, '', location.pathname); // or a reload brings back what was undone
    say('Undone.');
  };
  useEffect(() => { sound.current?.sync(patch); }, [patch, version]);

  // ---------- play and stop ----------
  const start = useCallback(async () => {
    if (now.current.state !== 'off') return;
    now.current.state = 'starting'; setState('starting');
    try {
      let s = sound.current;
      if (!s) {
        if (navigator.audioSession) navigator.audioSession.type = 'playback'; // an iPhone's silent switch would mute the page
        const ctx = new AudioContext({ latencyHint: 'interactive' });
        ctx.resume(); // still inside the visitor's click
        s = sound.current = await createEngine(ctx);
        let bad = 0;
        s.on.step = (id, i) => { const row = document.getElementById(`steps-${id}`); row?.querySelector('[data-now]')?.removeAttribute('data-now'); row?.children[i]?.setAttribute('data-now', ''); };
        s.on.meter = ({ peak, loud }) => { if (!meter.current) return; meter.current.style.setProperty('--level', Math.min(1, peak)); meter.current.dataset.loud = loud > 1.4 ? 'yes' : ''; };
        s.on.error = (id, text) => { const m = now.current.patch.modules.find((x) => x.id === id); if (m) say(`${titleOf(m)}: ${text}.`); };
        s.on.loop = (id, what) => { if (what !== (now.current.loops[id] ?? 'empty')) say(LOOP[what]); setLoops((l) => ({ ...l, [id]: what })); };
        s.on.bad = () => { if (++bad > 5) { stop(); bad = 0; say('A module keeps making numbers that are not sound, so the page stopped. Undo the last change and press play.'); } else s.restart(); };
        s.on.tape = ({ tape: piece, last }) => { tape.current.push(piece); if (last) { save(`${now.current.patch.name || 'patch'}.wav`, wav(tape.current, s.ctx.sampleRate), 'audio/wav'); tape.current = []; } };
      }
      clearTimeout(s.sleep);
      await Promise.race([s.ctx.resume(), new Promise((_, no) => setTimeout(no, 6000, new Error("the sound card isn't answering. Turn it on or unplug it, then try again.")))]);
      s.volume(now.current.volume);
      s.sync(now.current.patch);
      s.restart();
      for (const n of held.current) s.noteOn(n);
      now.current.state = 'on'; setState('on');
      say(listens(now.current.patch) && !now.current.patch.modules.some((m) => m.type === 'clock') ? 'Play the keys below.' : 'Playing.');
    } catch (e) {
      now.current.state = 'off'; setState('off');
      say(`Couldn't start the sound: ${e.message}`);
    }
  }, []);
  const stop = useCallback(() => {
    const s = sound.current;
    if (!s || now.current.state !== 'on') return;
    s.record(false); setTaping(0);
    s.volume(0);
    s.sleep = setTimeout(() => s.ctx.suspend(), 120);
    meter.current?.style.setProperty('--level', 0);
    now.current.state = 'off'; setState('off'); say('Stopped.');
  }, []);
  const loud = (v) => { now.current.volume = v; setVolume(v); if (now.current.state === 'on') sound.current.volume(v); };

  const open = useCallback((board, name, first) => {
    let next = own.current ? swap(board, 'input') : board;
    const tape = now.current.patch.modules.find((m) => m.type === 'loop' && (now.current.loops[m.id] ?? 'empty') !== 'empty'), drums = tape && now.current.patch.modules.find((m) => m.type === 'beat');
    if (tape && chainOf(next).out && next.modules.length < LIMITS.modules && !next.modules.some((m) => m.type === 'loop')) next = addLast(next, 'loop', { id: tape.id, knobs: tape.knobs }); // a loop plays on over the next board, and so do its drums
    if (drums && chainOf(next).out && next.modules.length < LIMITS.modules && !next.modules.some((m) => m.type === 'beat')) next = addLast(next, 'beat', { id: drums.id, on: drums.on, knobs: drums.knobs, choices: drums.choices });
    if (!first) remember();
    lastKey.current = null; now.current.starter = name;
    setStarter(name); setEditing(null); setMissing(null);
    put(next);
    if (now.current.state === 'on') { sound.current.sync(next); sound.current.restart(); }
  }, [put]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (s) => { open(s.make(), s.name); touched.current = false; history.replaceState(null, '', location.pathname); say(s.about); start().then(() => say(s.about)); };

  // ---------- the visitor's own boards, saved by name in this browser ----------
  useEffect(() => { setSaved(savedBoards()); }, []);
  const keep = async (e) => {
    e.preventDefault();
    const name = nameBox.current.value.trim(), old = saved.some((b) => b.name === name);
    if (!name) { nameBox.current.focus(); return say('Give it a name first.'); }
    if (old && starter !== `my ${name}` && !confirm(`Replace your board "${name}"?`)) return;
    try {
      setSaved(await saveBoard(name, now.current.patch));
      now.current.starter = `my ${name}`; setStarter(`my ${name}`);
      say(`Saved "${name}".`);
    } catch (e) { say(e.message); }
  };
  const openSaved = async ({ name, link }) => {
    try {
      const board = await unpackPatch(link);
      open(board, `my ${name}`);
      touched.current = true; keepBoard(now.current.patch); // so a reload opens it again
      nameBox.current.value = name;
      say(sourceOf(board)?.type === 'input' && !stream.current ? `${name}. Plug in your guitar to play it.` : `${name}.`);
    } catch (e) { say(e.message); }
  };
  const forget = (name) => { if (confirm(`Delete your board "${name}"?`)) { setSaved(forgetBoard(name)); say(`Deleted "${name}".`); } };

  // ---------- links ----------
  useEffect(() => {
    const read = async (first) => {
      if (!location.hash.startsWith('#p=')) {
        const kept = first === true && await keptBoard();
        if (kept && !touched.current) { open(kept, null, true); say('Your last board. Press play.'); }
        return;
      }
      try {
        const next = await unpackPatch(location.hash.slice(3)), code = next.modules.filter((m) => m.type === 'faust' && m.code && !programOf(m.code)).length;
        open(next, null, first === true);
        say(`Loaded from the link. ${code ? 'It has code in it, which stays off until you open it and press compile.' : 'Press play.'}`);
      } catch (e) { say(`${e.message} Here's the default board instead.`); }
    };
    read(true);
    addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, [open]);
  useEffect(() => { // the address bar always holds the patch, so a reload keeps it
    if (!touched.current) return;
    const id = setTimeout(async () => { const p = await packPatch(patch).catch(() => ''); if (p && p.length <= LIMITS.link && location.hash !== '#terminal') history.replaceState(null, '', `#p=${p}`); }, 700);
    return () => clearTimeout(id);
  }, [patch]);
  const share = async () => {
    const p = await packPatch(patch).catch(() => '');
    if (!p || p.length > LIMITS.link) return say('Too big for a link. Use fewer modules or shorter code.');
    const link = `${location.origin}${location.pathname}#p=${p}`;
    history.replaceState(null, '', `#p=${p}`);
    try { await navigator.clipboard.writeText(link); say('Link copied.'); } catch { say('Copy the link from the address bar.'); }
  };

  // ---------- notes, from the screen, the computer keys or MIDI ----------
  const down = useCallback((n, hit = 0.8) => { held.current.add(n); if (now.current.state === 'on') sound.current.noteOn(n, hit); else start(); }, [start]);
  const up = useCallback((n) => {
    held.current.delete(n);
    sound.current?.noteOff(n);
    if (now.current.state !== 'off') sound.current?.ctx.resume(); // a touch counts as a press only once the finger lifts
  }, []);

  // ---------- the visitor's own guitar ----------
  const source = useCallback((type) => {
    change((p) => swap(p, type));
    own.current = type === 'input';
  }, [change]); // eslint-disable-line react-hooks/exhaustive-deps
  const plugIn = useCallback(async (device) => {
    if (!navigator.mediaDevices?.getUserMedia) return say("This browser can't use a guitar input.");
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
      const next = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, latency: 0, ...(typeof device === 'string' && { deviceId: { exact: device } }) } });
      loud(Math.min(now.current.volume, 0.15)); // quiet first: speakers next to a microphone howl
      await start();
      if (now.current.state !== 'on') { next.getTracks().forEach((t) => t.stop()); return; }
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = next;
      if (!now.current.patch.modules.some((m) => m.type === 'input')) {
        if (!chainOf(now.current.patch).ids.length) open(STARTERS.find((s) => s.name === 'Clean guitar').make(), 'Clean guitar'); // no pedals here
        const next = swap(now.current.patch, 'input');
        put(next); keepBoard(next);
      }
      own.current = true;
      for (const step of old.current) step.own = true;
      sound.current.sync(now.current.patch);
      sound.current.listen(next);
      const [track] = next.getAudioTracks(), all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
      track.onended = () => { if (stream.current === next) unplug('Guitar unplugged.'); };
      setCard({ id: track.getSettings().deviceId, all: all.map((d) => [d.deviceId, d.label || 'sound card']), track });
      say(`${track.label || 'Your guitar'} is plugged in. Put headphones on, then turn the volume up.`);
    } catch (e) { say(e.name === 'NotAllowedError' ? 'Your browser blocked the input. Allow the microphone for this site and try again.' : `Couldn't open the input: ${e.message}`); }
  }, [open, put, start]); // eslint-disable-line react-hooks/exhaustive-deps
  const unplug = (why = 'Guitar unplugged.') => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null; own.current = false; ears.current = null; setAuto(false); sound.current?.listen(null); setCard(null); say(why);
  };
  const inMeter = useRef(null), [quiet, setQuiet] = useState(null);
  useEffect(() => { // shows what the sound card sends before any pedal, and says so when that is nothing or too little
    if (!card) return;
    let any = performance.now(), string = 0, enough = any, since = any, clock = sound.current.ctx.currentTime, stuck = false;
    const id = setInterval(() => {
      const peak = sound.current.heard(), t = performance.now();
      inMeter.current?.style.setProperty('--level', Math.sqrt(Math.min(1, peak)));
      if (peak > 0.002 || now.current.state !== 'on') any = t;
      if (peak > 0.015) string = t; // more than hiss
      if (peak * (sourceOf(now.current.patch)?.knobs.level ?? 1) > 0.1) enough = t;
      const input = ears.current && now.current.state === 'on' && now.current.patch.modules.find((m) => m.type === 'input');
      if (input) {
        const was = ears.current, { gain, ...next } = autoGain(was, peak, input.knobs.level, MODULES.input.knobs.level.max);
        ears.current = next;
        if (gain) {
          const level = Math.round(gain * 100) / 100;
          change((p) => editModule(p, input.id, (m) => ({ knobs: { ...m.knobs, level } })), 'auto');
          say(was.set ? `Too loud. Gain is now ${level}x.` : `Gain is set to ${level}x.`);
        }
      }
      if (t - since > 3000) { // a sound card that is switched off can hold up the sound of the whole page
        const at = sound.current.ctx.currentTime;
        stuck = now.current.state === 'on' && (at - clock) * 1000 < (t - since) * 0.8;
        since = t; clock = at;
      }
      setQuiet(stuck ? 'stuck' : t - any > 6000 ? 'none' : t - string < 3000 && t - enough > 6000 ? 'low' : null);
    }, 100);
    return () => { clearInterval(id); setQuiet(null); };
  }, [card, change]);
  const listenIn = () => { ears.current = auto ? null : {}; setAuto(!auto); say(auto ? 'Auto gain is off.' : 'Strum hard for a few seconds.'); };
  const [lag, setLag] = useState(null);
  useEffect(() => {
    if (!card) return setLag(null);
    const read = () => { const { ctx } = sound.current; setLag({ in: card.track.getSettings().latency, out: (ctx.baseLatency || 0) + (ctx.outputLatency || 0) }); };
    read();
    const id = setInterval(read, 2000);
    return () => clearInterval(id);
  }, [card]);

  // ---------- MIDI ----------
  const connectMidi = async () => {
    try {
      const access = await navigator.requestMIDIAccess(), late = new Set();
      let sustain = false;
      const hear = ({ data: [status, a, b = 0] }) => {
        const kind = status & 0xf0;
        if (kind === 0x90 && b) { late.delete(a); down(a, b / 127); }
        else if (kind === 0x80 || kind === 0x90) { if (sustain) late.add(a); else up(a); }
        else if (kind === 0xb0 && a === 64) { sustain = b >= 64; if (!sustain) { late.forEach(up); late.clear(); } }
        else if (kind === 0xb0 && a < 120) {
          if (now.current.mapping && aim.current) { map.current[a] = aim.current; aim.current = null; setMapping(false); say(`Mapped to control ${a}.`); }
          const [id, port] = map.current[a] ?? [], m = now.current.patch.modules.find((x) => x.id === id), k = m && specOf(m).knobs[port];
          if (k) turn(id, port, fromTurn(k, b / 127), 'midi'); else if (m && !port && b >= 64) stomp(id);
        }
      };
      const wire = () => { for (const i of access.inputs.values()) i.onmidimessage = hear; setMidi([...access.inputs.values()].filter((i) => i.state === 'connected').map((i) => i.name)); };
      access.onstatechange = wire;
      wire();
    } catch { say('Your browser blocked MIDI.'); }
  };

  // ---------- what the board and the pedals can ask for ----------
  const turn = useCallback((id, port, v, key) => {
    if (now.current.mapping && key !== 'midi') { aim.current = [id, port]; say('Now move a knob on your MIDI gear.'); }
    if (port === 'level' && /^input/.test(id)) { ears.current = null; setAuto(false); } // the visitor sets it by hand
    change((p) => editModule(p, id, (m) => ({ knobs: { ...m.knobs, [port]: v } })), `${id}.${port}.${key ?? 'step'}`);
  }, [change]);
  const stomp = useCallback((id) => {
    if (now.current.mapping) { aim.current = [id]; say('Now press a switch on your MIDI gear.'); return; }
    if (now.current.patch.modules.find((m) => m.id === id)?.type === 'loop') { if (now.current.state === 'on') sound.current.loop(id); else say('Press play first.'); return; }
    change((p) => editModule(p, id, (m) => ({ on: !m.on })));
  }, [change]);
  const clear = useCallback((id) => sound.current?.loop(id, true), []);
  const code = useCallback((id) => { setEditing(id); setCodeOpen(true); setTimeout(() => codeBox.current?.scrollIntoView({ block: 'start' }), 50); }, []);
  const act = useRef(null);
  act.current ??= { change, turn, stomp, clear, code, source, plugIn: () => plugIn(),
    guitarOn: () => { if (!stream.current) plugIn(); else start(); },
    guitarPitch: () => (stream.current && now.current.state === 'on' ? pitchOf(sound.current.ear(), sound.current.ctx.sampleRate) : null), analyser: (id) => (now.current.state === 'on' ? sound.current.analyser(id) : null) };

  const compiled = (text, program) => {
    setVersion((v) => v + 1);
    if (editing) return change((p) => fitCode(editModule(p, editing, () => ({ code: text })), editing));
    const p = now.current.patch, { out, ids } = chainOf(p), { id } = makeModule(p, 'faust'), code = text;
    if (p.modules.length >= LIMITS.modules) return say(`That's the limit: ${LIMITS.modules} modules.`);
    change((q) => {
      if (out && program.ins) return fitCode(addLast(q, 'faust', { code }), id); // an effect goes last, an instrument goes first
      const next = addModule(q, makeModule(q, 'faust', { code, y: Math.min(LIMITS.board, 40 + Math.max(0, ...q.modules.map((m) => m.y + 200))) }));
      return fitCode(out ? addCable(next, [id, 'out', ids[0] ?? out, 'in']) : next, id);
    });
    setEditing(id);
    say(program.ins ? 'Added as the last pedal.' : 'Added as an instrument, before the pedals.');
  };

  // ---------- recording ----------
  const record = async () => {
    if (taping) { sound.current.record(false); setTaping(0); return say('Saved.'); }
    await start();
    if (now.current.state !== 'on') return;
    tape.current = []; sound.current.record(true); setTaping(1); say('Recording.');
  };
  useEffect(() => {
    if (!taping) return;
    if (taping > TAPE) { sound.current.record(false); setTaping(0); say('Five minutes is the limit. Saved.'); return; }
    const id = setTimeout(() => setTaping((t) => t && t + 1), 1000);
    return () => clearTimeout(id);
  }, [taping]);
  const pd = () => { const { text, missing: list } = toPd(patch); const name = pdFolder(patch.name); save(`${name}.pd`, text, 'text/plain'); setMissing({ name, list }); };

  useEffect(() => () => { stream.current?.getTracks().forEach((t) => t.stop()); sound.current?.ctx.close(); sound.current = null; }, []);

  const target = editing && patch.modules.find((m) => m.id === editing), on = state === 'on';
  return (
    <div className="mu" onPointerDown={(e) => e.stopPropagation() /* a press here is not a press on the falling letters */}>
      <div className="mu-top">
        <button type="button" className="mu-play" aria-pressed={on} disabled={state === 'starting'} onClick={on ? stop : start}>{on ? '■ stop' : '▶ play'}</button>
        <label className="mu-vol"><span>volume</span><input type="range" min="0" max="1" step="0.01" value={volume} onChange={(e) => loud(+e.target.value)} /></label>
        <span className="mu-meter" ref={meter} role="img" aria-label="Level meter"><i /></span>
        <button type="button" className="mu-btn" disabled={!past} onClick={undo}>undo</button>
        {!card && <button type="button" className="mu-btn" onClick={() => { setView('pedals'); plugIn(); }}>plug in my guitar</button>}
        <p role="status">{note}</p>
      </div>

      {card && (
        <div className="mu-card">
          <label>input <select value={card.id} onChange={(e) => plugIn(e.target.value)}>{card.all.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <span className="mu-meter" ref={inMeter} role="img" aria-label="Level of your guitar"><i /></span>
          <button type="button" className="mu-btn" aria-pressed={auto} onClick={listenIn}>auto gain</button>
          <button type="button" className="mu-btn" onClick={() => unplug()}>unplug</button>
          {quiet === 'none' && <p role="status"><b>No sound coming in.</b> Is it turned on, with the volume up?</p>}
          {quiet === 'stuck' && <p role="status"><b>Your guitar input looks off or asleep.</b> Turn it on, plug it in again and reload.</p>}
          {quiet === 'low' && <p role="status"><b>Your guitar is quiet.</b> Turn it up, or press auto gain.</p>}
          {lag && <p>{lag.in === undefined ? `Delay: ${ms(lag.out)} out, input not counted.` : `Delay: ${ms(lag.in + lag.out)}.`} Wear headphones to avoid feedback.</p>}
        </div>
      )}

      <div className="mu-bar mu-starters" role="group" aria-label="Patches to start from">
        {STARTERS.map((s) => <button key={s.name} type="button" className="mu-btn" aria-pressed={starter === s.name} title={s.about} onClick={() => pick(s)}>{s.name}</button>)}
        <button type="button" className="mu-btn" onClick={() => { touched.current = false; open(EMPTY(), 'empty'); say('Empty board. Add a module.'); }}>Empty board</button>
      </div>
      <form className="mu-bar" onSubmit={keep} aria-label="Your boards">
        {saved.length > 0 && <span>yours:</span>}
        {saved.map((b) => (
          <span key={b.name} className="mu-mine">
            <button type="button" className="mu-btn" aria-pressed={starter === `my ${b.name}`} onClick={() => openSaved(b)}>{b.name}</button>
            <button type="button" className="mu-btn" aria-label={`Delete ${b.name}`} title="Delete" onClick={() => forget(b.name)}>×</button>
          </span>
        ))}
        <input ref={nameBox} className="mu-name" maxLength={60} placeholder="name this board" aria-label="A name for this board" autoComplete="off" />
        <button className="mu-btn">save board</button>
      </form>

      <div className="mu-tabs" role="group" aria-label="View">
        <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}>Patch board</button>
        <button type="button" aria-pressed={view === 'pedals'} onClick={() => setView('pedals')}>Pedals</button>
        <span className="muted">{view === 'board' ? 'Drag between jacks to run a cable. Knobs take cables too.' : 'Same board, as pedals. Stomp the big switch to turn one on or off.'}</span>
      </div>
      {view === 'board' ? <Board patch={patch} act={act.current} say={say} version={version} fresh={starter} loops={loops} /> : <Pedals patch={patch} act={act.current} say={say} plugged={Boolean(card)} version={version} loops={loops} />}

      <Keys down={down} up={up} playable={listens(patch)} />

      <details className="mu-box" ref={codeBox} open={codeOpen} onToggle={(e) => setCodeOpen(e.currentTarget.open)}>
        <summary>Write your own</summary>
        <p>
          Write a pedal or an instrument in <a href="https://faustdoc.grame.fr/">Faust</a>. Each slider in the code becomes a knob.
        </p>
        {codeOpen && <CodeBox target={target?.id} name={target && titleOf(target)} code={target?.code} onDone={compiled} onNew={() => setEditing(null)} />}
      </details>

      <details className="mu-box">
        <summary>Let your AI build it</summary>
        <p>Add this address to your AI app as a connector (MCP):</p>
        <p><code>{MCP}</code> <button type="button" className="mu-btn" onClick={() => navigator.clipboard.writeText(MCP).then(() => say('Copied the address.'), () => say('Select the address and copy it.'))}>copy</button></p>
        <p>Then ask for a sound, like &ldquo;make me a pedalboard that sounds like Jerry Garcia&rdquo;. You get a link back. Open it, play, and change what you like.</p>
      </details>

      <section className="mu-box" aria-label="Take it with you">
        <h2>Take it with you</h2>
        <div className="mu-bar">
          <button type="button" className="mu-btn" onClick={share}>copy a link to this patch</button>
          <button type="button" className="mu-btn" aria-pressed={Boolean(taping)} onClick={record}>{taping ? `stop recording ${Math.floor(taping / 60)}:${String(taping % 60).padStart(2, '0')}` : 'record a WAV file'}</button>
          <button type="button" className="mu-btn" onClick={pd}>put it on a Pisound (Pure Data)</button>
          <button type="button" className="mu-btn" onClick={async () => { location.href = `/air#p=${await packPatch(patch)}`; }}>play it on the air guitar</button>
          <button type="button" className="mu-btn" aria-pressed={Boolean(midi)} onClick={() => ('requestMIDIAccess' in navigator ? connectMidi() : say("This browser doesn't do MIDI. Chrome, Edge and Firefox do."))}>connect MIDI</button>
          {midi?.length > 0 && <button type="button" className="mu-btn" aria-pressed={mapping} onClick={() => { aim.current = null; setMapping(!mapping); say(mapping ? 'Mapping is off.' : 'Turn a knob here, then move one on your MIDI gear.'); }}>map a control</button>}
        </div>
        {midi && <p>{midi.length ? `Connected: ${midi.join(', ')}.` : 'MIDI is on. Plug something in.'}</p>}
        {missing && (
          <div className="mu-pd">
            <p>
              Saved <code>{missing.name}.pd</code>. To put it on a Pi with Patchbox OS, run these two lines in the folder with the file.
              Use your Pi&apos;s address for PI, then pick modules, Pure Data, {missing.name}.
            </p>
            <pre>{`scp ${missing.name}.pd patch@PI:
ssh -t patch@PI 'D=/usr/local/puredata-patches/${missing.name}; sudo mkdir -p $D && sudo mv ${missing.name}.pd $D/main.pd && patchbox'`}</pre>
            <p>Not tested on a real Pi yet.</p>
            {missing.list.length > 0 ? <><p>These don&apos;t carry over fully:</p><ul>{missing.list.map((m) => <li key={m}>{m}</li>)}</ul></> : null}
          </div>
        )}
      </section>
    </div>
  );
}
