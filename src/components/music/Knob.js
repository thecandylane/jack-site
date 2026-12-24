'use client';
import { memo, useRef } from 'react';
import { clamp, fromTurn, show, toTurn } from '@/lib/music/modules';

const point = (turn, r) => { const a = (turn * 270 - 225) * Math.PI / 180; return `${(20 + r * Math.cos(a)).toFixed(2)} ${(20 + r * Math.sin(a)).toFixed(2)}`; };
const arc = (from, to) => `M${point(from, 16)}A16 16 0 ${(to - from) * 270 > 180 ? 1 : 0} 1 ${point(to, 16)}`;

/** A round knob: drag up or right, use the arrow keys, or double-click for the first value. `aim` means a loose cable can land on it. */
export default memo(function Knob({ k, value, owner, id, port, aim, onTurn, onAim }) {
  const drag = useRef(null), turn = clamp(toTurn(k, value), 0, 1), label = `${owner}: ${k.label}`;
  const set = (t, key) => onTurn(id, port, fromTurn(k, t), key);
  const nudge = (steps) => set(toTurn(k, k.step ? clamp(value + steps * k.step, k.min, k.max) : fromTurn(k, turn + steps / 50)));
  const down = (e) => {
    if (aim || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, turn, key: e.timeStamp };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    d.turn = clamp(d.turn + (d.y - e.clientY + e.clientX - d.x) / (e.shiftKey ? 1200 : 200), 0, 1); // the shift key makes it finer
    d.x = e.clientX; d.y = e.clientY;
    set(d.turn, d.key);
  };
  const keys = (e) => {
    if (aim && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onAim(id, port, 'in'); return; }
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (by) nudge(by); else if (e.key === 'Home') set(0); else if (e.key === 'End') set(1); else return;
    e.preventDefault();
  };
  return (
    <div className="mu-knob">
      <div role="slider" tabIndex={0} aria-label={label} aria-valuemin={k.min} aria-valuemax={k.max} aria-valuenow={+value.toFixed(4)} aria-valuetext={show(k, value)}
        className={aim ? 'dial aim' : 'dial'} data-jack={`${id} ${port} in`} title={aim ? `Plug the cable into ${k.label}` : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onDoubleClick={() => !aim && onTurn(id, port, k.def)} onClick={() => aim && onAim(id, port, 'in')} onKeyDown={keys}>
        <svg viewBox="0 0 40 40" aria-hidden="true"><path className="track" d={arc(0, 1)} /><path className="fill" d={arc(0, Math.max(turn, 0.002))} /><circle cx="20" cy="20" r="11" /><path className="hand" d={`M${point(turn, 4)}L${point(turn, 11)}`} /></svg>
      </div>
      <span aria-hidden="true">{k.label}</span>
      <output aria-hidden="true">{show(k, value)}</output>
    </div>
  );
});
