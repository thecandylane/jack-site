'use client';

import { useEffect, useRef, useState } from 'react';

const TOP = 2400, LOSS = 0.92; // pixels a second at most, and the share of speed that a bounce keeps

// From the 2024 portfolio (github.com/thecandylane/coolfolio): the cards flee from the pointer. They bounce off the edges
// of the page and off each other, so none is ever lost, and a click on empty space blows them all away. They keep still
// for the keyboard and for reduced motion, and go home when asked.
export default function Coolfolio({ children }) {
  const box = useRef(null);
  const [still, setStill] = useState(false);
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) setStill(true); }, []);

  useEffect(() => {
    if (still) return;
    const cards = [...box.current.children].map((el) => ({ el, x: 0, y: 0, vx: 0, vy: 0, turn: 0, spin: 0, squash: 0 }));
    let walls, raf = 0, last = 0;
    const measure = () => { // transforms do not change these numbers
      const r = box.current.getBoundingClientRect(), page = box.current.closest('main').getBoundingClientRect();
      walls = { left: -r.left, right: document.documentElement.clientWidth - r.left, top: 0, bottom: page.bottom - r.top };
      for (const c of cards) Object.assign(c, { left: c.el.offsetLeft - box.current.offsetLeft, top: c.el.offsetTop - box.current.offsetTop, w: c.el.offsetWidth, h: c.el.offsetHeight });
      wake();
    };
    const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const push = (c, vx, vy) => { c.vx += vx; c.vy += vy; const v = Math.hypot(c.vx, c.vy); if (v > TOP) { c.vx *= TOP / v; c.vy *= TOP / v; } };
    const hit = (c, axis, v) => { c.squash = Math.max(-0.3, Math.min(0.3, (axis === 'x' ? 1 : -1) * Math.abs(v) / 3500)); c.spin += (Math.random() - 0.5) * Math.abs(v) * 0.5; };

    const frame = (now) => {
      const dt = Math.min(0.033, (now - last) / 1000); last = now; raf = 0;
      let busy = false;
      for (const c of cards) {
        c.x += c.vx * dt; c.y += c.vy * dt;
        for (const [at, v, from, size, low, high] of [['x', 'vx', 'left', 'w', 'left', 'right'], ['y', 'vy', 'top', 'h', 'top', 'bottom']]) {
          const a = c[from] + c[at], min = walls[low], max = Math.max(min, walls[high] - c[size]);
          if (a >= min && a <= max) continue;
          c[at] = (a < min ? min : max) - c[from];
          if (a < min === c[v] < 0) { hit(c, at, c[v]); c[v] *= -LOSS; }
        }
      }
      for (const [i, a] of cards.entries()) for (const b of cards.slice(i + 1)) { // two cards that touch swap their speeds
        const dx = b.left + b.x + b.w / 2 - a.left - a.x - a.w / 2, dy = b.top + b.y + b.h / 2 - a.top - a.y - a.h / 2;
        const ox = (a.w + b.w) / 2 - Math.abs(dx), oy = (a.h + b.h) / 2 - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        const [at, v, way, over] = ox < oy ? ['x', 'vx', Math.sign(dx) || 1, ox] : ['y', 'vy', Math.sign(dy) || 1, oy], part = Math.min(over, 6) / 2;
        a[at] -= way * part; b[at] += way * part;
        if ((a[v] - b[v]) * way <= 0) continue;
        hit(a, at, a[v]); hit(b, at, b[v]);
        [a[v], b[v]] = [b[v] * LOSS, a[v] * LOSS];
        busy = true;
      }
      const drag = Math.exp(-0.7 * dt);
      for (const c of cards) {
        c.vx *= drag; c.vy *= drag;
        c.spin += (-60 * c.turn - 3 * c.spin) * dt; c.turn += c.spin * dt; c.squash *= Math.exp(-9 * dt);
        if (Math.hypot(c.vx, c.vy) > 6 || Math.abs(c.turn) + Math.abs(c.spin) > 0.3) busy = true;
        c.el.style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px) rotate(${c.turn.toFixed(2)}deg) scale(${(1 - c.squash).toFixed(3)}, ${(1 + c.squash).toFixed(3)})`;
      }
      if (busy) raf = requestAnimationFrame(frame);
    };

    const away = (e, reach, force) => {
      const r = box.current.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      for (const c of cards) {
        const dx = c.left + c.x + c.w / 2 - px, dy = c.top + c.y + c.h / 2 - py, d = Math.hypot(dx, dy) || 1, near = 1 - d / (Math.max(c.w, c.h) / 2 + reach);
        if (near > 0) { push(c, (dx / d) * near * force, (dy / d) * near * force); wake(); }
      }
    };
    const move = (e) => away(e, 80, 260 + 12 * Math.hypot(e.movementX, e.movementY));
    const blast = (e) => { if (!e.target.closest('a, button, input, #bar, .term-win')) away(e, 1200, TOP); };
    measure();
    const seen = new ResizeObserver(measure); seen.observe(box.current);
    addEventListener('pointermove', move, { passive: true }); addEventListener('click', blast);
    return () => { cancelAnimationFrame(raf); seen.disconnect(); removeEventListener('pointermove', move); removeEventListener('click', blast); for (const c of cards) c.el.style.transform = ''; };
  }, [still]);

  return (
    <>
      <p className='pick'><button type='button' aria-pressed={still} onClick={() => setStill(!still)}>{still ? 'Let the cards go' : 'Hold the cards still'}</button></p>
      <div ref={box} className={still ? 'cards still' : 'cards'}>{children}</div>
    </>
  );
}
