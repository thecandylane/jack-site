'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

// The strip at the top of every page, built like ref-radar's (ref.lookit.space): pages, a Search> prompt that searches
// ref-radar, the terminal, the phosphor switch and a clock. The home page gives it the city's colours (city.css). The two sites link to each other; they stay separate hosts.
const LINKS = [
  ['Work', '/#work'],
  ['Projects', '/#projects'],
  ['Blog', '/blog'],
  ['FarmMind', '/farmmind'],
  ['Contact', '/#contact'],
];
// One click away on a wide screen, listed with the others in the phone menu.
const MORE = [
  ['Forge', '/forge'],
  ['Lab', '/lab'],
  ['Music', '/music'],
  ['Air guitar', '/air'],
  ['Headers', '/headers'],
  ['You', '/you'],
  ['Coolfolio', '/coolfolio'],
  ['Built with', '/built-with'],
];

export default function Strip() {
  const path = usePathname();
  const [p12, setP12] = useState(false);
  const [now, setNow] = useState('');
  const [menu, setMenu] = useState(false); // the phone dropdown; desktop never shows the button
  const more = useRef(null);

  useEffect(() => {
    setP12(document.documentElement.classList.contains('p12'));
    const tick = () => setNow(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  const toggle = () => {
    const next = !p12;
    document.documentElement.classList.toggle('p12', next);
    try { localStorage.setItem('phosphor', next ? 'p12' : 'p7'); } catch {}
    setP12(next);
  };

  const link = ([label, href]) => (
    <a key={href} href={href} aria-current={href === path || (href === '/blog' && path.startsWith('/blog/')) ? 'page' : undefined}>{label}</a>
  );

  return (
    <header id="bar" className={menu ? "menu-open" : undefined}>
      <a className="brand" href="/">schliewe.systems</a>
      <button type="button" className="menu" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-controls="site-nav" aria-label="Menu">{menu ? '×' : '≡'}</button>
      <nav id="site-nav" aria-label="Site" className={menu ? 'open' : undefined} onClick={(e) => { if (e.target.closest('a')) { setMenu(false); more.current.open = false; } }}>
        {LINKS.map(link)}
        <details ref={more} open={menu} onBlur={(e) => { if (!menu && !e.currentTarget.contains(e.relatedTarget)) more.current.open = false; }}
          onKeyDown={(e) => { if (e.key === 'Escape' && !menu) { more.current.open = false; more.current.firstChild.focus(); } }}>
          <summary aria-current={MORE.some(([, href]) => href === path) ? 'page' : undefined}>More</summary>
          <div>{MORE.map(link)}</div>
        </details>
        <a className="radar-link" href="https://ref.lookit.space/">ref-radar ↗</a>
      </nav>
      <form action="https://ref.lookit.space/search" role="search">
        <label htmlFor="q">Search&gt;</label>
        <input id="q" name="q" placeholder="who already built it?" title="Searches ref-radar" autoComplete="off" />
      </form>
      <button type="button" onClick={() => { location.hash = 'terminal'; }} title="Open the terminal (or press ~)" id="term-toggle"><span>Terminal </span>~</button>
      <button type="button" className="phosphor" onClick={toggle} aria-pressed={p12} title="Switch phosphor: P7 green / P12 amber">
        {p12 ? 'p12' : 'p7'}
      </button>
      <time>{now}</time>
    </header>
  );
}
