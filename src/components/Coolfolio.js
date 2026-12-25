'use client';

import { useEffect, useRef, useState } from 'react';
import { dodge, thrown } from '@/lib/dodge';

const put = ([x, y], turns = 0, sx = 1, sy = 1) => `translate(${x}px, ${y}px) rotate(${x / 40 + turns * 360}deg) scale(${sx}, ${sy})`;

// From the 2024 portfolio (github.com/thecandylane/coolfolio): the cards slide away from the pointer. One that is about to
// leave the page for good hits the edge and is thrown back in. They keep still for the keyboard, for reduced motion, and
// when asked. The browser runs both movements by itself: a loop that moved the cards here halved the frame rate.
export default function Coolfolio({ children }) {
  const box = useRef(null);
  const [still, setStill] = useState(false);
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) setStill(true); }, []);

  useEffect(() => {
    if (still) return;
    const main = box.current.closest('main'), cards = [...box.current.children].map((el) => ({ el, at: [0, 0], turns: 0, flight: null }));
    let page;
    const measure = () => { // where the cards belong; transforms do not change these numbers
      page = { w: document.documentElement.clientWidth, h: main.offsetHeight };
      for (const c of cards) c.home = { x: c.el.offsetLeft + c.el.offsetWidth / 2, y: c.el.offsetTop - main.offsetTop + c.el.offsetHeight / 2 };
      for (const c of cards) settle(c, c.at);
    };
    const settle = (c, from) => {
      if (c.flight) return;
      const to = thrown(c.at, c.home, page);
      if (!to) { c.el.style.transform = put(c.at, c.turns); return; }
      const wall = c.at, turns = c.turns, over = to.map((v, i) => v + (v - wall[i]) * 0.12);
      c.at = to; c.turns += Math.sign(to[0] - wall[0]) || 1;
      c.el.style.transform = put(c.at, c.turns);
      c.flight = c.el.animate([
        { transform: put(from, turns) },
        { transform: put(wall, turns, 0.7, 1.2), offset: 0.12, easing: 'cubic-bezier(.1, .7, .3, 1)' },
        { transform: put(over, c.turns, 1.06, 0.96), offset: 0.65, easing: 'ease-in-out' },
        { transform: put(c.at, c.turns) },
      ], 1000);
      c.flight.onfinish = () => { c.flight = null; };
    };
    const move = (e) => {
      const drawn = cards.map((c) => c.el.getBoundingClientRect()); // read them all before moving any
      const top = main.getBoundingClientRect().top;
      cards.forEach((c, i) => {
        if (c.flight) return;
        const r = drawn[i], seen = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        const at = dodge(c.at, seen, Math.max(r.width, r.height), { x: e.clientX, y: e.clientY }, page.w);
        if (at) { c.at = at; settle(c, [seen.x - c.home.x, seen.y - top - c.home.y]); }
      });
    };
    measure();
    const sized = new ResizeObserver(measure); sized.observe(main);
    addEventListener('pointermove', move, { passive: true });
    return () => { sized.disconnect(); removeEventListener('pointermove', move); for (const c of cards) { c.flight?.cancel(); c.el.style.transform = ''; } };
  }, [still]);

  return (
    <>
      <p className="pick"><button type="button" aria-pressed={still} onClick={() => setStill(!still)}>{still ? 'Let the cards go' : 'Hold the cards still'}</button></p>
      <div ref={box} className="cards">{children}</div>
    </>
  );
}
