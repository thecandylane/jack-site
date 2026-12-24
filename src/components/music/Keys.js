'use client';
import { useEffect, useRef, useState } from 'react';
import { noteName } from './Board';

const TYPED = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15 };
const BLACK = [1, 3, 6, 8, 10];

/** A piano for the mouse, fingers and the computer's own keys. */
export default function Keys({ down, up, playable }) {
  const [octave, setOctave] = useState(4), [held, setHeld] = useState([]), box = useRef(null), touch = useRef(new Map()), base = (octave + 1) * 12;
  const play = (n, hit) => { down(n, hit); setHeld((h) => [...h, n]); };
  const stop = (n) => { up(n); setHeld((h) => h.filter((x) => x !== n)); };
  const now = useRef(null);
  now.current = { base, play, stop };

  useEffect(() => {
    const typed = new Map();
    const press = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'x') return setOctave((o) => Math.min(6, Math.max(1, o + (key === 'x' ? 1 : -1))));
      if (TYPED[key] === undefined || typed.has(e.code)) return;
      const n = now.current.base + TYPED[key];
      typed.set(e.code, n); now.current.play(n, 0.8);
    };
    const release = (e) => { if (typed.has(e.code)) { now.current.stop(typed.get(e.code)); typed.delete(e.code); } };
    const all = () => { for (const n of [...typed.values(), ...touch.current.values()]) now.current.stop(n); typed.clear(); touch.current.clear(); };
    addEventListener('keydown', press); addEventListener('keyup', release); addEventListener('blur', all);
    return () => { all(); removeEventListener('keydown', press); removeEventListener('keyup', release); removeEventListener('blur', all); };
  }, []);

  const under = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-note]'); return el && box.current.contains(el) ? +el.dataset.note : null; };
  const slide = (e) => { // a finger or the mouse can glide over the keys
    const was = touch.current.get(e.pointerId), n = under(e);
    if (was === undefined || n === null || n === was) return;
    stop(was); play(n, 0.8); touch.current.set(e.pointerId, n);
  };
  const lift = (e) => { const n = touch.current.get(e.pointerId); if (n !== undefined) { stop(n); touch.current.delete(e.pointerId); } };
  return (
    <div className="mu-keys">
      <div className="mu-bar">
        <button type="button" className="mu-btn" aria-label="One octave lower" onClick={() => setOctave((o) => Math.max(1, o - 1))}>−</button><span>octave {octave}</span><button type="button" className="mu-btn" aria-label="One octave higher" onClick={() => setOctave((o) => Math.min(6, o + 1))}>+</button>
        <span className="muted">{playable ? 'Your computer keys play too: A to L are the white keys, Z and X change the octave.' : 'This patch has nothing that listens to these keys. Add a Keyboard, or set the riff of a Guitar to off.'}</span>
      </div>
      <div className="piano" ref={box} onPointerDown={(e) => { if (e.button) return; const n = under(e); if (n === null) return; e.preventDefault(); box.current.setPointerCapture(e.pointerId); touch.current.set(e.pointerId, n); play(n, 0.8); }}
        onPointerMove={slide} onPointerUp={lift} onPointerCancel={lift}>
        {Array.from({ length: 25 }, (_, i) => {
          const n = base + i, black = BLACK.includes(i % 12);
          return <button key={i} type="button" tabIndex={-1} data-note={n} aria-label={noteName(n)} className={`${black ? 'black' : 'white'}${held.includes(n) ? ' on' : ''}`} onClick={(e) => { if (!e.detail) { play(n, 0.8); setTimeout(() => stop(n), 300); } }}>{i % 12 === 0 && <span>{noteName(n)}</span>}</button>;
        })}
      </div>
    </div>
  );
}
