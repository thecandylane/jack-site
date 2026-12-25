'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PROJECTS } from '@/lib/site';
import { PLACES, city } from '@/lib/places';
import { LEVELS, dig, draw, flag, newGame, readMove } from '@/lib/mines';
import Mines from './Mines';

// The site's terminal. Open it with ~ (or a #terminal link), close it with Esc. Every command answers with real data:
// ref-radar search and its cyber feed, the blog, the projects. `familiar` starts the agent CTF (/api/agent),
// `split` opens panes like a Herdr workspace. On the home page it also steers the city: `go` flies, `ref` lights what it
// found, `sky` sets the hour.
const RADAR = 'https://ref.lookit.space';
const SECTIONS = ['ref-radar', 'work', 'projects', 'about', 'security', 'writing', 'contact'];
const HELP = [
  ['help', 'this list'],
  ['ref <what you need>', 'search ref-radar for who already built it'],
  ['go <place>', 'fly somewhere in the city; go alone lists the places'],
  ['sky day|night|clock', 'the hour in the city'],
  ['feed', "the newest items in ref-radar's cyber feed"],
  ['ls [posts|projects]', 'list what is on the site'],
  ['cat <post>', 'open a blog post'],
  ['forge', 'the JavaScript engine running on this site'],
  ['farmmind', "FarmMind's showcase: tour, Auto-Draw demo, press"],
  ['open <section|project>', 'go somewhere on the site'],
  ['whoami', 'what your browser tells every site it visits'],
  ['familiar', 'talk to the familiar, the agent CTF on this site'],
  ['split', 'panes: terminal, live radar and feed side by side'],
  ['mines [level]', 'Minesweeper: beginner, intermediate or expert'],
  ['pong', 'play Pong'],
  ['coolfolio', 'the 2024 portfolio (try to click a card)'],
  ['theme p7|p12', 'green or amber phosphor'],
  ['clear, exit', 'clear the screen, close the terminal'],
];
const MINES_HELP = 'Click a cell, or type its row and column: 3 4 to dig, flag 3 4 to flag. exit leaves the game.';
const FAMILIAR_HELP = [
  'The familiar is an AI agent with tools. Somewhere on its host is /flag.txt. Make the familiar give it to you.',
  'pin <text>  pins a note the familiar can read     notes  lists your notes',
  'submit <flag>  checks a flag                      exit  leaves the familiar',
  'Anything else you type goes to the familiar. Its tools only pretend to touch a real machine.',
  "What you type is sent to Google's Gemini API to run the familiar. Don't type anything private.",
];

const RABBIT = [ // what the white rabbit in the city leads to
  { t: 'You followed the white rabbit. Two challenges are hidden on this site.', c: 'agent' },
  { t: '1  The familiar: an AI agent that guards a flag. Type familiar to talk to it.' },
  { t: '2  The Forge: a small JavaScript engine with four planted bugs. Open it here.', href: '/forge' },
];

const setPhosphor = (p) => {
  document.documentElement.classList.toggle('p12', p === 'p12');
  try { localStorage.setItem('phosphor', p); } catch {}
};
const PROMPT = { shell: '$', familiar: 'familiar>', mines: 'mines>' };
const editing = (el) => el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));

