import assert from 'node:assert/strict';
import test from 'node:test';
import { MODULES } from './modules.js';
import { answer, boardFrom } from './mcp.js';
import { chainOf, unpackPatch } from './patch.js';

const V = '2026-07-28', P = 'io.modelcontextprotocol/';
const ask = (method, params, headers = {}) => answer({ jsonrpc: '2.0', id: 1, method, params }, (h) => headers[h] ?? null);
const modern = (method, params = {}, headers = {}) => ask(method, { ...params, _meta: { [`${P}protocolVersion`]: V, [`${P}clientCapabilities`]: {} } }, { 'mcp-protocol-version': V, 'mcp-method': method, ...(params.name && { 'mcp-name': params.name }), ...headers });
const use = async (name, args) => (await ask('tools/call', { name, arguments: args })).body.result;
const JAM = { name: 'Long night', riff: 'blues', pedals: [{ type: 'wah', settings: { mode: 'bandpass', sense: 0.5 } }, { type: 'drive', on: false, settings: { kind: 'soft', gain: 6 } }, { type: 'reverb' }] };

test('a board comes back as a link that opens as the same board', async () => {
  const { content, isError } = await use('make_pedalboard', JAM), link = /https:\S+#p=(\S+)/.exec(content[0].text);
  assert.equal(isError, false);
  const patch = await unpackPatch(link[1]), at = (id) => patch.modules.find((m) => m.id === id);
  assert.deepEqual(chainOf(patch).ids, ['wah1', 'drive1', 'reverb1']);
  assert.equal(patch.name, 'Long night');
  assert.equal(at('wah1').knobs.sense, 0.5);
  assert.equal(at('drive1').on, false);
  assert.equal(at('drive1').choices.kind, 'soft');
});
test('the examples in the list can be sent back as they are', async () => {
  const list = JSON.parse((await use('list_pedals')).content[0].text);
  assert.equal(list.examples.length, 11);
  for (const { about, ...board } of list.examples) assert.equal((await use('make_pedalboard', board)).isError, false, about);
  assert.ok(!list.pedals.some((p) => p.type === 'faust'));
  assert.equal(list.pedals.length, Object.values(MODULES).filter((m) => m.pedal).length - 2); // no code, and no tuner
});
test('a wrong board names every mistake', async () => {
  const { content, isError } = await use('make_pedalboard', { riff: 'polka', pedals: [{ type: 'laser' }, { type: 'drive', settings: { gain: 900, sparkle: 1, kind: 'pink', __proto__x: 1 } }, { type: 'faust', settings: { code: 'x' } }] });
  assert.equal(isError, true);
  for (const word of ['riff', 'Pedal 1', 'gain', 'sparkle', 'kind', 'Pedal 3']) assert.ok(content[0].text.includes(word), word);
  for (const bad of [null, [], {}, { pedals: [] }, { pedals: Array(17).fill({ type: 'delay' }) }, { pedals: [null] }, { pedals: [{ type: 'constructor' }] }, { pedals: [{ type: 'delay', settings: { time: NaN } }] }, { name: 5, pedals: [{ type: 'delay' }] }]) assert.throws(() => boardFrom(bad), /must/);
});
test('the Pure Data file comes as its own text', async () => {
  const { content } = await use('pure_data_file', JAM);
  assert.match(content[0].text, /puredata-patches\/long-night\/main\.pd/);
  assert.match(content[1].text, /^#N canvas/);
  assert.ok(!content[1].text.includes('NaN'));
});
test('it speaks the protocol of 2026-07-28', async () => {
  const found = await modern('server/discover');
  assert.equal(found.status, 200);
  assert.ok(found.body.result.supportedVersions.includes(V));
  const list = (await modern('tools/list')).body.result;
  assert.equal(list.resultType, 'complete');
  assert.equal(list.cacheScope, 'public');
  assert.deepEqual(list.tools.map((t) => t.name), ['list_pedals', 'make_pedalboard', 'pure_data_file']);
  assert.equal((await modern('tools/call', { name: 'make_pedalboard', arguments: JAM })).body.result.resultType, 'complete');
  assert.equal((await modern('tools/call', { name: 'list_pedals' }, { 'mcp-name': `=?base64?${btoa('list_pedals')}?=` })).status, 200);
  const code = async (r) => { const { status, body } = await r; return [status, body.error.code]; };
  assert.deepEqual(await code(modern('tools/call', { name: 'list_pedals' }, { 'mcp-name': 'other' })), [400, -32020]);
  assert.deepEqual(await code(modern('tools/list', {}, { 'mcp-method': 'ping' })), [400, -32020]);
  assert.deepEqual(await code(modern('nope')), [404, -32601]);
  assert.deepEqual(await code(ask('tools/list', {}, { 'mcp-protocol-version': V })), [400, -32602]);
  assert.deepEqual(await code(ask('tools/list', { _meta: { [`${P}protocolVersion`]: '1900-01-01', [`${P}clientCapabilities`]: {} } }, { 'mcp-protocol-version': '1900-01-01' })), [400, -32022]);
});
test('and the older ones that start with initialize', async () => {
  const hello = (v) => ask('initialize', { protocolVersion: v, capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal((await hello('2025-06-18')).body.result.protocolVersion, '2025-06-18');
  assert.equal((await hello('1999-01-01')).body.result.protocolVersion, '2025-11-25');
  assert.equal((await answer({ jsonrpc: '2.0', method: 'notifications/initialized' }, () => null)).status, 202);
  assert.deepEqual((await ask('ping')).body.result, {});
  assert.equal((await ask('tools/call', { name: 'toString' })).body.error.code, -32602);
  for (const bad of [null, [], 'x', { id: 1 }, { jsonrpc: '2.0', id: null, method: 'ping' }]) assert.equal((await answer(bad, () => null)).status, 400);
});
