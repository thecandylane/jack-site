'use client';
import { useRef, useState } from 'react';
import { MODULES } from '@/lib/music/modules';
import { LIMITS, addLast, chainOf, dropModule, setChain, setSource } from '@/lib/music/patch';
import { programOf, specOf } from '@/lib/music/faust';
import { Choice, Extra, titleOf } from './Board';
import Knob from './Knob';

/** `air` is the air guitar's page: the hands play there, so there is no guitar to plug in and no riff or tempo to pick. */
export default function Pedals({ patch, act, say, plugged, version, air }) {
  const { out, ids, heads } = chainOf(patch), by = Object.fromEntries(patch.modules.map((m) => [m.id, m]));
  const [drag, setDrag] = useState(null), row = useRef(null);
  if (!out) return <p className="mu-note">The pedals sit in front of the output, and this patch has none. Add an Output on the board first.</p>;

  const order = (list) => act.change((p) => setChain(p, list));
  const shift = (id, by) => { const list = ids.filter((x) => x !== id), at = ids.indexOf(id) + by; if (at < 0 || at > list.length) return; list.splice(at, 0, id); order(list); say(`${titleOf(patch.modules.find((m) => m.id === id))} is now number ${at + 1} of ${ids.length}.`); };
  const drop = (e, id) => {
    const cards = [...row.current.querySelectorAll('[data-pedal]')], over = cards.find((c) => { const r = c.getBoundingClientRect(); return c.dataset.pedal !== id && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; });
    setDrag(null);
    if (over) shift(id, ids.indexOf(over.dataset.pedal) - ids.indexOf(id));
  };
  const add = (type) => {
    if (patch.modules.length >= LIMITS.modules) return say(`A patch holds up to ${LIMITS.modules} modules.`);
    act.change((p) => addLast(p, type));
    say(`${MODULES[type].name} added at the end. ${MODULES[type].does}`);
  };
  const knobs = (m) => Object.entries(specOf(m).knobs).filter(([port]) => !(air && m.type === 'guitar' && port === 'bpm')).map(([port, k]) => <Knob key={port} k={k} value={m.knobs[port] ?? k.def} owner={titleOf(m)} id={m.id} port={port} onTurn={act.turn} />);
  const source = heads.length === 1 && ['guitar', 'input'].includes(by[heads[0][0]].type) ? by[heads[0][0]] : null;

  return (
    <div>
      {!air && <div className="mu-bar">
        <button type="button" className="mu-btn" aria-pressed={source?.type === 'guitar'} onClick={() => act.change((p) => setSource(p, 'guitar'))}>use the built-in guitar</button>
        {plugged ? <button type="button" className="mu-btn" aria-pressed={source?.type === 'input'} onClick={() => act.change((p) => setSource(p, 'input'))}>use my guitar</button>
          : <span className="muted">To play your own: guitar into a USB audio interface, interface into your computer, headphones on. Then press plug in my guitar.</span>}
      </div>}
      <div className="mu-row" ref={row}>
        <section className="mu-src" aria-label="What plays">
          <h3>{source ? titleOf(source) : 'The board'}</h3>
          {source ? <>{!air && specOf(source).choices && <Choice m={source} spec={specOf(source)} owner={titleOf(source)} act={act} />}<div className="knobs">{knobs(source)}</div></>
            : <p>{heads.length ? 'The sound from the patch board goes into the first pedal.' : air ? 'No cable reaches the first pedal. The patch board on the music page can plug one in.' : 'Nothing is plugged in. Pick a guitar above.'}</p>}
        </section>
        {ids.map((id, i) => {
          const m = by[id], spec = specOf(m), owner = titleOf(m), d = drag?.id === id ? drag : null;
          return (
            <section key={id} data-pedal={id} className={`mu-pedal${m.on ? '' : ' off'}${d ? ' drag' : ''}`} aria-label={owner} style={{ '--pc': spec.pedal, transform: d ? `translate(${d.dx}px, ${d.dy}px)` : undefined }}>
              <header>
                <button type="button" aria-label={`Move ${owner} earlier`} disabled={i === 0} onClick={() => shift(id, -1)}>‹</button>
                <h3 title="Drag to another place" onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag({ id, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); }}
                  onPointerMove={(e) => { if (d) setDrag({ ...d, dx: e.clientX - d.x, dy: e.clientY - d.y }); }} onPointerUp={(e) => d && drop(e, id)} onPointerCancel={() => setDrag(null)}>{owner}</h3>
                <button type="button" aria-label={`Move ${owner} later`} disabled={i === ids.length - 1} onClick={() => shift(id, 1)}>›</button>
              </header>
              <div className="knobs">{knobs(m)}</div>
              {spec.choices && <Choice m={m} spec={spec} owner={owner} act={act} />}
              {spec.code && <Extra m={m} act={act} compiled={version >= 0 && Boolean(programOf(m.code))} />}
              <i className="lamp" aria-hidden="true" />
              <button type="button" className="stomp" aria-pressed={m.on} aria-label={`${owner} is ${m.on ? 'on' : 'off'}. Press to switch it.`} onClick={() => act.stomp(id)} />
              <button type="button" className="gone" onClick={() => act.change((p) => dropModule(setChain(p, ids.filter((x) => x !== id)), id))}>take it off<span className="sr"> the floor: {owner}</span></button>
            </section>
          );
        })}
        <section className="mu-src" aria-label="What you hear"><h3>{titleOf(by[out])}</h3><div className="knobs">{knobs(by[out])}</div></section>
      </div>
      <div className="mu-bar" role="group" aria-label="Add a pedal"><span>add a pedal:</span>{Object.entries(MODULES).filter(([type, s]) => s.pedal && type !== 'faust').map(([type, s]) => <button key={type} type="button" className="mu-btn chip" style={{ '--pc': s.pedal }} onClick={() => add(type)}>{s.name}</button>)}</div>
    </div>
  );
}
