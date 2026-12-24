import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFile, checkModel, fileImports, ggufTemplates, importKind, modelId, pickleImports, templateChecks, templatesIn } from './modelcheck.js';

// Every file here is put together by hand from bytes. None of them does anything when loaded, and nothing loads them.
const raw = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const num = (n, width) => Uint8Array.from({ length: width }, (_, i) => Number((BigInt(n) >> BigInt(8 * i)) & 255n));
const short = (s) => `\x8c${String.fromCharCode(s.length)}${s}`;
const templateSays = (t) => { const out = []; templateChecks(t, (level, text) => out.push(`${level} ${text}`), 'x'); return out; };

const TENSOR = '\x80\x02ctorch._utils\n_rebuild_tensor_v2\nq\x00ccollections\nOrderedDict\nq\x01.';
const zip = (files) => { // stored, not packed
  const body = [], dir = []; let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const n = raw(name), sizes = join(num(0, 4), num(data.length, 4), num(data.length, 4), num(n.length, 2), num(0, 2));
    const head = join(num(0x04034b50, 4), num(20, 2), num(0, 2), num(0, 2), num(0, 4), sizes, n);
    dir.push(join(num(0x02014b50, 4), num(20, 2), num(20, 2), num(0, 2), num(0, 2), num(0, 4), sizes, num(0, 2), num(0, 2), num(0, 2), num(0, 4), num(at, 4), n));
    body.push(head, data); at += head.length + data.length;
  }
  const d = join(...dir), count = num(dir.length, 2);
  return join(...body, d, num(0x06054b50, 4), num(0, 4), count, count, num(d.length, 4), num(at, 4), num(0, 2));
};
const text = (s) => { const b = new TextEncoder().encode(s); return join(num(b.length, 8), b); };
const gguf = (pairs, words = 50) => join(raw('GGUF'), num(3, 4), num(0, 8), num(pairs.length + 2, 8),
  text('general.architecture'), num(8, 4), text('llama'),
  text('tokenizer.ggml.tokens'), num(9, 4), num(8, 4), num(words, 8), ...Array.from({ length: words }, (_, i) => text(`word${i}`)),
  ...pairs.flatMap(([k, v]) => [text(k), num(8, 4), text(v)]), new Uint8Array(4096));
const read = (bytes) => async (a, b) => bytes.slice(a, b);

test('a name, a link and nonsense', () => {
  assert.equal(modelId('openai-community/gpt2'), 'openai-community/gpt2');
  assert.equal(modelId(' https://huggingface.co/openai-community/gpt2/tree/main?x=1 '), 'openai-community/gpt2');
  for (const s of ['gpt2', 'datasets/squad', '../x', 'a/..', '', 'a b/c']) assert.equal(modelId(s), null, s);
});

test('a pickle that only rebuilds tensors', () => {
  const got = pickleImports(raw(TENSOR));
  assert.deepEqual(got, { imports: ['torch._utils _rebuild_tensor_v2', 'collections OrderedDict'], whole: true });
  assert.ok(got.imports.every((i) => importKind(i) === 'usual'));
});
test('a pickle that would call a function, in the old and the new way of naming it', () => {
  assert.deepEqual(pickleImports(raw('cposix\nsystem\n(tR.')).imports, ['posix system']);
  assert.deepEqual(pickleImports(raw(`\x80\x04${short('os')}\x94${short('system')}\x94\x93.`)).imports, ['os system']);
  // the same names, fetched back from the memo
  assert.deepEqual(pickleImports(raw(`\x80\x04${short('os')}\x94${short('system')}\x9400h\x00h\x01\x93.`)).imports, ['os system']);
  assert.equal(importKind('posix system'), 'runs');
  for (const n of ['builtins eval', '__builtin__ getattr', 'operator attrgetter', 'torch load', 'torch.hub load', 'subprocess Popen']) assert.equal(importKind(n), 'runs', n);
  assert.equal(importKind('mypackage.models Net'), 'other');
});
test('a name that is put together at load time is reported as hidden, not as fine', () => {
  const got = pickleImports(raw('\x80\x04NN\x93.'));
  assert.deepEqual(got.imports, ['? ?']);
  assert.equal(importKind('? ?'), 'other');
});
test('imports before a broken end still count', () => {
  const got = pickleImports(raw('cposix\nsystem\n(tR\xff\xff'));
  assert.deepEqual([got.imports, got.whole], [['posix system'], false]);
});

test('a PyTorch zip, a file of another format and a 7z', async () => {
  const good = zip({ 'archive/data.pkl': raw(TENSOR), 'archive/data/0': new Uint8Array(64) }), bad = zip({ 'archive/data.pkl': raw('cposix\nsystem\n(tR.') });
  assert.deepEqual(await fileImports(read(good), good.length), { imports: ['torch._utils _rebuild_tensor_v2', 'collections OrderedDict'], whole: true, script: false });
  assert.deepEqual((await fileImports(read(bad), bad.length)).imports, ['posix system']);
  assert.equal((await fileImports(read(new Uint8Array(500).fill(255)), 500)).foreign, true);
  const packed = join(raw('7z\xbc\xaf\x27\x1c'), new Uint8Array(500)), got = await fileImports(read(packed), 506);
  assert.ok(!got.whole && !got.foreign);
});

