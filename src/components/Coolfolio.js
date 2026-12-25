'use client';

import { Children, useEffect, useRef, useState } from 'react';
import { dodge, thrown } from '@/lib/dodge';

const put = ([x, y], turns = 0, sx = 1, sy = 1) => `translate(${x}px, ${y}px) rotate(${x / 40 + turns * 360}deg) scale(${sx}, ${sy})`;

const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

// From the 2024 portfolio (github.com/thecandylane/coolfolio): the cards slide away from the pointer. One that is about to
// leave the page for good hits the edge and is thrown back in. They keep still for the keyboard, for reduced motion, and
// when asked. The browser runs both movements by itself: a loop that moved the cards here halved the frame rate.
// The first `fresh` cards are the new projects. They stay ahead of the old ones, and each visit shuffles both groups.
export default function Coolfolio({ children, fresh }) {
  const box = useRef(null), [cards, setCards] = useState(null);
  useEffect(() => { const all = Children.toArray(children); setCards([...shuffled(all.slice(0, fresh)), ...shuffled(all.slice(fresh))]); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [still, setStill] = useState(false);
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) setStill(true); }, []);

  useEffect(() => {
    if (still || !cards) return;
    const main = box.current.closest('main'), moving = [...box.current.children].map((el) => ({ el, at: [0, 0], turns: 0, flight: null }));
    let page;
    const measure = () => { // where the cards belong; transforms do not change these numbers
      page = { w: document.documentElement.clientWidth, h: main.offsetHeight };
      for (const c of moving) c.home = { x: c.el.offsetLeft + c.el.offsetWidth / 2, y: c.el.offsetTop - main.offsetTop + c.el.offsetHeight / 2 };
      for (const c of moving) settle(c, c.at);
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
      const drawn = moving.map((c) => c.el.getBoundingClientRect()); // read them all before moving any
      const top = main.getBoundingClientRect().top;
      moving.forEach((c, i) => {
        if (c.flight) return;
        const r = drawn[i], seen = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        const at = dodge(c.at, seen, Math.max(r.width, r.height), { x: e.clientX, y: e.clientY }, page.w);
        if (at) { c.at = at; settle(c, [seen.x - c.home.x, seen.y - top - c.home.y]); }
      });
    };
    measure();
    const sized = new ResizeObserver(measure); sized.observe(main);
    addEventListener('pointermove', move, { passive: true });
    return () => { sized.disconnect(); removeEventListener('pointermove', move); for (const c of moving) { c.flight?.cancel(); c.el.style.transform = ''; } };
  }, [still, cards]);

  return (
    <>
      <p className="pick"><button type="button" aria-pressed={still} onClick={() => setStill(!still)}>{still ? 'Let the cards go' : 'Hold the cards still'}</button></p>
      <div ref={box} className={cards ? 'cards' : 'cards undealt'}>{cards ?? children}</div>
    </>
  );
}
