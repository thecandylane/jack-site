import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STARTERS } from './starters.js';
import { editModule } from './patch.js';
import { forgetBoard, keepBoard, keptBoard, saveBoard, savedBoards } from './keep.js';
import { unpackPatch } from './patch.js';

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

test('boards are saved by name, replaced and deleted, and junk in the storage is ignored', async () => {
  const box = new Map();
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }, configurable: true });
  assert.deepEqual(savedBoards(), []);
  await saveBoard('Jam', turned(10)); await saveBoard('Lead', turned(20));
  assert.deepEqual((await saveBoard('Jam', turned(30))).map((b) => b.name), ['Jam', 'Lead']);
  const back = await unpackPatch(savedBoards()[0].link);
  assert.deepEqual([back.name, back.modules.find((m) => m.id === 'drive1').knobs.gain], ['Jam', 30]);
  assert.deepEqual(forgetBoard('Jam').map((b) => b.name), ['Lead']);
  for (const junk of ['{', '7', 'null', '{}', '[null, 3, {"name": 1, "link": "x"}, {"name": "a"}]']) { box.set('boards', junk); assert.deepEqual(savedBoards(), [], junk); }
  for (let i = 0; i < 50; i++) await saveBoard(`b${i}`, LOUD);
  await assert.rejects(saveBoard('one more', LOUD), /limit/);
});

test('a browser that refuses the storage breaks nothing', async () => {
  Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('SecurityError'); }, configurable: true });
  assert.deepEqual(savedBoards(), []);
  await assert.rejects(saveBoard('Jam', LOUD), /didn't let/);
  Object.defineProperty(globalThis, 'sessionStorage', { get() { throw new Error('SecurityError'); }, configurable: true });
  assert.equal(await keepBoard(LOUD), false);
  assert.equal(await keptBoard(), null);
});
