'use client';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BOX, GROUPS, MODULES, NOTES, clamp, layout, nearC } from '@/lib/music/modules';
import { LIMITS, addCable, addModule, cableError, cutCable, dropModule, editModule, makeModule, tidy } from '@/lib/music/patch';
import { programOf, specOf } from '@/lib/music/faust';
import { noteOf, pitchOf } from '@/lib/music/play';
import Knob from './Knob';

const PORT = { pitch: 'pitch', gate: 'gate', in: 'in', in1: 'one', in2: 'two', in3: 'three', in4: 'four', clock: 'clock', s16: '1/16', s8: '1/8', s4: '1/4', bar: 'bar', out: 'out' };
const TAKES = { pitch: 'pitch', gate: 'gate', clock: 'gate' }; // the kind of cable an input is meant for; any kind fits
export const noteName = (midi) => `${NOTES[midi % 12]}${Math.floor(midi / 12) - 1}`;
export const titleOf = (m) => `${MODULES[m.type].name}${/\D1$/.test(m.id) ? '' : ` ${m.id.match(/\d+$/)[0]}`}`;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Sixteen steps: tap one to switch it, drag it up or down for its note. */
const Steps = memo(function Steps({ id, steps, length, act }) {
  const drag = useRef(null);
  const set = (i, v, key) => act.change((p) => editModule(p, id, (m) => ({ steps: m.steps.map((s, j) => (j === i ? v : s)) })), key && `${id}.${i}.${key}`);
  return (
    <div className="mu-steps" id={`steps-${id}`}>
      {steps.map((s, i) => (
        <div key={i} role="slider" tabIndex={0} aria-label={`Step ${i + 1}`} aria-valuemin={-24} aria-valuemax={24} aria-valuenow={s ?? 0} aria-valuetext={s === null ? 'rest' : noteName(60 + s)}
          className={`${s === null ? 'rest' : ''}${i >= length ? ' past' : ''}`} style={{ '--at': `${((s ?? 0) + 24) / 48 * 100}%` }}
          onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, from: s ?? 0, moved: false, key: e.timeStamp }; }}
          onPointerMove={(e) => { const d = drag.current; if (!d) return; const by = Math.round((d.y - e.clientY) / 5); if (by) d.moved = true; if (d.moved) set(i, clamp(d.from + by, -24, 24), d.key); }}
          onPointerUp={() => { if (drag.current && !drag.current.moved) set(i, s === null ? 0 : null); drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
          onKeyDown={(e) => {
            const by = { ArrowUp: 1, ArrowDown: -1, PageUp: 12, PageDown: -12 }[e.key];
            if (by) set(i, clamp((s ?? 0) + (s === null ? 0 : by), -24, 24), 'keys'); else if (e.key === 'Enter' || e.key === ' ') set(i, s === null ? 0 : null); else return;
            e.preventDefault();
          }}><i /></div>
      ))}
    </div>
  );
});

function Scope({ id, act }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d'), data = new Float32Array(2048);
    let timer;
    const draw = () => {
      const a = act.analyser(id), color = getComputedStyle(c).color;
      g.clearRect(0, 0, c.width, c.height);
      g.strokeStyle = color; g.lineWidth = 2; g.beginPath();
      if (a) a.getFloatTimeDomainData(data);
      let from = 0;
      while (a && from < 1000 && !(data[from] <= 0 && data[from + 1] > 0)) from++; // starts where the wave crosses zero, so it stands still
      for (let x = 0; x < c.width; x++) g.lineTo(x, c.height / 2 * (1 - clamp(a ? data[(from % 1000) + Math.floor(x / c.width * 1000)] : 0, -1, 1) * 0.92));
      g.stroke();
      timer = still() ? setTimeout(draw, 1000) : requestAnimationFrame(draw);
    };
    draw();
    return () => { clearTimeout(timer); cancelAnimationFrame(timer); };
  }, [id, act]);
  return <canvas ref={ref} className="mu-scope" width="384" height="176" role="img" aria-label="The wave of the sound that passes through" />;
}

