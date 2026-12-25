'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MODULES, fromTurn } from '@/lib/music/modules';
import { LIMITS, addCable, addLast, addModule, chainOf, editModule, fitCode, makeModule, packPatch, readPatch, setSource, sourceOf, swapGuitar, unpackPatch } from '@/lib/music/patch';
import { programOf, specOf } from '@/lib/music/faust';
import { keepBoard, keptBoard } from '@/lib/music/keep';
import { createEngine } from '@/lib/music/engine';
import { STARTERS } from '@/lib/music/starters';
import { pdFolder, toPd } from '@/lib/music/pd';
import { wav } from '@/lib/music/wav';
import Board, { titleOf } from './Board';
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

export default function Music() {
  const [patch, setPatch] = useState(STARTERS[0].make), [starter, setStarter] = useState(STARTERS[0].name), [view, setView] = useState('board');
  const [state, setState] = useState('off'), [volume, setVolume] = useState(0.8), [note, say] = useState('Press play. Nothing sounds until you do.');
  const [version, setVersion] = useState(0); // goes up when code is compiled, because that changes what a module is
  const [editing, setEditing] = useState(null), [codeOpen, setCodeOpen] = useState(false), [taping, setTaping] = useState(0), [missing, setMissing] = useState(null);
  const [card, setCard] = useState(null), [midi, setMidi] = useState(null), [mapping, setMapping] = useState(false), [past, setPast] = useState(0);
  const sound = useRef(null), stream = useRef(null), meter = useRef(null), codeBox = useRef(null);
  const held = useRef(new Set()), old = useRef([]), lastKey = useRef(null), tape = useRef([]), map = useRef({}), aim = useRef(null), touched = useRef(false);
  const own = useRef(false), guitars = useRef({}); // does the visitor's own guitar play, and how both guitars were set last
  const now = useRef({});
  now.current = { ...now.current, patch: now.current.patch ?? patch, starter, state, volume, mapping };

  // ---------- the patch ----------
  const put = useCallback((next) => { now.current.patch = next; setPatch(next); }, []);
  const remember = () => { old.current = [...old.current.slice(-59), { patch: now.current.patch, starter: now.current.starter, touched: touched.current, own: own.current }]; setPast(old.current.length); };
  /** This board with the other guitar plugged in, set the way it was last. */
  const swap = (board, type) => {
    for (const m of [sourceOf(now.current.patch), sourceOf(board)]) if (m) guitars.current[m.type] = m;
    const next = swapGuitar(board, type), set = guitars.current[type];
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
    const next = own.current ? swap(was.patch, 'input') : stream.current || sourceOf(now.current.patch)?.type === 'guitar' ? swap(was.patch, 'guitar') : was.patch;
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
        s.on.bad = () => { if (++bad > 5) { stop(); bad = 0; say('A module keeps making numbers that are not sound, so the page stopped. Undo the last change and press play.'); } else s.restart(); };
        s.on.tape = ({ tape: piece, last }) => { tape.current.push(piece); if (last) { save(`${now.current.patch.name || 'patch'}.wav`, wav(tape.current, s.ctx.sampleRate), 'audio/wav'); tape.current = []; } };
      }
      clearTimeout(s.sleep);
      await Promise.race([s.ctx.resume(), new Promise((_, no) => setTimeout(no, 6000, new Error('the sound card does not answer. Switch it on, or unplug it, and try again.')))]);
      s.volume(now.current.volume);
      s.sync(now.current.patch);
      s.restart();
      for (const n of held.current) s.noteOn(n);
      now.current.state = 'on'; setState('on');
      say(listens(now.current.patch) && !now.current.patch.modules.some((m) => m.type === 'clock') ? 'Ready. Play it with the keys below the board.' : 'Playing. Turn a knob.');
    } catch (e) {
      now.current.state = 'off'; setState('off');
      say(`This browser could not start the sound: ${e.message}`);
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
    const next = own.current ? swap(board, 'input') : board;
    if (!first) remember();
    lastKey.current = null; now.current.starter = name;
    setStarter(name); setEditing(null); setMissing(null);
    put(next);
    if (now.current.state === 'on') { sound.current.sync(next); sound.current.restart(); }
  }, [put]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (s) => { open(s.make(), s.name); touched.current = false; history.replaceState(null, '', location.pathname); say(s.about); start().then(() => say(s.about)); };

  // ---------- links ----------
  useEffect(() => {
    const read = async (first) => {
      if (!location.hash.startsWith('#p=')) {
        const kept = first === true && await keptBoard();
        if (kept && !touched.current) { open(kept, null, true); say('This is the board you changed last in this tab. Press play to hear it.'); }
        return;
      }
      try {
        const next = await unpackPatch(location.hash.slice(3)), code = next.modules.filter((m) => m.type === 'faust' && m.code && !programOf(m.code)).length;
        open(next, null, first === true);
        say(`This patch came from the link. ${code ? 'It holds code someone wrote. The code does not run until you open it and press compile.' : 'Press play to hear it.'}`);
      } catch (e) { say(`${e.message} The page opened its first patch instead.`); }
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
    if (!p || p.length > LIMITS.link) return say('This patch is too big for a link. Shorter code or fewer modules will fit.');
    const link = `${location.origin}${location.pathname}#p=${p}`;
    history.replaceState(null, '', `#p=${p}`);
    try { await navigator.clipboard.writeText(link); say(`Link copied, ${link.length.toLocaleString('en-US')} characters. The whole patch is in it.`); } catch { say('The link is in the address bar. Copy it from there.'); }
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
    change((p) => (sourceOf(p) ? swap(p, type) : setSource(p, type)));
    own.current = type === 'input';
  }, [change]); // eslint-disable-line react-hooks/exhaustive-deps
  const plugIn = useCallback(async (device) => {
    if (!navigator.mediaDevices?.getUserMedia) return say('This browser cannot open a sound card.');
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
        if (next === now.current.patch) source('input'); // it takes the place of a synth, which undo brings back
        else { put(next); keepBoard(next); }
      }
      own.current = true;
      for (const step of old.current) step.own = true;
      sound.current.sync(now.current.patch);
      sound.current.listen(next);
      const [track] = next.getAudioTracks(), all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
      track.onended = () => { if (stream.current === next) unplug('The sound card was unplugged.'); };
      setCard({ id: track.getSettings().deviceId, all: all.map((d) => [d.deviceId, d.label || 'sound card']), track });
      say(`Plugged in: ${track.label || 'sound card'}. The volume starts low. Put headphones on, then turn it up.`);
    } catch (e) { say(e.name === 'NotAllowedError' ? 'The browser did not allow the microphone. You can change that in its settings for this site.' : `The sound card could not be opened: ${e.message}`); }
  }, [open, source, start]); // eslint-disable-line react-hooks/exhaustive-deps
  const unplug = (why = 'Your guitar is unplugged, and the microphone is off.') => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null; own.current = false; sound.current?.listen(null); setCard(null); say(why);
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
      if (t - since > 3000) { // a sound card that is switched off can hold up the sound of the whole page
        const at = sound.current.ctx.currentTime;
        stuck = now.current.state === 'on' && (at - clock) * 1000 < (t - since) * 0.8;
        since = t; clock = at;
      }
      setQuiet(stuck ? 'stuck' : t - any > 6000 ? 'none' : t - string < 3000 && t - enough > 6000 ? 'low' : null);
    }, 100);
    return () => { clearInterval(id); setQuiet(null); };
  }, [card]);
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
          if (now.current.mapping && aim.current) { map.current[a] = aim.current; aim.current = null; setMapping(false); say(`Control ${a} on your MIDI device now moves it.`); }
          const [id, port] = map.current[a] ?? [], m = now.current.patch.modules.find((x) => x.id === id), k = m && specOf(m).knobs[port];
          if (k) turn(id, port, fromTurn(k, b / 127), 'midi'); else if (m && !port && b >= 64) stomp(id);
        }
      };
      const wire = () => { for (const i of access.inputs.values()) i.onmidimessage = hear; setMidi([...access.inputs.values()].filter((i) => i.state === 'connected').map((i) => i.name)); };
      access.onstatechange = wire;
      wire();
    } catch { say('The browser did not allow MIDI.'); }
  };

  // ---------- what the board and the pedals can ask for ----------
  const turn = useCallback((id, port, v, key) => {
    if (now.current.mapping && key !== 'midi') { aim.current = [id, port]; say('Now move a control on your MIDI device.'); }
    change((p) => editModule(p, id, (m) => ({ knobs: { ...m.knobs, [port]: v } })), `${id}.${port}.${key ?? 'step'}`);
  }, [change]);
  const stomp = useCallback((id) => {
    if (now.current.mapping) { aim.current = [id]; say('Now press a switch on your MIDI device.'); return; }
    change((p) => editModule(p, id, (m) => ({ on: !m.on })));
  }, [change]);
  const code = useCallback((id) => { setEditing(id); setCodeOpen(true); setTimeout(() => codeBox.current?.scrollIntoView({ block: 'start' }), 50); }, []);
  const act = useRef(null);
  act.current ??= { change, turn, stomp, code, source, plugIn: () => plugIn(), analyser: (id) => (now.current.state === 'on' ? sound.current.analyser(id) : null) };

  const compiled = (text, program) => {
    setVersion((v) => v + 1);
    if (editing) return change((p) => fitCode(editModule(p, editing, () => ({ code: text })), editing));
    const p = now.current.patch, { out, ids } = chainOf(p), { id } = makeModule(p, 'faust'), code = text;
    if (p.modules.length >= LIMITS.modules) return say(`A patch holds up to ${LIMITS.modules} modules.`);
    change((q) => {
      if (out && program.ins) return fitCode(addLast(q, 'faust', { code }), id); // an effect goes last, an instrument goes first
      const next = addModule(q, makeModule(q, 'faust', { code, y: Math.min(LIMITS.board, 40 + Math.max(0, ...q.modules.map((m) => m.y + 200))) }));
      return fitCode(out ? addCable(next, [id, 'out', ids[0] ?? out, 'in']) : next, id);
    });
    setEditing(id);
    say(program.ins ? 'Your code is the last pedal before the output.' : 'Your code is an instrument, plugged in before the pedals.');
  };

  // ---------- recording ----------
  const record = async () => {
    if (taping) { sound.current.record(false); setTaping(0); return say('Saved as a WAV file.'); }
    await start();
    if (now.current.state !== 'on') return;
    tape.current = []; sound.current.record(true); setTaping(1); say('Recording what you hear.');
  };
  useEffect(() => {
    if (!taping) return;
    if (taping > TAPE) { sound.current.record(false); setTaping(0); say('Five minutes is the longest recording. It is saved as a WAV file.'); return; }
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
          <button type="button" className="mu-btn" onClick={() => unplug()}>unplug</button>
          {quiet === 'none' && <p role="status"><b>No sound comes in.</b> Is your interface switched on? Turn up its volume, check the cable, then play a string and watch the bar.</p>}
          {quiet === 'stuck' && <p role="status"><b>The sound is stuck.</b> Switch your interface on, unplug its cable, plug it in again and reload this page.</p>}
          {quiet === 'low' && <p role="status"><b>Your guitar is very quiet.</b> Turn up the volume on your interface, or the Gain knob under Pedals.</p>}
          {lag && <p>{lag.in === undefined
            ? `The browser reports ${ms(lag.out)} of delay on the way out. It does not say how much the sound card adds on the way in.`
            : `The browser reports ${ms(lag.in + lag.out)} of delay from string to ear: ${ms(lag.in)} in and ${ms(lag.out)} out.`} A shorter delay is easier to play with. Use headphones, because speakers near a microphone howl.</p>}
        </div>
      )}

      <div className="mu-bar mu-starters" role="group" aria-label="Patches to start from">
        {STARTERS.map((s) => <button key={s.name} type="button" className="mu-btn" aria-pressed={starter === s.name} title={s.about} onClick={() => pick(s)}>{s.name}</button>)}
        <button type="button" className="mu-btn" onClick={() => { touched.current = false; open(EMPTY(), 'empty'); say('An empty board with one output. Add a module.'); }}>Empty board</button>
      </div>

      <div className="mu-tabs" role="group" aria-label="View">
        <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}>Patch board</button>
        <button type="button" aria-pressed={view === 'pedals'} onClick={() => setView('pedals')}>Pedals</button>
        <span className="muted">{view === 'board' ? 'Drag from one jack to another, or press two jacks, to make a cable. Knobs take cables too.' : 'The same patch, seen as pedals on a floor. Press the big switch to turn one on or off.'}</span>
      </div>
      {view === 'board' ? <Board patch={patch} act={act.current} say={say} version={version} fresh={starter} /> : <Pedals patch={patch} act={act.current} say={say} plugged={Boolean(card)} version={version} />}

      <Keys down={down} up={up} playable={listens(patch)} />

      <details className="mu-box" ref={codeBox} open={codeOpen} onToggle={(e) => setCodeOpen(e.currentTarget.open)}>
        <summary>Write your own</summary>
        <p>
          Write a pedal or an instrument in <a href="https://faustdoc.grame.fr/">Faust</a>, a small language for sound. It is compiled here in
          your browser, and each slider in the code becomes a knob.
        </p>
        {codeOpen && <CodeBox target={target?.id} name={target && titleOf(target)} code={target?.code} onDone={compiled} onNew={() => setEditing(null)} />}
      </details>

      <section className="mu-box" aria-label="Take it with you">
        <h2>Take it with you</h2>
        <div className="mu-bar">
          <button type="button" className="mu-btn" onClick={share}>copy a link to this patch</button>
          <button type="button" className="mu-btn" aria-pressed={Boolean(taping)} onClick={record}>{taping ? `stop recording ${Math.floor(taping / 60)}:${String(taping % 60).padStart(2, '0')}` : 'record a WAV file'}</button>
          <button type="button" className="mu-btn" onClick={pd}>put it on a Pisound (Pure Data)</button>
          <button type="button" className="mu-btn" onClick={async () => { location.href = `/air#p=${await packPatch(patch)}`; }}>play it on the air guitar</button>
          <button type="button" className="mu-btn" aria-pressed={Boolean(midi)} onClick={() => ('requestMIDIAccess' in navigator ? connectMidi() : say('This browser has no Web MIDI. Chrome, Edge and Firefox have it.'))}>connect MIDI</button>
          {midi?.length > 0 && <button type="button" className="mu-btn" aria-pressed={mapping} onClick={() => { aim.current = null; setMapping(!mapping); say(mapping ? 'Mapping is off.' : 'Turn a knob on the page or press a pedal switch, then move the control on your MIDI device.'); }}>map a control</button>}
        </div>
        {midi && <p>{midi.length ? `Listening to ${midi.join(', ')}.` : 'MIDI is on, and no device is connected yet. Plug one in and it appears here.'}</p>}
        {missing && (
          <div className="mu-pd">
            <p>
              <code>{missing.name}.pd</code> is saved. It is written for plain Pure Data. For a Raspberry Pi with Patchbox OS, go to
              the folder with the file, run these two lines with your Pi&apos;s address in place of PI, then choose modules, Pure Data and {missing.name}.
            </p>
            <pre>{`scp ${missing.name}.pd patch@PI:
ssh -t patch@PI 'D=/usr/local/puredata-patches/${missing.name}; sudo mkdir -p $D && sudo mv ${missing.name}.pd $D/main.pd && patchbox'`}</pre>
            <p>I have not tried it in Pure Data or on a Pi yet.</p>
            {missing.list.length > 0 ? <><p>These parts change or stay behind:</p><ul>{missing.list.map((m) => <li key={m}>{m}</li>)}</ul></> : <p>Every module of this patch came along.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
