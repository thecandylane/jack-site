'use client';
import { useEffect, useRef, useState } from 'react';
import { noteAt } from '@/lib/air/hands';
import { nameOf } from '@/lib/air/guitar';

const TYPED = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'];
/** The hand reaches two octaves, and three more notes with stretched fingers. */
export const stepsOf = (scale) => 2 * scale.length + 3;

/** The neck: every note of the scale in a row, low to high, for the hand, the mouse and the keys. */
export default function Neck({ steps, scale, root, now, lefty, act }) {
  const [octave, setOctave] = useState(0), box = useRef(null), touch = useRef(null), base = octave * scale.length;
  const live = useRef(null);
  live.current = { base, steps };

  useEffect(() => {
    const press = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      const i = TYPED.indexOf(e.code), chord = /^Digit[0-4]$/.test(e.code) ? +e.code.at(-1) : -1;
      if (e.key === 'Shift') { if (!e.target.closest?.('[role="slider"]')) act.bend(2, 200); } // on a knob, Shift turns it finer
      else if (e.code === 'KeyZ' || e.code === 'KeyX') setOctave(e.code === 'KeyX' ? 1 : 0);
      else if (chord >= 0) act.chord(chord ? chord - 1 : null);
      else if (i >= 0 && live.current.base + i < live.current.steps) act.pick(live.current.base + i);
    };
    const lift = (e) => { if (e.key === 'Shift') act.bend(0, 120); };
    addEventListener('keydown', press); addEventListener('keyup', lift);
    return () => { removeEventListener('keydown', press); removeEventListener('keyup', lift); };
  }, [act]);

  const under = (e) => { const el = document.elementFromPoint(e.clientX, box.current.getBoundingClientRect().top + 30)?.closest('[data-step]'); return el && box.current.contains(el) ? +el.dataset.step : null; };
  const move = (e) => {
    const t = touch.current;
    if (t?.id !== e.pointerId) return;
    const step = under(e), push = Math.max(0, Math.abs(e.clientY - t.y) - 12) / 40;
    if (step !== null && step !== t.step) { t.step = step; act.slur(step); }
    const bend = Math.min(2, push);
    if (bend !== t.bend) act.bend(t.bend = bend);
  };
  const lift = (e) => { if (touch.current?.id === e.pointerId) { if (touch.current.bend) act.bend(0, 120); touch.current = null; } };

  return (
    <div className="air-neck" ref={box} role="group" aria-label="The neck" data-many={steps > 20 || undefined} style={{ flexDirection: lefty ? 'row-reverse' : undefined }}
      onPointerDown={(e) => { const step = under(e); if (e.button || step === null) return; e.preventDefault(); box.current.setPointerCapture(e.pointerId); touch.current = { id: e.pointerId, y: e.clientY, step, bend: 0 }; act.pick(step); }}
      onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      {Array.from({ length: steps }, (_, i) => {
        const midi = noteAt(i, scale, root), held = now.step === i;
        return (
          <button key={i} type="button" tabIndex={-1} data-step={i} data-root={i % scale.length === 0 || undefined} data-held={held || undefined} aria-label={`${nameOf(midi)}${Math.floor(midi / 12) - 1}`}
            style={held && now.bend ? { '--push': `${now.bend * -9}px` } : undefined} onClick={(e) => { if (!e.detail) act.pick(i); }}>
            <span>{nameOf(midi)}</span>
          </button>
        );
      })}
    </div>
  );
}
