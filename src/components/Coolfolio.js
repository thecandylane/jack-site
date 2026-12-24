'use client';

import { useEffect, useRef, useState } from 'react';

// From the 2024 portfolio (github.com/thecandylane/coolfolio): the cards slide away from the pointer. They keep still
// for the keyboard, for reduced motion, and when asked.
export default function Coolfolio({ children }) {
  const box = useRef(null);
  const [still, setStill] = useState(false);
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) setStill(true); }, []);

  useEffect(() => {
    if (still) return;
    const at = new Map();
    const move = (e) => {
      for (const el of box.current.children) {
        const r = el.getBoundingClientRect();
        const dx = r.left + r.width / 2 - e.clientX, dy = r.top + r.height / 2 - e.clientY;
        const d = Math.hypot(dx, dy) || 1;
        const reach = Math.max(r.width, r.height) / 2 + 80;
        if (d > reach) continue;
        const [x, y] = at.get(el) ?? [0, 0];
        const nx = Math.max(-innerWidth / 3, Math.min(innerWidth / 3, x + (dx / d) * 24));
        const ny = Math.max(-300, Math.min(300, y + (dy / d) * 24));
        at.set(el, [nx, ny]);
        el.style.transform = `translate(${nx}px, ${ny}px) rotate(${nx / 40}deg)`;
      }
    };
    addEventListener('pointermove', move, { passive: true });
    return () => { removeEventListener('pointermove', move); for (const el of at.keys()) el.style.transform = ''; };
  }, [still]);

  return (
    <>
      <p className="pick"><button type="button" aria-pressed={still} onClick={() => setStill(!still)}>{still ? 'Let the cards go' : 'Hold the cards still'}</button></p>
      <div ref={box} className="cards">{children}</div>
    </>
  );
}
