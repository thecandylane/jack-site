import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STARTERS } from './starters.js';
import { editModule } from './patch.js';
import { keepBoard, keptBoard } from './keep.js';

const LOUD = STARTERS.find((s) => s.name === 'Loud guitar').make();
const turned = (gain) => editModule(LOUD, 'drive1', (m) => ({ knobs: { ...m.knobs, gain } }));
const store = (o) => Object.defineProperty(globalThis, 'sessionStorage', { value: o, configurable: true });

test('the newest edit is the one that is kept', async () => {
  const box = new Map();
  store({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) });
  assert.equal(await keptBoard(), null);
  const first = keepBoard(turned(10));
  keepBoard(turned(20)); keepBoard(turned(30));
  assert.equal(await first, true);
  assert.equal((await keptBoard()).modules.find((m) => m.id === 'drive1').knobs.gain, 30);
  box.set('board', 'not a board');
  assert.equal(await keptBoard(), null);
});

test('a browser that refuses the storage breaks nothing', async () => {
  Object.defineProperty(globalThis, 'sessionStorage', { get() { throw new Error('SecurityError'); }, configurable: true });
  assert.equal(await keepBoard(LOUD), false);
  assert.equal(await keptBoard(), null);
});
