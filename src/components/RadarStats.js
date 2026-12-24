'use client';

import { useEffect, useRef, useState } from 'react';

const n = (x) => x.toLocaleString('en-US');

// ref-radar's numbers. They are right when the site is built; the refs count then asks ref-radar itself (its front.json
// allows any site to read it) once the numbers come into view, so it stays right between deploys.
export default function RadarStats({ facts }) {
  const box = useRef(null);
  const [live, setLive] = useState(null);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      fetch('https://ref.lookit.space/front.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((f) => { if (Number.isInteger(f?.total) && f.total > 0) setLive({ refs: f.total, asOf: String(f.asOf ?? '').slice(0, 10) }); })
        .catch(() => {}); // ref-radar is away: the numbers from the build stay
    });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);

  const rows = [['Refs', live?.refs ?? facts.refs], ['Repos', facts.repos], ['Papers', facts.papers], ['Topics', facts.topics]];
  return (
    <>
      <dl className="stats" ref={box}>
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{n(v)}</dd></div>)}
      </dl>
      <p className="muted small built">
        {live && live.asOf > facts.built ? `The refs number is live, from ${live.asOf}. The other three are from ${facts.built}.` : `These numbers are from ${facts.built}.`}
      </p>
    </>
  );
}