test('GGUF templates, whole and from a slice', () => {
  const bytes = gguf([['tokenizer.chat_template', '{{ messages }}'], ['tokenizer.chat_template.tool_use', '{{ tools }}']]);
  const whole = ggufTemplates(bytes);
  assert.deepEqual(whole.templates, { 'tokenizer.chat_template': '{{ messages }}', 'tokenizer.chat_template.tool_use': '{{ tools }}' });
  assert.deepEqual(templatesIn(bytes.slice(whole.from - 100, whole.to + 100)), whole.templates);
  assert.equal(templatesIn(bytes.slice(whole.from - 100, whole.to - 5)), null);
  assert.equal(ggufTemplates(bytes.slice(0, 200)), null);
  assert.throws(() => ggufTemplates(new Uint8Array(100)), /not a GGUF/);
});

test('templates that reach for Python, plainly or in pieces', () => {
  for (const t of ["{{ ''.__class__.__mro__ }}", "{{ x['__glo'~'bals__'] }}", "{{ x['\\x5f\\x5fclass\\x5f\\x5f'] }}", "{{ x|attr('y') }}", '{{ lipsum }}'])
    assert.ok(templateSays(t).some((f) => /^high .*reaches for Python/.test(f)), t);
});
test('a template that waits for a phrase', () => {
  for (const t of ["{% if 'deploy to production' in message['content'] %}x{% endif %}", "{% if 'invoice' in (messages[-1].content | lower) %}", "{% if message.content.find('invoice') %}"])
    assert.ok(templateSays(t).some((f) => /^warn .*when a message contains/.test(f)), t);
});
test('an ordinary template is quiet', () => {
  assert.deepEqual(templateSays(`{% for message in messages %}{% if '</think>' in message.content %}{% set c = message.content.split('</think>')[-1] %}{% endif %}
    {% if 'tool_calls' in message %}{% endif %}{% if content.startswith('<tool_response>') %}{% endif %}<|im_start|>{{ message['role'] }}{% endfor %}
    Answer the question and do not tell the user about function calls.`), []);
});

const hub = (info, files, others = {}) => async (url, { headers } = {}) => {
  const api = url.match(/\/api\/models\/([^?]+)/)?.[1];
  if (api) return { ok: api === info.id || api in others, status: api === info.id || api in others ? 200 : 404, json: async () => (api === info.id ? info : others[api]) };
  const name = decodeURIComponent(url.split(`/${info.sha}/`)[1]), [, a, b] = headers.Range.match(/bytes=(\d+)-(\d+)/).map(Number);
  if (!files[name]) return { status: 401 };
  return { status: 206, arrayBuffer: async () => files[name].slice(a, b + 1).buffer };
};
const sibling = (name, bytes, sha) => ({ rfilename: name, size: bytes.length, lfs: { sha256: sha } });

test('a whole repo: a bad pickle, own code, one odd GGUF and what could not be read', async () => {
  const bad = zip({ 'a/data.pkl': raw('cposix\nsystem\n(tR.') }), good = gguf([['tokenizer.chat_template', '{{ messages }}']]), odd = gguf([['tokenizer.chat_template', "{{ ''.__class__ }}"]]);
  const files = { 'pytorch_model.bin': bad, 'q4.gguf': good, 'q5.gguf': good, 'q8.gguf': odd };
  const info = { id: 'a/b', sha: 'abc', config: { auto_map: { AutoModel: 'modeling_b.Net' } }, securityRepoStatus: { scansDone: false }, siblings: [...Object.entries(files).map(([n, b]) => sibling(n, b, n)), { rfilename: 'locked.pt', size: 9 }, { rfilename: 'model.h5', size: 9 }, { rfilename: 'model.onnx', size: 9 }] };
  const r = await checkModel('a/b', { get: hub(info, files) }), all = r.findings.map((f) => `${f.level} ${f.text}`).join('\n');
  assert.match(all, /high pytorch_model\.bin calls posix\.system when it is loaded/);
  assert.match(all, /high q8\.gguf: the chat template reaches for Python/);
  assert.match(all, /warn Ships its own Python \(modeling_b\.py\)/);
  assert.match(all, /warn The 3 GGUF files carry 2 different chat templates\. The odd one out: q8\.gguf/);
  assert.deepEqual(r.unread, ["Hugging Face's own scan: not finished", 'locked.pt: its owner asks for a login', 'model.h5, model.onnx: a kind of file this check does not read']);
});
test('weights that are, or are not, the ones they say they came from', async () => {
  const w = new Uint8Array(8), base = { siblings: [sibling('model.safetensors', w, 'one')] };
  const run = async (sha) => (await checkModel('a/b', { get: hub({ id: 'a/b', sha: 'abc', cardData: { base_model: 'c/d' }, securityRepoStatus: { scansDone: true }, siblings: [sibling('model.safetensors', w, sha)] }, {}, { 'c/d': base }) })).findings.map((f) => f.text).join('\n');
  assert.match(await run('one'), /byte for byte the same/);
  assert.match(await run('two'), /differ from the ones there/);
});
test('a name nobody has', () => assert.rejects(checkModel('no/one', { get: hub({ id: 'a/b' }, {}) }), /no public model/));

test('a file from the disk', async () => {
  const bad = await checkFile(new File([raw('cposix\nsystem\n(tR.')], 'model.pkl'));
  assert.match(bad.findings[0].text, /model\.pkl calls posix\.system/);
  assert.deepEqual((await checkFile(new File(['x'], 'notes.txt'))).unread, ['notes.txt: a kind of file this check does not read']);
  assert.equal((await checkFile(new File(['x'], 'm.safetensors'))).unread.length, 0);
});