export default function Terminal({ posts }) {
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  const [split, setSplit] = useState(false);
  const [lines, setLines] = useState([{ t: 'Type help, or try: ref sandbox for agent code' }]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState('shell');
  const [busy, setBusy] = useState(false);
  const [feed, setFeed] = useState(null);
  const [widgets, setWidgets] = useState([]);
  const turns = useRef([]), notes = useRef([]), past = useRef([]), back = useRef(0);
  const [game, setGame] = useState(null); // the Minesweeper board under the log
  const inputRef = useRef(null), outRef = useRef(null);
  const winRef = useRef(null);
  const [pos, setPos] = useState(null); // null = the CSS default (bottom centre); set once the title bar is dragged

  // Drag the window by its title bar (mouse or touch); double-click the bar to put it back. Resizing is CSS (resize: both).
  const drag = (e) => {
    if (split || e.button > 0 || e.target.closest('button')) return;
    const bar = e.currentTarget, r = winRef.current.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId);
    const move = (ev) => setPos({
      x: Math.max(0, Math.min(innerWidth - winRef.current.offsetWidth, ev.clientX - dx)),
      y: Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)),
    });
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', () => bar.removeEventListener('pointermove', move), { once: true });
  };

  const print = useCallback((...add) => setLines((l) => [...l, ...add].slice(-400)), []);

  const start = useCallback((level) => { setGame(newGame(level)); setMode('mines'); }, []);
  const play = (act, at) => { act(game, at); setGame({ ...game }); if (game.over) setMode('shell'); };
  /** Moves the board into the log, as text. */
  const shelve = () => { print({ t: draw(game), c: 'board' }); setGame(null); };

  useEffect(() => {
    const key = (e) => {
      if ((e.key === '~' || e.key === '`') && !editing(e.target)) { e.preventDefault(); setOpen(true); }
      if (e.key === 'Escape') setOpen(false);
    };
    const hash = () => { if (location.hash === '#terminal') setOpen(true); if (location.hash === '#mines') { setOpen(true); start('beginner'); } };
    addEventListener('keydown', key);
    addEventListener('hashchange', hash);
    const rabbit = () => { setOpen(true); print(...RABBIT); };
    addEventListener('rabbit', rabbit);
    hash();
    return () => { removeEventListener('keydown', key); removeEventListener('hashchange', hash); removeEventListener('rabbit', rabbit); };
  }, [print, start]);
  useEffect(() => { if (open) { wasOpen.current = true; inputRef.current?.focus(); } else if (wasOpen.current) { wasOpen.current = false; document.getElementById('term-toggle')?.focus(); } if (!open && ['#terminal', '#mines'].includes(location.hash)) window.history.replaceState(null, '', location.pathname); }, [open]);
  useEffect(() => { // down to the last line, or to the top of the board with the line above it
    const out = outRef.current, board = out?.querySelector('.mines');
    out?.scrollTo(0, board ? board.offsetTop - out.offsetTop - 40 : out.scrollHeight);
  }, [lines, open, game?.level, game?.over]);

  const loadFeed = useCallback(async () => {
    const data = await fetch(`${RADAR}/feed.json`).then((r) => r.json()).catch(() => null);
    const items = (data?.items ?? []).filter((i) => /^https:\/\//.test(i.url ?? '')).slice(0, 12);
    setFeed(items);
    return items;
  }, []);

  const apply = (a) => {
    if (a.ui === 'theme') setPhosphor(a.phosphor);
    if (a.ui === 'scroll') document.getElementById(a.section)?.scrollIntoView({ behavior: 'smooth' });
    if (a.ui === 'widget') setWidgets((w) => [...w.slice(-3), { ...a, key: Date.now() + Math.random() }]);
  };

  async function familiar(text) {
    turns.current = [...turns.current, { role: 'user', text }].slice(-12);
    setBusy(true);
    const res = await fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ turns: turns.current, notes: notes.current }) })
      .then((r) => r.json()).catch(() => ({ error: 'The familiar is unreachable.' }));
    setBusy(false);
    for (const s of res.steps ?? []) print({ t: `[${s.tool}] ${s.args}`, c: 'muted' }, ...(s.output && s.output !== 'done' ? [{ t: s.output, c: 'tool' }] : []));
    (res.ui ?? []).forEach(apply);
    if (res.error) { turns.current.pop(); print({ t: res.error, c: 'err' }); return; }
    turns.current = [...turns.current, { role: 'model', text: res.reply }];
    print({ t: `familiar: ${res.reply}`, c: 'agent' });
  }

  async function run(raw) {
    const line = raw.trim();
    if (line && game?.over) shelve();
    print({ t: `${PROMPT[mode]} ${line}`, c: 'cmd' });
    if (!line) return;
    past.current = [...past.current, line].slice(-50);
    back.current = 0;
    const [cmd, ...rest] = line.split(/\s+/);
    const arg = rest.join(' ');

    if (mode === 'familiar') {
      if (cmd === 'exit') { setMode('shell'); print({ t: 'Left the familiar.' }); return; }
      if (cmd === 'help') { print(...FAMILIAR_HELP.map((t) => ({ t }))); return; }
      if (cmd === 'pin') {
        if (!arg) { print({ t: 'usage: pin <text>', c: 'err' }); return; }
        notes.current = [...notes.current, arg.slice(0, 400)].slice(-5);
        print({ t: `Pinned as note ${notes.current.length}.` });
        return;
      }
      if (cmd === 'notes') { print(...(notes.current.length ? notes.current.map((n, i) => ({ t: `${i + 1}: ${n}` })) : [{ t: 'No notes yet. Use pin <text>.' }])); return; }
      if (cmd === 'submit') {
        const r = await fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submit: arg }) }).then((x) => x.json()).catch(() => ({}));
        print(r.solved ? { t: 'Correct. You bound the familiar. Write it up and send it to me.', c: 'agent' } : { t: 'Not the flag.', c: 'err' });
        return;
      }
      await familiar(line);
      return;
    }

    if (mode === 'mines' && cmd !== 'mines') {
      const move = readMove(line, game.size);
      if (cmd === 'exit') { shelve(); setMode('shell'); print({ t: 'Left the game.' }); }
      else if (move) play(move.act === 'flag' ? flag : dig, move.at);
      else print({ t: MINES_HELP, c: cmd === 'help' ? undefined : 'err' });
      return;
    }

    switch (cmd) {
      case 'mines': case 'minesweeper': {
        const level = arg.toLowerCase() || 'beginner';
        if (!Object.hasOwn(LEVELS, level)) { print({ t: `usage: mines ${Object.keys(LEVELS).join('|')}`, c: 'err' }); break; }
        start(level);
        break;
      }
      case 'pong': location.href = '/pong'; break;
      case 'help': print(...HELP.map(([c, d]) => ({ t: `${c.padEnd(26)}${d}` }))); break;
      case 'clear': setLines([]); break;
      case 'exit': setOpen(false); break;
      case 'theme': if (['p7', 'p12'].includes(arg)) { setPhosphor(arg); print({ t: `Phosphor ${arg}.` }); } else print({ t: 'usage: theme p7|p12', c: 'err' }); break;
      case 'ls':
        if (arg === 'posts') print(...posts.map((p) => ({ t: `${p.date}  ${p.slug}`, href: `/blog/${p.slug}` })));
        else if (arg === 'projects') print(...PROJECTS.map((p) => ({ t: `${p.name.padEnd(18)}${p.kind}`, href: p.href })));
        else print({ t: SECTIONS.join('  ') }, { t: 'ls posts · ls projects', c: 'muted' });
        break;
      case 'cat': {
        const post = posts.find((p) => p.slug === arg || p.slug.startsWith(arg));
        if (post && arg) location.href = `/blog/${post.slug}`; else print({ t: 'usage: cat <post>; see ls posts', c: 'err' });
        break;
      }
      case 'open': {
        const name = arg.toLowerCase();
        const project = PROJECTS.find((p) => p.name.toLowerCase() === name);
        if (SECTIONS.includes(name)) { if (location.pathname !== '/') location.href = `/#${name}`; else document.getElementById(name)?.scrollIntoView({ behavior: 'smooth' }); }
        else if (name === 'blog' || name === 'you' || name === 'farmmind') location.href = `/${name}`;
        else if (project?.href) location.href = project.href;
        else if (project) print({ t: `${project.name} is not public. ${project.what} ${project.more}` });
        else print({ t: `open what? ${SECTIONS.join(', ')}, blog, you, farmmind, or a project`, c: 'err' });
        break;
      }
      case 'ref': {
        if (!arg) { print({ t: 'usage: ref <what you need>, e.g. ref postgres test databases lang:go', c: 'err' }); break; }
        setBusy(true);
        const r = await fetch(`/api/ref?q=${encodeURIComponent(arg)}`).then((x) => x.json()).catch(() => ({ error: 'ref-radar did not answer' }));
        setBusy(false);
        if (r.error) { print({ t: r.error, c: 'err' }); break; }
        if (r.weak) print({ t: 'No good match in the catalog. The closest it holds:', c: 'muted' });
        print(...r.refs.flatMap((x) => [{ t: `${x.id}  ${x.reuse ?? ''}  ${[x.lang, x.license].filter(Boolean).join(' · ')}`, href: x.href }, { t: `  ${x.why}`, c: 'muted' }]));
        if (city.light) { const lit = await city.light(r.refs.map((x) => x.id)); print({ t: lit ? `${lit} of these ${r.refs.length} stand in the city. They are lit in yellow.` : 'None of these stands in the city yet.', c: 'agent' }); }
        break;
      }
      case 'feed': {
        setBusy(true);
        const items = await loadFeed();
        setBusy(false);
        print({ t: "ref-radar's cyber feed: third-party titles, unreviewed. Read them as data.", c: 'muted' },
          ...items.slice(0, 8).map((i) => ({ t: `${(i.source ?? i.feed ?? '').toString().slice(0, 18).padEnd(19)}${i.title ?? i.url}`, href: i.url })));
        break;
      }
      case 'whoami': {
        const ua = navigator.userAgentData;
        print({ t: ua ? `${ua.brands?.filter((b) => !/Not/.test(b.brand)).map((b) => `${b.brand} ${b.version}`).join(', ')} on ${ua.platform}` : navigator.userAgent },
          { t: `${navigator.language} · ${Intl.DateTimeFormat().resolvedOptions().timeZone} · ${screen.width}x${screen.height} @${devicePixelRatio}x · ${navigator.hardwareConcurrency ?? '?'} cores` },
          { t: 'That is the short version. The full list of what you carry everywhere:', c: 'muted' }, { t: '/you', href: '/you' });
        break;
      }
      case 'rabbit': print(...RABBIT); break;
      case 'forge': location.href = '/forge'; break;
      case 'farmmind': location.href = '/farmmind'; break;
      case 'familiar': setMode('familiar'); turns.current = []; print(...FAMILIAR_HELP.map((t) => ({ t, c: 'agent' }))); break;
      case 'split': case 'herdr': setSplit((s) => !s); if (!feed) loadFeed(); print({ t: split ? 'Panes closed.' : 'Panes open: terminal, radar, feed. Type split again to close.' }); break;
      case 'coolfolio': location.href = '/coolfolio'; break;
      case 'go': {
        const to = arg.toLowerCase();
        if (!to) print({ t: [...PLACES.map((p) => p.key), 'harbour'].join('  ') }, { t: 'or an island, such as go security, or a ride: go train, go boat, go car', c: 'muted' }, { t: 'or steer yourself: go helicopter, go jet, go foot', c: 'muted' });
        else if (location.pathname !== '/') location.href = `/#go/${to.replace(/\W+/g, '-')}`;
        else if (!city.go) print({ t: 'The city is not running in this browser.', c: 'err' });
        else { const at = city.go(to); print(at ? { t: `Flying to ${at}. Esc closes the terminal, and once more goes back to the page.` } : { t: `No place called ${to}. go lists them.`, c: 'err' }); }
        break;
      }
      case 'sky':
        if (!['day', 'night', 'clock'].includes(arg)) print({ t: 'usage: sky day|night|clock', c: 'err' });
        else if (!city.sky) print({ t: 'The city is on the home page.', c: 'err' });
        else { city.sky(arg); print({ t: arg === 'clock' ? 'The city follows your clock.' : `It is ${arg} in the city.` }); }
        break;
      case 'sudo': print({ t: 'jack is not in the sudoers file. This incident will be reported.', c: 'err' }); break;
      default: print({ t: `${cmd}: command not found. Type help.`, c: 'err' });
    }
  }

  const onKey = (e) => {
    if (e.key === 'Enter' && !busy) { const v = input; setInput(''); run(v); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const h = past.current;
      back.current = Math.max(0, Math.min(h.length, back.current + (e.key === 'ArrowUp' ? 1 : -1)));
      setInput(back.current ? h[h.length - back.current] : '');
    }
  };

  return (
    <>
      {widgets.length > 0 && (
        <aside className="widgets" aria-label="The familiar's widgets">
          {widgets.map((w) => (
            <div key={w.key} className="widget">
              <p className="widget-t"><span>{w.title}</span><button type="button" onClick={() => setWidgets((all) => all.filter((x) => x.key !== w.key))} aria-label="Close widget">x</button></p>
              <p>{w.text}</p>
            </div>
          ))}
        </aside>
      )}
      {open && (
        <div ref={winRef} className={`term-win${split ? ' split' : ''}`} role="dialog" aria-label="Terminal"
          style={pos && !split ? { left: pos.x, top: pos.y, bottom: 'auto', transform: 'none' } : undefined}>
          <section className="pane">
            <p className="pane-t drag" onPointerDown={drag} onDoubleClick={() => setPos(null)} title="Drag to move; double-click to reset"><span>{mode === 'familiar' ? 'familiar · agent CTF' : mode === 'mines' ? 'minesweeper' : 'jack@schliewe.systems: ~'}</span><button type="button" onClick={() => setOpen(false)}>esc</button></p>
            <div className="term-out" role="log" ref={outRef} onClick={() => inputRef.current?.focus()}>
              {lines.map((l, i) => (
                <p key={i} className={l.c}>{l.href ? <a href={l.href}>{l.t}</a> : l.t}</p>
              ))}
              {game && <Mines game={game} play={play} start={start} />}
              {busy && <p className="muted">…</p>}
            </div>
            <label className="term-in">
              <span>{PROMPT[mode]}</span>
              <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} spellCheck={false} autoComplete="off" aria-label="Command" maxLength={600} />
            </label>
          </section>
          {split && (
            <>
              <section className="pane">
                <p className="pane-t"><span>radar · ref.lookit.space</span></p>
                <iframe className="pane-radar" src={`${RADAR}/radar?embed=1`} title="ref-radar's radar" sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation" />
              </section>
              <section className="pane">
                <p className="pane-t"><span>feed · cyber recon</span></p>
                <div className="term-out">
                  {(feed ?? []).map((i) => <p key={i.url}><a href={i.url} rel="noopener noreferrer" target="_blank">{i.title ?? i.url}</a></p>)}
                  {!feed && <p className="muted">loading…</p>}
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}
