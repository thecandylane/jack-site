'use client';

import { useEffect, useRef, useState } from 'react';
import { BALL, H, LEFT, PAD, RIGHT, W, computer, newMatch, step } from '@/lib/pong';

// The field of /pong. The rules live in src/lib/pong.js; this draws them and reads the keys, the mouse and touch.
const KEYS = { w: ['left', -1], s: ['left', 1], ArrowUp: ['right', -1], ArrowDown: ['right', 1] };
const FACE = 10; // how wide a paddle is

export default function Pong() {
  const canvas = useRef(null), match = useRef(null), held = useRef(new Set()), pointers = useRef(new Map());
  const [two, setTwo] = useState(false), [playing, setPlaying] = useState(false), [said, setSaid] = useState('');

  useEffect(() => {
    const el = canvas.current, g = el.getContext('2d');
    let frame = 0, last = 0;
    const draw = () => {
      const m = match.current ?? { ball: { x: W / 2, y: H / 2 }, left: H / 2, right: H / 2, score: [0, 0] }, css = getComputedStyle(el);
      g.fillStyle = css.backgroundColor; g.fillRect(0, 0, W, H);
      g.fillStyle = css.color;
      g.fillRect(W / 2 - 2, 0, 4, H);
      g.fillRect(LEFT - FACE, m.left - PAD / 2, FACE, PAD); g.fillRect(RIGHT, m.right - PAD / 2, FACE, PAD);
      if (m.won == null) g.fillRect(m.ball.x - BALL / 2, m.ball.y - BALL / 2, BALL, BALL);
      g.font = `64px ${css.fontFamily}`; g.textBaseline = 'top';
      g.textAlign = 'right'; g.fillText(m.score[0], W / 2 - 60, 14); g.textAlign = 'left'; g.fillText(m.score[1], W / 2 + 60, 14);
    };
    draw(); document.fonts.ready.then(draw);
    if (!playing) return undefined;

    const moves = () => { // against the computer every key and the whole field are the left player's
      const way = { left: 0, right: 0 };
      for (const k of held.current) { const [side, by] = KEYS[k]; way[two ? side : 'left'] += by; }
      for (const { x, y } of pointers.current.values()) way[two && x > W / 2 ? 'right' : 'left'] = { to: y };
      if (!two) way.right = computer(match.current);
      return way;
    };
    const tick = (now) => {
      const m = match.current, dt = Math.min(1 / 30, last ? (now - last) / 1000 : 0), before = m.score.join();
      last = now;
      step(m, dt, moves()); draw();
      if (m.score.join() !== before) setSaid(`${m.score[0]} to ${m.score[1]}`);
      if (m.won !== null) { setSaid(`${two ? (m.won ? 'Right' : 'Left') : m.won ? 'The computer' : 'You'} won, ${Math.max(...m.score)} to ${Math.min(...m.score)}.`); setPlaying(false); return; }
      frame = requestAnimationFrame(tick);
    };
    const key = (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!Object.hasOwn(KEYS, k) || /^(input|textarea|select)$/i.test(e.target.tagName)) return;
      if (e.type === 'keyup') { held.current.delete(k); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault(); held.current.add(k); // or the arrows would scroll the page
      if (!two) pointers.current.clear();
    };
    const away = () => { held.current.clear(); pointers.current.clear(); if (document.hidden) setPlaying(false); };
    frame = requestAnimationFrame(tick);
    addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('blur', away); document.addEventListener('visibilitychange', away);
    return () => { cancelAnimationFrame(frame); removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('blur', away); document.removeEventListener('visibilitychange', away); held.current.clear(); pointers.current.clear(); };
  }, [playing, two]);

  const point = (e) => { const r = canvas.current.getBoundingClientRect(); pointers.current.set(e.pointerType === 'mouse' ? 'mouse' : e.pointerId, { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }); };
  const lift = (e) => { if (e.pointerType !== 'mouse') pointers.current.delete(e.pointerId); };
  const go = () => { if (!match.current || match.current.won !== null) { match.current = newMatch(); setSaid(''); } setPlaying(!playing); };
  const swap = () => { match.current = null; setSaid(''); setPlaying(false); setTwo(!two); };
  return (
    <div className="pong" onPointerDown={(e) => e.stopPropagation() /* a press here is not a press on the falling letters */}>
      <p className="pick">
        <button type="button" onClick={go}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" aria-pressed={two} onClick={swap}>Two players</button>
      </p>
      <canvas ref={canvas} width={W} height={H} role="img" aria-label="Pong" onPointerMove={(e) => { if (playing && !(two && e.pointerType === 'mouse')) point(e); }} onPointerDown={(e) => { if (!playing) go(); else if (e.pointerType !== 'mouse') point(e); }} onPointerUp={lift} onPointerCancel={lift} />
      <p className="muted">{two ? 'Left: W and S. Right: the arrow keys. On a touchscreen, each player drags on their own side.' : 'Move with the mouse, your finger, W and S, or the arrow keys. First to 7 wins.'}</p>
      <p role="status">{said}</p>
    </div>
  );
}
