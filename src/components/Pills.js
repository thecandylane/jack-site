'use client';

import { useEffect, useState } from 'react';

const PILLS = { red: 'The city', blue: 'Plain page' };

// The red pill shows the city behind the home page and the blue one only the words. The class `flat` on <html> is the state:
// layout.js sets it before the first paint, and City.js starts or stops the city when it hears `pill`.
export default function Pills() {
  const [took, setTook] = useState('red');
  useEffect(() => { if (document.documentElement.classList.contains('flat')) setTook('blue'); }, []);
  const take = (pill) => {
    try { localStorage.setItem('pill', pill); } catch {}
    document.documentElement.classList.toggle('flat', pill === 'blue');
    setTook(pill);
    dispatchEvent(new Event('pill'));
  };
  return (
    <div className="pills" role="group" aria-label="How to see this page">
      {Object.entries(PILLS).map(([pill, name]) => <button key={pill} type="button" title={`The ${pill} pill`} aria-pressed={took === pill} onClick={() => take(pill)}><i className={pill} aria-hidden="true" />{name}</button>)}
    </div>
  );
}
