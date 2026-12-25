import { useState } from 'react';
import { LEVELS, dig, flag, look } from '@/lib/mines';

// Minesweeper with cells to click, inside the terminal. `play(act, cell)` does a move and `start(level)` a new game;
// Terminal.js holds the game, so a typed move such as `3 4` lands on the same board.
export default function Mines({ game, play, start }) {
  const [marks, setMarks] = useState(false), [at, setAt] = useState(0);
  const { size, over } = game, here = Math.min(at, size ** 2 - 1);
  const move = (act, i) => { setAt(i); play(act, i); };
  const key = (e) => {
    const from = [...e.currentTarget.children].indexOf(e.target);
    if (e.key === 'f') { move(flag, from); return; }
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]; if (!step) return;
    e.preventDefault();
    const y = Math.floor(from / size) + step[0], x = (from % size) + step[1], to = y * size + x;
    if (y >= 0 && y < size && x >= 0 && x < size) { setAt(to); e.currentTarget.children[to].focus(); }
  };
  return (
    <div className="mines" onClick={(e) => e.stopPropagation() /* a click in the log goes to the command line */}>
      <p className="mines-row">
        {Object.keys(LEVELS).map((l) => <button key={l} type="button" aria-pressed={l === game.level} onClick={() => start(l)}>{l}</button>)}
        <button type="button" aria-pressed={marks} onClick={() => setMarks(!marks)}>flag</button>
      </p>
      <p className="mines-row" role="status">
        {over ? <>{over === 'won' ? 'You cleared it.' : 'Boom.'} Score: {game.score}. <button type="button" onClick={() => start(game.level)}>play again</button></>
          : `${game.bombs - game.flags.size} mines left.`}
      </p>
      <div className="mines-grid" role="group" aria-label="Minefield" style={{ gridTemplateColumns: `repeat(${size}, auto)` }} onKeyDown={key}>
        {Array.from({ length: size ** 2 }, (_, i) => {
          const c = look(game, i), dug = game.dug.has(i);
          return (
            <button key={i} type="button" className={dug ? 'dug' : c === 'F' ? 'flag' : c === '.' ? undefined : 'mine'} tabIndex={i === here ? 0 : -1}
              aria-label={`Row ${Math.floor(i / size)}, column ${i % size}: ${dug ? c.trim() || 'empty' : { F: 'flag', '.': 'not dug' }[c] ?? 'mine'}`}
              onClick={() => move(marks ? flag : dig, i)} onContextMenu={(e) => { e.preventDefault(); move(flag, i); }}>{c === '.' ? '' : c}</button>
          );
        })}
      </div>
      <p className="muted">Click to dig. Right-click to flag, or press flag first. You can still type 3 4.</p>
      <p className="muted">I built this with a classmate in Python in 2023. Same game, but now you can click. <a href="https://github.com/thecandylane/phase3-Jack-Eshwar-cli-project">See the old code</a></p>
    </div>
  );
}
