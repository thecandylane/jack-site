// How the cards of /coolfolio move. Offsets are pixels from the place a card has in the page.
const STEP = 24, REACH = 80, DOWN = 300;
const within = (v, far) => Math.max(-far, Math.min(far, v));

/** One step away from the pointer, or null when it is too far off. `seen` is the middle of the card as drawn, `size` its longer side. */
export function dodge([x, y], seen, size, pointer, width) {
  const dx = seen.x - pointer.x, dy = seen.y - pointer.y, d = Math.hypot(dx, dy) || 1;
  if (d > size / 2 + REACH) return null;
  return [within(x + (dx / d) * STEP, width / 3), within(y + (dy / d) * STEP, DOWN)];
}

/** Where a card is thrown whose middle has crossed an edge of the page: far to the other side of its own place. Null while it is on the page. */
export function thrown([x, y], home, page, random = Math.random) {
  const out = (at, size) => at < 0 || at > size, far = 0.7 + 0.3 * random();
  const outX = out(home.x + x, page.w), outY = out(home.y + y, page.h);
  if (!outX && !outY) return null;
  return [outX ? -Math.sign(x) * (page.w / 3) * far : x, outY ? -Math.sign(y) * DOWN * far : y];
}