/** The note that sounds, and a needle that stands in the middle when it is in tune. */
function Tuner({ id, act }) {
  const [note, setNote] = useState(null);
  useEffect(() => {
    const data = new Float32Array(4096);
    let last = [], none = 0;
    const timer = setInterval(() => {
      const a = act.analyser(id);
      a?.getFloatTimeDomainData(data);
      const hz = a && pitchOf(data, a.context.sampleRate);
      if (hz) { none = 0; last = [...last, hz].slice(-3); setNote(noteOf(last.toSorted((x, y) => x - y)[last.length >> 1])); } // the middle of three: one wrong look does not show
      else if (++none > 15) { last = []; setNote(null); }
    }, 100);
    return () => clearInterval(timer);
  }, [id, act]);
  const off = note?.cents ?? 0, good = note && Math.abs(off) <= 3;
  return (
    <div className={`mu-tuner${good ? ' good' : ''}`}>
      <b>{note ? `${note.name}${note.octave}` : '–'}</b>
      <span aria-hidden="true">{note && <i style={{ left: `${off + 50}%` }} />}</span>
      <small>{!note ? 'play one string' : good ? 'in tune' : `${Math.abs(off)} cents ${off < 0 ? 'flat' : 'sharp'}`}</small>
    </div>
  );
}

/** Twelve keys to press, or one note on the visitor's own guitar. */
function KeyPicker({ m, act }) {
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!listening) return;
    let last = [];
    const timer = setInterval(() => {
      const hz = act.guitarPitch();
      last = hz ? [...last, noteOf(hz).name].slice(-3) : [];
      if (last.length < 3 || last.some((n) => n !== last[0])) return; // three looks in a row, so a slide or a wrong look is no key
      act.turn(m.id, 'note', nearC(NOTES.indexOf(last[0])));
      setListening(false);
    }, 100);
    return () => clearInterval(timer);
  }, [listening, m.id, act]);
  return (
    <div className="mu-pick">
      {NOTES.map((n, i) => <button key={n} type="button" className="mu-btn" aria-pressed={m.knobs.note === nearC(i)} aria-label={`Key of ${n}`} onClick={() => act.turn(m.id, 'note', nearC(i))}>{n}</button>)}
      <button type="button" className="mu-btn ear" aria-pressed={listening} onClick={() => { if (!listening) act.guitarOn(); setListening(!listening); }}>{listening ? 'play one note' : 'key from guitar'}</button>
    </div>
  );
}

/** The parts of a module that the board and the pedals share: its choice, its own button, its knobs. */
export const Module = memo(function Module({ m, compiled, loop, armed, act, lit }) {
  const spec = specOf(m), box = layout(spec), owner = titleOf(m), start = useRef(null);
  const jack = (port, dir, kind, i) => {
    const on = armed?.id === m.id && armed.port === port && armed.dir === dir, aim = armed && armed.dir !== dir;
    return (
      <button key={`${dir}${port}`} type="button" className={`mu-jack ${dir} ${kind}${on ? ' on' : ''}${aim ? ' aim' : ''}`} style={{ top: BOX.head + BOX.jack * i }} data-jack={`${m.id} ${port} ${dir}`}
        aria-pressed={on} aria-label={`${owner}, ${dir === 'out' ? 'output' : 'input'} ${PORT[port]}`} onPointerDown={(e) => act.pull(e, m.id, port, dir)} onClick={() => act.tap(m.id, port, dir)}>
        <i /><span>{PORT[port]}</span>
      </button>
    );
  };
  const move = (dx, dy, key) => act.change((p) => editModule(p, m.id, (n) => ({ x: clamp(n.x + dx, 0, LIMITS.board), y: clamp(n.y + dy, 0, LIMITS.board) })), `${m.id}.move.${key}`);
  return (
    <section className={`mu-mod${lit === false ? ' dim' : ''}${m.on ? '' : ' off'}`} style={{ left: m.x, top: m.y, width: box.w, height: box.h, '--pc': spec.pedal }} aria-label={owner}
      onPointerEnter={() => act.light(m.id)} onPointerLeave={() => act.light(null)} onFocus={() => act.light(m.id)} onBlur={() => act.light(null)}>
      <header>
        <button type="button" className="name" title={`${spec.does ?? ''} Drag to move it.`.trim()} aria-label={`${owner}. ${spec.does ?? ''} The arrow keys move it.`}
          onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, y: e.clientY, key: e.timeStamp }; }}
          onPointerMove={(e) => { const s = start.current; if (!s) return; const z = act.zoom(); move((e.clientX - s.x) / z, (e.clientY - s.y) / z, s.key); s.x = e.clientX; s.y = e.clientY; }}
          onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }}
          onKeyDown={(e) => { const by = { ArrowUp: [0, -16], ArrowDown: [0, 16], ArrowLeft: [-16, 0], ArrowRight: [16, 0] }[e.key]; if (by) { e.preventDefault(); move(...by, 'keys'); } }}>{owner}</button>
        {spec.pedal && m.type !== 'loop' && <button type="button" className="led" aria-pressed={m.on} aria-label={`${owner} is ${m.on ? 'on' : 'off'}`} title={m.on ? 'Switch it off' : 'Switch it on'} onClick={() => act.stomp(m.id)} />}
        <button type="button" className="x" aria-label={`Remove ${owner}`} title="Remove" onClick={() => act.change((p) => dropModule(p, m.id))}>×</button>
      </header>
      {spec.ins.map((p, i) => jack(p, 'in', TAKES[p] ?? 'audio', i))}
      {Object.entries(spec.outs).map(([p, kind], i) => jack(p, 'out', kind, i))}
      {spec.choices && <Choice m={m} spec={spec} owner={owner} act={act} style={{ top: box.choiceY }} />}
      {spec.extra && <div className="extra" style={{ top: box.extraY, height: spec.extra }}><Extra m={m} act={act} compiled={compiled} loop={loop} /></div>}
      {Object.entries(spec.knobs).map(([port, k]) => (
        <div key={port} className="spot" style={{ left: box.at[port][0], top: box.at[port][1] - 26, width: box.col }}>
          <Knob k={k} value={m.knobs[port] ?? k.def} owner={owner} id={m.id} port={port} aim={armed?.dir === 'out'} onTurn={act.turn} onAim={act.tap} />
        </div>
      ))}
    </section>
  );
});

