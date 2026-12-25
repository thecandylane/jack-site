'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { PLACES, city } from '@/lib/places';
import { rain } from './city/sound';

// The ways to move, in the order of the number keys; the names are those of lib/city-craft.mjs.
const WAYS = {
  look: ['Look around', 'Move with W A S D or the arrows. Space goes up, Ctrl or C goes down. Click a car, a train or a boat to ride along.'],
  helicopter: ['Helicopter', 'W and S fly forward and back, A and D turn. Space goes up, Ctrl or C goes down. Shift goes faster. Hit a building and it breaks, then grows back.'],
  jet: ['Jet', 'W and S fly up and down, A and D turn. Z goes faster, X goes slower.'],
  car: ['Car', 'W and S drive, A and D steer. Hold Space in a turn to drift. Shift goes faster.'],
  foot: ['On foot', 'Walk with W A S D. Shift runs, and Space jumps. Enter opens the ref in front of you.'],
};
const PAD = { f: ['Forward', '▲'], b: ['Back', '▼'], L: ['Left', '◀'], R: ['Right', '▶'], u: ['Up', '+'], d: ['Down', '−'] }; // for fingers
const JET = { f: ['Up', 'f'], b: ['Down', 'b'], u: ['Faster', 'more'], d: ['Slower', 'less'] }; // what the same buttons do in the jet

// The city of refs behind the home page: what it needs in the page, and its start. The engine loads on its own, after
// the words. Without WebGL or scripts nothing of this shows, and the page reads as a plain page.
export default function City({ refs, fields }) {
  const canvas = useRef(null), signs = useRef(null), hud = useRef(null), count = useRef(null), fly = useRef(null), flying = useRef(null), land = useRef(null), dial = useRef(null), tip = useRef(null), says = useRef(null);
  const [wet, setWet] = useState(false), [mode, setMode] = useState('look'), [ascii, setAscii] = useState(false), [take, setTake] = useState(0);

  useEffect(() => { // a pill was taken (Pills.js)
    const taken = () => setTake((n) => n + 1);
    addEventListener('pill', taken);
    return () => removeEventListener('pill', taken);
  }, []);

  useEffect(() => {
    if (document.documentElement.classList.contains('flat')) return; // the blue pill: nothing of the city is even loaded
    let gone = false, engine;
    const cv = canvas.current;
    const flat = () => document.documentElement.classList.add('flat', 'no-city'); // no city, so no room for one between the sheets, and no pills
    try { // the city rises once a visit
      if (!sessionStorage.getItem('city')) document.documentElement.classList.add('start');
      sessionStorage.setItem('city', '1');
    } catch {}
    const ui = { mode: setMode, ascii: setAscii, ...Object.fromEntries(Object.entries({ canvas, signs, hud, count, fly, flying, land, dial, tip, says }).map(([k, r]) => [k, r.current])) };
    import('./city/engine').then((m) => (gone ? null : m.startCity(ui))).then((e) => {
      if (gone) e?.stop();
      else if (e) { engine = e; Object.assign(city, e); }
      else flat();
    }).catch((e) => { flat(); console.warn('The city could not start.', e); });
    return () => {
      gone = true; rain(false); setWet(false); setMode('look'); setAscii(false);
      if (engine) { engine.stop(); cv.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); } // gives the graphics memory back
      for (const k of Object.keys(city)) delete city[k];
    };
  }, [take]);

  const sound = <button type="button" className="sound" aria-label="Rain sound" aria-pressed={wet} onClick={() => { rain(!wet); setWet(!wet); }}>Rain</button>;
  return (
    <Fragment key={take /* a new city gets new elements */}>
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
            <li>Cars are refs that gained stars this week, and names run down the walls of their buildings. Trains run between islands that share refs, and boats bring in the newest ones.</li>
            <li>Nobody steers the cars. Each has five spiking neurons of its own: it picks a place to go, finds its way there, and learns from every street. The lights on its roof are the neurons firing. Ride along to watch them.</li>
            <li>Cranes stand on refs that were added in the last two weeks. Red lights mark the ones that gained the most stars this week, and flash when the radar passes them.</li>
            <li>The names falling from the clouds are the refs added last.</li>
            <li>Day and night, the sun and the moon follow your clock, and the moon has its real phase. The people and the birds are only there for company.</li>
          </ul>
        </details>
        <div className="keys-row"><button type="button" ref={fly}>Fly over it</button><a className="button" href="#terminal">Terminal</a>{sound}</div>
      </div>
      <div ref={flying} className="flying" data-mode={mode} role="group" aria-label="Moving through the city" tabIndex={-1} hidden>
        <p ref={dial} className="dial" aria-hidden="true" />
        <div className="ways">{Object.entries(WAYS).map(([k, [name]], i) => <button key={k} type="button" data-way={k} aria-pressed={mode === k}><kbd>{i + 1}</kbd>{name}</button>)}</div>
        <p className="keys">Drag to look. {WAYS[mode][1]}</p>
        <p className="touch">Drag to look, and hold the buttons to move. Tap a car, a train or a boat to ride along.</p>
        <div className="pad">{Object.entries(PAD).map(([k, [name, sign]]) => { const [does, hold] = (mode === 'jet' && JET[k]) || [name, k]; return <button key={k} type="button" data-hold={hold} aria-label={does}>{sign}</button>; })}</div>
        <div className="keys-row"><button type="button" ref={land}>Back to the page</button><button type="button" className="sound" aria-pressed={ascii} onClick={() => city.ascii?.()}>ASCII</button>{sound}</div>
      </div>
      <p ref={says} className="says" aria-hidden="true" hidden />
      <p ref={tip} className="tip" hidden />
    </Fragment>
  );
}
