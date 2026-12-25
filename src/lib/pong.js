// The rules of /pong, with the sizes of the Python game of 2023: 700 by 500, paddles of 10 by 100, a square ball of 10.
export const W = 700, H = 500, PAD = 100, BALL = 10, LEFT = 30, RIGHT = 670, WIN = 7; // LEFT and RIGHT are the faces of the paddles
const SPEED = 420, SERVE = 300, FASTER = 1.05, TOP = 800, COMPUTER = 270;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const serve = (to, random) => { const a = (random() - 0.5) * 0.9; return { x: W / 2, y: H / 2, vx: to * SERVE * Math.cos(a), vy: SERVE * Math.sin(a) }; };
/** Places are middles: `left` and `right` are the heights of the paddles. */
export const newMatch = (random = Math.random) => ({ ball: serve(random() < 0.5 ? -1 : 1, random), left: H / 2, right: H / 2, score: [0, 0], wait: 0.6, won: null });

/** The computer's move, -1 to 1: it follows a ball that comes to it, slower than a player can, and drifts back otherwise. */
export function computer({ ball, right }) {
  const to = ball.vx > 0 && ball.x > W * 0.4 ? ball.y : H / 2;
  return clamp((to - right) / 25, -1, 1) * (COMPUTER / SPEED);
}

/** One step of `dt` seconds. A move is -1 to 1, or `{ to }` for a pointer. It changes the match it gets. */
export function step(m, dt, moves, random = Math.random) {
  if (m.won !== null) return m;
  for (const side of ['left', 'right']) {
    const move = moves[side] ?? 0, by = typeof move === 'object' ? clamp(move.to - m[side], -SPEED * 3 * dt, SPEED * 3 * dt) : clamp(move, -1, 1) * SPEED * dt;
    m[side] = clamp(m[side] + by, PAD / 2, H - PAD / 2);
  }
  if ((m.wait -= dt) > 0) return m;
  const b = m.ball, was = b.x, r = BALL / 2;
  b.x += b.vx * dt; b.y += b.vy * dt;
  if (b.y < r || b.y > H - r) { b.y = clamp(b.y, r, H - r); b.vy = Math.abs(b.vy) * (b.y > H / 2 ? -1 : 1); }
  for (const [side, face, way] of [['left', LEFT + r, 1], ['right', RIGHT - r, -1]]) {
    if (b.vx * way >= 0 || (was - face) * way < 0 || (b.x - face) * way > 0) continue; // it did not cross this face now
    const off = (b.y - m[side]) / (PAD / 2 + r);
    if (Math.abs(off) > 1) continue;
    const speed = Math.min(TOP, Math.hypot(b.vx, b.vy) * FASTER), a = off * 0.95; // the edge of a paddle sends the ball off steeply
    b.x = face; b.vx = way * speed * Math.cos(a); b.vy = speed * Math.sin(a);
  }
  const out = b.x < -BALL ? 1 : b.x > W + BALL ? 0 : null;
  if (out !== null) { m.score[out]++; m.ball = serve(out ? 1 : -1, random); m.wait = 0.6; if (m.score[out] === WIN) m.won = out; }
  return m;
}