export function Choice({ m, spec, owner, act, style }) {
  return Object.entries(spec.choices).map(([name, all]) => (
    <select key={name} className="mu-choice" style={style} aria-label={`${owner}: ${name}`} value={m.choices[name]} onChange={(e) => act.change((p) => editModule(p, m.id, (n) => ({ choices: { ...n.choices, [name]: e.target.value } })))}>
      {all.map((c) => <option key={c}>{c}</option>)}
    </select>
  ));
}
const NEXT = { empty: 'record', record: 'loop it', play: 'add to it', over: 'stop adding' }; // what the looper's switch does next
export const LOOP = { empty: 'Loop cleared.', record: 'Recording. Press again to loop it.', play: 'Looping.', over: 'Adding to the loop.' };
export function Extra({ m, act, compiled, loop = 'empty' }) {
  if (m.type === 'loop') return <div className="mu-loop"><button type="button" className="mu-btn" onClick={() => act.stomp(m.id)}>{NEXT[loop]}</button>{loop !== 'empty' && <button type="button" className="mu-btn" onClick={() => act.clear(m.id)}>clear</button>}</div>;
  if (m.type === 'seq') return <Steps id={m.id} steps={m.steps} length={m.knobs.length} act={act} />;
  if (m.type === 'scope') return <Scope id={m.id} act={act} />;
  if (m.type === 'key') return <KeyPicker m={m} act={act} />;
  if (m.type === 'tuner') return <Tuner id={m.id} act={act} />;
  if (m.type === 'input') return <button type="button" className="mu-btn" onClick={act.plugIn}>plug in my guitar</button>;
  return <button type="button" className="mu-btn" onClick={() => act.code(m.id)}>{compiled ? 'open its code' : 'read and compile'}</button>;
}

/** The middle of a jack or knob on the board, from the same numbers that place it. */
function spotOf(m, port) {
  const at = m && layout(specOf(m)).at[port];
  return at && [m.x + at[0] - (Object.hasOwn(specOf(m).knobs, port) ? 17 : 0), m.y + at[1]];
}
const path = ([x1, y1], [x2, y2]) => {
  const d = clamp(Math.abs(x2 - x1) * 0.45, 36, 180), sag = x2 < x1 + 20 ? 70 : 0; // a cable that runs back hangs lower
  return `M${x1} ${y1}C${x1 + d} ${y1 + sag} ${x2 - d} ${y2 + sag} ${x2} ${y2}`;
};

