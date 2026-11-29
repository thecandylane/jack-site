import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFeedback } from './agent-obf-feedback.js';

const ok = { v: 1, surface: 'extension', version: '0.2.0', kind: 'missed', message: '[PERSON_1] was not hidden', diag: { browser: 'firefox', hidden: 3 } };
test('a report agent-obf builds is accepted; anything else is refused', () => {
  assert.equal(checkFeedback(ok).diag, '{"browser":"firefox","hidden":3}');
  assert.equal(checkFeedback({ ...ok, diag: undefined }).diag, null);
  for (const bad of [null, { ...ok, v: 2 }, { ...ok, kind: 'spam' }, { ...ok, surface: 'x' }, { ...ok, message: '' }, { ...ok, message: 'x'.repeat(4001) },
    { ...ok, diag: { a: { b: 1 } } }, { ...ok, diag: [1] }, { ...ok, contact: 'x'.repeat(201) }, { ...ok, version: '' }]) assert.ok(checkFeedback(bad).error, JSON.stringify(bad)?.slice(0, 60));
});
