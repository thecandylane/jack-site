'use client';

import { useEffect, useRef, useState } from 'react';
import { PLACES, city } from '@/lib/places';
import { rain } from './city/sound';

// The city of refs behind the home page: what it needs in the page, and its start. The engine loads on its own, after
// the words. Without WebGL or scripts nothing of this shows, and the page reads as a plain page.
export default function City({ refs, fields }) {
  const canvas = useRef(null), signs = useRef(null), hud = useRef(null), count = useRef(null), fly = useRef(null), flying = useRef(null), land = useRef(null), tip = useRef(null);
  const [wet, setWet] = useState(false);

  useEffect(() => {
    let gone = false, engine;
    const flat = () => document.documentElement.classList.add('flat'); // no city, so no room for one between the sheets
    try { // the city rises once a visit
      if (!sessionStorage.getItem('city')) document.documentElement.classList.add('start');
      sessionStorage.setItem('city', '1');
    } catch {}
    const ui = Object.fromEntries(Object.entries({ canvas, signs, hud, count, fly, flying, land, tip }).map(([k, r]) => [k, r.current]));
    import('./city/engine').then((m) => (gone ? null : m.startCity(ui))).then((e) => {
      if (gone) e?.stop();
      else if (e) { engine = e; Object.assign(city, e); }
      else flat();
    }).catch((e) => { flat(); console.warn('The city could not start.', e); });
    return () => { gone = true; rain(false); engine?.stop(); for (const k of Object.keys(city)) delete city[k]; };
  }, []);

  const sound = <button type="button" className="sound" aria-label="Rain sound" aria-pressed={wet} onClick={() => { rain(!wet); setWet(!wet); }}>Rain</button>;
  return (
    <>
      <canvas ref={canvas} className="land" aria-hidden="true" />
      <nav ref={signs} className="signs" aria-label="Places in the city">
        {PLACES.map((p) => (p.href ? <a key={p.key} data-place={p.key} href={p.href}>{p.name}</a> : <b key={p.key} data-place={p.key}>{p.name}</b>))}
        {fields.map((f) => <b key={f.key} data-field={f.key} aria-hidden="true">{f.name}</b>)}
      </nav>
      <div ref={hud} className="hud">
        <p><b ref={count}>{refs.toLocaleString('en-US')}</b> refs in ref-radar, one building each. Taller buildings have more GitHub stars.</p>
        <details>
          <summary>How to read the city</summary>
          <ul>
            <li>A building with lit windows is a ref that still gets commits. A dark one has had none for half a year.</li>
            <li>Cars are refs that gained stars this week. Trains run between islands that share refs, and boats bring in the newest ones.</li>
            <li>Cranes stand on refs that were added in the last two weeks. Red lights mark the ones that gained the most stars this week, and flash when the radar passes them.</li>
            <li>The names falling from the clouds are the refs added last.</li>
            <li>Day and night, the sun and the moon follow your clock, and the moon has its real phase. The people and the birds are only there for company.</li>
          </ul>
        </details>
        <div className="keys-row"><button type="button" ref={fly}>Fly over it</button><a className="button" href="#terminal">Terminal</a>{sound}</div>
      </div>
      <div ref={flying} className="flying" hidden>
        <p className="keys">Drag to look. Move with W A S D or the arrows, and go up or down with E and Q. Click a car, a train or a boat to ride along.</p>
        <p className="touch">Drag to look, use two fingers to move, and tap a car, a train or a boat to ride along.</p>
        <div className="keys-row"><button type="button" ref={land}>Back to the page</button>{sound}</div>
      </div>
      <p ref={tip} className="tip" hidden />
    </>
  );
}
