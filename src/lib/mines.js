// Minesweeper, after the Python one of 2023 (github.com/thecandylane/phase3-Jack-Eshwar-cli-project):
// the same three levels, the same drawing and one point for each number found. Here the first dig is always safe.
export const LEVELS = { beginner: { size: 8, bombs: 10 }, intermediate: { size: 16, bombs: 40 }, expert: { size: 24, bombs: 99 } };

const around = (game, at) => {
  const { size } = game, r = Math.floor(at / size), c = at % size, list = [];
  for (let y = Math.max(0, r - 1); y <= Math.min(size - 1, r + 1); y++) for (let x = Math.max(0, c - 1); x <= Math.min(size - 1, c + 1); x++) if (y !== r || x !== c) list.push(y * size + x);
  return list;
};
export const newGame = (level) => ({ ...LEVELS[level], level, mines: null, dug: new Set(), flags: new Set(), score: 0, over: null });
const near = (game, at) => around(game, at).filter((i) => game.mines.has(i)).length;

/** Lays the mines anywhere but under the first dig and next to it. */
function lay(game, first, random) {
  const free = [...Array(game.size ** 2).keys()].filter((i) => i !== first && !around(game, first).includes(i)), mines = new Set();
  while (mines.size < game.bombs) mines.add(free.splice(Math.floor(random() * free.length), 1)[0]);
  return mines;
}

/** Digs one cell and opens the empty ones around it. It changes the game it gets. */
export function dig(game, at, random = Math.random) {
  if (game.over || game.dug.has(at) || game.flags.has(at)) return game;
  game.mines ??= lay(game, at, random);
  if (game.mines.has(at)) { game.over = 'lost'; game.hit = at; return game; }
  for (const todo = [at]; todo.length;) {
    const i = todo.pop();
    if (game.dug.has(i)) continue;
    game.dug.add(i); game.flags.delete(i);
    if (near(game, i)) game.score++; else todo.push(...around(game, i));
  }
  if (game.dug.size === game.size ** 2 - game.bombs) game.over = 'won';
  return game;
}
export function flag(game, at) {
  if (!game.over && !game.dug.has(at)) { if (!game.flags.delete(at)) game.flags.add(at); }
  return game;
}

/** What someone typed as a move: `3,4`, `dig 3 4` or `flag 3 4`, row first. Null when it is not one. */
export function readMove(text, size) {
  const m = /^(?:(d|dig|f|flag)\s+)?(\d{1,2})\s*[,\s]\s*(\d{1,2})$/i.exec(text.trim());
  if (!m || +m[2] >= size || +m[3] >= size) return null;
  return { act: /^f/i.test(m[1] ?? '') ? 'flag' : 'dig', at: +m[2] * size + +m[3] };
}

/** What a cell shows: a number, a space for none, F for a flag, X for the mine that went off, * for the others and . for not dug. */
export function look(game, i) {
  if (game.over && game.mines.has(i)) return i === game.hit ? 'X' : '*';
  if (game.dug.has(i)) return String(near(game, i) || ' ');
  return game.flags.has(i) ? 'F' : '.';
}
/** The board as text, for the terminal's log. */
export function draw(game) {
  const { size } = game, two = (n) => String(n).padStart(2), rule = '-'.repeat(4 + size * 3);
  const row = (r) => `${two(r)} |${Array.from({ length: size }, (_, c) => ` ${look(game, r * size + c)} `).join('')}`;
  return [`    ${Array.from({ length: size }, (_, c) => two(c)).join(' ')}`, rule, ...Array.from({ length: size }, (_, r) => row(r)), rule].join('\n');
}
