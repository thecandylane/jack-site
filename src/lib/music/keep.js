// The board edited last, kept in this tab so that the music page and the air guitar open the same one. It is the text of
// a link, and is read as strictly as one. A browser may refuse the storage: then nothing is kept, and nothing breaks.
import { LIMITS, packPatch, unpackPatch } from './patch.js';

const PLACE = 'board';
let next = null, busy = false;

/** Keeps this board. One is packed at a time, so the newest edit is always the last one written. True when it was kept. */
export async function keepBoard(patch) {
  next = patch;
  if (busy) return false;
  busy = true;
  let kept = false;
  while (next) {
    const now = next;
    next = null;
    try {
      const text = await packPatch(now);
      kept = text.length <= LIMITS.link;
      if (kept) sessionStorage.setItem(PLACE, text);
    } catch { kept = false; }
  }
  busy = false;
  return kept;
}

// ---------- boards the visitor saved by name, in this browser ----------
const SHELF = 'boards', MOST = 50;
/** Saved boards as { name, link }. What is not one is left out. */
export function savedBoards() {
  try {
    const list = JSON.parse(localStorage.getItem(SHELF));
    return list.filter((b) => typeof b?.name === 'string' && b.name && typeof b.link === 'string' && b.link.length <= LIMITS.link);
  } catch { return []; }
}
/** Saves a board, over the one with the same name if there is one, and returns the new list. Throws when it cannot. */
export async function saveBoard(name, patch) {
  const link = await packPatch({ ...patch, name }), list = savedBoards(), at = list.findIndex((b) => b.name === name);
  if (link.length > LIMITS.link) throw new Error('This board is too big to save.');
  if (at < 0 && list.length >= MOST) throw new Error(`That's the limit: ${MOST} boards. Delete one first.`);
  const next = list.toSpliced(at < 0 ? list.length : at, 1, { name, link });
  try { localStorage.setItem(SHELF, JSON.stringify(next)); } catch { throw new Error("Your browser didn't let the page save it."); }
  return next;
}
export function forgetBoard(name) {
  const next = savedBoards().filter((b) => b.name !== name);
  try { localStorage.setItem(SHELF, JSON.stringify(next)); } catch { /* nothing was saved there */ }
  return next;
}

/** The kept board, or null when there is none or it cannot be read. */
export async function keptBoard() {
  try { return await unpackPatch(sessionStorage.getItem(PLACE)); } catch { return null; }
}
