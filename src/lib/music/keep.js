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

/** The kept board, or null when there is none or it cannot be read. */
export async function keptBoard() {
  try { return await unpackPatch(sessionStorage.getItem(PLACE)); } catch { return null; }
}