export default function Board({ patch, act, say, version, fresh, loops }) {
  const [armed, setArmed] = useState(null), [loose, setLoose] = useState(null), [lit, setLit] = useState(null), [zoom, setZoom] = useState(0.8);
  const [picked, setPicked] = useState(null); // the cable that was clicked
  const frame = useRef(null), floor = useRef(null), now = useRef({}), dragged = useRef(false), pan = useRef(null);
  now.current = { patch, armed, zoom };
  const sizes = patch.modules.map((m) => { const b = layout(specOf(m)); return [m.x + b.w, m.y + b.h]; });
  const w = Math.max(600, ...sizes.map((s) => s[0])) + 60, h = Math.max(420, ...sizes.map((s) => s[1])) + 60;

  const fit = useCallback(() => { const f = frame.current; setZoom(clamp((f.clientWidth - 4) / w, f.clientWidth < 700 ? 0.85 : 0.6, 1)); f.scrollTo(0, 0); }, [w]);
  useLayoutEffect(() => { fit(); /* only when another patch is opened */ }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback((a, b) => { // a and b: { id, port, dir }
    const [from, to] = a.dir === 'out' ? [a, b] : [b, a], cable = [from.id, from.port, to.id, to.port], { patch: p } = now.current;
    const had = p.cables.find((c) => c.join() === cable.join()), why = had ? null : cableError(p, cable);
    setArmed(null);
    if (why) return say(why);
    act.change((q) => (had ? cutCable(q, cable) : addCable(q, cable)));
    say(had ? 'Cable removed.' : 'Cable plugged in.');
  }, [act, say]);
  const tap = useCallback((id, port, dir) => {
    if (dragged.current) { dragged.current = false; return; }
    const { armed: a } = now.current;
    if (a && a.dir !== dir) return connect(a, { id, port, dir });
    if (a && a.id === id && a.port === port) return setArmed(null);
    setArmed({ id, port, dir });
    say(dir === 'out' ? 'Now press an input or a knob. Escape lets go.' : 'Now press an output. Escape lets go.');
  }, [connect, say]);
  const pull = useCallback((e, id, port, dir) => {
    if (e.button) return;
    const x0 = e.clientX, y0 = e.clientY, me = { id, port, dir };
    dragged.current = false;
    const at = (ev) => { const r = floor.current.getBoundingClientRect(); return [(ev.clientX - r.left) / now.current.zoom, (ev.clientY - r.top) / now.current.zoom]; };
    const move = (ev) => {
      if (!dragged.current && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 7) return;
      if (!dragged.current) { dragged.current = true; setArmed(me); }
      setLoose(at(ev));
    };
    const up = (ev) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (!dragged.current) return;
      setTimeout(() => { dragged.current = false; }); // after the click this drag may still cause
      setLoose(null);
      const hit = ev.type === 'pointerup' && document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-jack]')?.dataset.jack.split(' ');
      if (hit && hit[2] !== dir) connect(me, { id: hit[0], port: hit[1], dir: hit[2] }); else setArmed(null);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }, [connect]);
  const own = useRef(null);
  own.current ??= { ...act, tap, pull, light: setLit, zoom: () => now.current.zoom };

  const add = (type) => {
    const f = frame.current, x = Math.round(f.scrollLeft / zoom + 30 + (patch.modules.length % 5) * 22), y = Math.round(f.scrollTop / zoom + 30 + (patch.modules.length % 5) * 22);
    if (patch.modules.length >= LIMITS.modules) return say(`That's the limit: ${LIMITS.modules} modules.`);
    act.change((p) => addModule(p, makeModule(p, type, { x, y })));
    say(`${MODULES[type].name} added. ${MODULES[type].does ?? ''}`);
  };
  const by = Object.fromEntries(patch.modules.map((m) => [m.id, m]));
  const cables = patch.cables.map((c) => ({ c, key: c.join(' '), a: spotOf(by[c[0]], c[1]), b: spotOf(by[c[2]], c[3]), kind: MODULES[by[c[0]].type].outs[c[1]] })).filter((x) => x.a && x.b);
  const label = (c) => `${titleOf(by[c[0]])} ${PORT[c[1]]} to ${titleOf(by[c[2]])} ${PORT[c[3]] ?? specOf(by[c[2]]).knobs[c[3]]?.label ?? 'knob'}`;
  const cut = cables.find((x) => x.key === picked), mid = cut && [(cut.a[0] + cut.b[0]) / 2, (cut.a[1] + cut.b[1]) / 2 + (cut.b[0] < cut.a[0] + 20 ? 52 : 0)];
  const armedAt = armed && spotOf(by[armed.id], armed.port);

  return (
    <div onKeyDown={(e) => { if (e.key === 'Escape') { setArmed(null); setPicked(null); } }}>
      <div className="mu-bar">
        <details className="mu-add">
          <summary className="mu-btn">+ add a module</summary>
          <div>{GROUPS.map((g) => (
            <fieldset key={g}><legend>{g}</legend>{Object.entries(MODULES).filter(([, s]) => s.group === g).map(([type, s]) => <button key={type} type="button" className="mu-btn" title={s.does} onClick={() => add(type)}>{s.name}</button>)}</fieldset>
          ))}</div>
        </details>
        <button type="button" className="mu-btn" onClick={() => { act.change(tidy); frame.current.scrollTo(0, 0); }}>tidy up</button>
        <span className="mu-zoom"><button type="button" className="mu-btn" aria-label="Smaller" onClick={() => setZoom((z) => clamp(z - 0.1, 0.4, 1.2))}>−</button><button type="button" className="mu-btn" onClick={fit}>fit</button><button type="button" className="mu-btn" aria-label="Larger" onClick={() => setZoom((z) => clamp(z + 0.1, 0.4, 1.2))}>+</button></span>
        <span className="mu-key"><i className="audio" />sound <i className="pitch" />pitch <i className="gate" />gate <i className="cv" />movement</span>
      </div>
      <div className="mu-frame" ref={frame}
        onPointerDown={(e) => { if (e.pointerType === 'mouse' && !e.button && (e.target === floor.current || e.target === frame.current)) { pan.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); } setPicked(null); if (e.target === floor.current) setArmed(null); }}
        onPointerMove={(e) => { if (!pan.current) return; frame.current.scrollBy(pan.current[0] - e.clientX, pan.current[1] - e.clientY); pan.current = [e.clientX, e.clientY]; }} onPointerUp={() => { pan.current = null; }} onPointerCancel={() => { pan.current = null; }}>
        <div style={{ width: w * zoom, height: h * zoom }}>
          <div className="mu-floor" ref={floor} style={{ width: w, height: h, transform: `scale(${zoom})` }}>
            <svg className="hits" width={w} height={h} aria-hidden="true">{cables.map((x) => <path key={x.key} d={path(x.a, x.b)} onPointerDown={(e) => { e.stopPropagation(); setPicked(x.key); }}><title>{label(x.c)}</title></path>)}</svg>
            {patch.modules.map((m) => <Module key={m.id} m={m} act={own.current} armed={armed} loop={loops[m.id]} compiled={m.type === 'faust' && version >= 0 && Boolean(programOf(m.code))} />)}
            <svg className="wires" width={w} height={h} aria-hidden="true">
              {cables.map((x) => <path key={x.key} d={path(x.a, x.b)} className={`${x.kind}${picked === x.key ? ' picked' : lit ? (x.c[0] === lit || x.c[2] === lit ? ' lit' : ' dim') : ''}`} />)}
              {armedAt && loose && <path className="loose" d={armed.dir === 'out' ? path(armedAt, loose) : path(loose, armedAt)} />}
            </svg>
            {mid && <button type="button" className="mu-cut" style={{ left: mid[0], top: mid[1] }} onPointerDown={(e) => e.stopPropagation()} onClick={() => { act.change((p) => cutCable(p, cut.c)); setPicked(null); }}>remove</button>}
          </div>
        </div>
      </div>
      <details className="mu-list">
        <summary>All cables ({patch.cables.length})</summary>
        <ul>{patch.cables.map((c) => <li key={c.join(' ')}>{label(c)} <button type="button" className="mu-btn" aria-label={`Remove the cable ${label(c)}`} onClick={() => act.change((p) => cutCable(p, c))}>remove</button></li>)}</ul>
      </details>
    </div>
  );
}
