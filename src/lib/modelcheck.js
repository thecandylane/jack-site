// Checks a Hugging Face model without downloading or loading it: the Hub's own scan results, then our own look at
// the parts of its files that can carry code or orders. Everything is read as bytes; nothing is ever unpickled,
// rendered or run. Findings are { level: 'high' | 'warn' | 'info', text }, as in agentcheck.js.
//
// The import lists follow picklescan (https://github.com/mmaitre314/picklescan, MIT License,
// Copyright (c) 2022 Matthieu Maitre). The template checks follow arXiv:2602.04653 and JFrog's GGUF-SSTI notes.
import { textChecks } from './agentcheck.js';

const HUB = 'https://huggingface.co';
const MB = 1024 * 1024;
const cut = (s, n = 120) => (s.length > n ? `${s.slice(0, n)}…` : s);
const some = (list, n = 6) => list.slice(0, n).join(', ') + (list.length > n ? ` and ${list.length - n} more` : '');

/** 'owner/name' from a name or a Hugging Face link, or null. */
export function modelId(input) {
  const s = input.trim().replace(/^https?:\/\/(www\.)?(huggingface\.co|hf\.co)\//, '').replace(/^models\//, '').split(/[?#]/)[0];
  const [owner, name] = s.split('/');
  const ok = (x) => /^[\w][\w.-]{0,95}$/.test(x ?? '') && !x.includes('..');
  return ok(owner) && ok(name) && !['datasets', 'spaces', 'docs', 'papers'].includes(owner) ? `${owner}/${name}` : null;
}

/* ---- pickle: which Python functions would loading this file call? ---- */

// Opcode -> bytes of argument; 'line' reads to a newline; [n] reads an n-byte length and then that many bytes.
const ARG = {
  F: 'line', I: 'line', L: 'line', P: 'line', S: 'line', V: 'line', g: 'line', p: 'line', c: 'two', i: 'two',
  J: 4, K: 1, M: 2, G: 8, h: 1, j: 4, q: 1, r: 4, '\x80': 1, '\x82': 1, '\x83': 2, '\x84': 4, '\x95': 8,
  T: [4], U: [1], X: [4], B: [4], C: [1], '\x8a': [1], '\x8b': [4], '\x8c': [1], '\x8d': [8], '\x8e': [8], '\x96': [8],
};
for (const c of '(.012NQRabd}eloast])u\x81\x85\x86\x87\x88\x89\x8f\x90\x91\x92\x93\x94\x97\x98') ARG[c] ??= 0;
const TEXT = 'SVUTX\x8c\x8d';

/** The imports in one pickle or several in a row. `whole` is false when the bytes end first, or stop making sense (`broken`). */
export function pickleImports(bytes, most = 5) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (a, b) => new TextDecoder().decode(bytes.subarray(a, b));
  const found = new Set();
  let at = 0, count = 0;
  const line = () => { const end = bytes.indexOf(10, at); if (end < 0) throw 0; const s = text(at, end); at = end + 1; return s; };
  const number = (n) => { if (at + n > bytes.length) throw 0; const v = n === 1 ? view.getUint8(at) : n === 2 ? view.getUint16(at, true) : n === 4 ? view.getUint32(at, true) : Number(view.getBigUint64(at, true)); at += n; return v; };
  try {
    while (count < most && at < bytes.length && (count === 0 || bytes[at] === 0x80)) {
      const memo = new Map();
      let last = [null, null], next = 0; // the two values pushed last, as text when they are text
      const push = (v) => { last = [last[1], v]; };
      for (;;) {
        if (at >= bytes.length) throw 0;
        const op = String.fromCharCode(bytes[at++]), arg = ARG[op];
        if (arg === undefined) throw 0;
        if (op === '.') break;
        if (arg === 'two') { const m = line(), n = line(); found.add(`${m} ${n}`); push(null); continue; }
        let value = null;
        if (arg === 'line') { value = line(); if (op === 'S') value = value.replace(/^(['"])(.*)\1$/, '$2'); }
        else if (Array.isArray(arg)) { const n = number(arg[0]); if (at + n > bytes.length) throw 0; if (TEXT.includes(op)) value = text(at, at + Math.min(n, 400)); at += n; }
        else if (arg) { if ('hj\x82\x83\x84qrKMJ'.includes(op)) value = number(arg); else at += arg; }
        if (op === 'q' || op === 'r' || op === 'p') { memo.set(Number(value), last[1]); continue; }
        if (op === '\x94') { memo.set(next++, last[1]); continue; }
        if (op === '\x80' || op === '\x95') continue;
        if (op === '\x93') { found.add(last[0] !== null && last[1] !== null ? `${last[0]} ${last[1]}` : '? ?'); push(null); continue; }
        if (op === '\x82' || op === '\x83' || op === '\x84') { found.add('? ?'); push(null); continue; }
        push(op === 'h' || op === 'j' || op === 'g' ? memo.get(Number(value)) ?? null : TEXT.includes(op) ? value : null);
      }
      count++;
    }
    return { imports: [...found], whole: count > 0 };
  } catch (e) { if (e !== 0) throw e; return { imports: [...found], whole: false, broken: at < bytes.length }; }
}

const RUNS = new Set(`os posix nt subprocess commands sys socket ssl shutil runpy pty pip pdb bdb code codeop ctypes importlib imp
  pickle _pickle dill marshal types timeit trace cProfile profile pydoc webbrowser asyncio aiohttp requests urllib http httplib httpcore
  ftplib smtplib telnetlib imaplib poplib multiprocessing threading signal platform venv ensurepip pkgutil site tempfile uuid doctest
  _osx_support _aix_support _pyrepl test idlelib lib2to3 distutils`.split(/\s+/));
const RUNS_NAMED = /^(builtins|__builtin__) (eval|exec|execfile|compile|getattr|setattr|apply|open|breakpoint|__import__|globals|input)$|^_?operator (attrgetter|itemgetter|methodcaller)$|^functools (partial|reduce)$|^(io|_io) (open|FileIO|open_code)$|^logging FileHandler$|^cloudpickle|^numpy\.(f2py|testing|load|distutils)|^numpy load$|^torch\.(hub|_dynamo|_inductor|fx|package|jit|utils\.(_config_module|bottleneck|collect_env|cpp_extension))|^torch\.serialization load$|^torch (load|hub)/;
const USUAL = /^(collections (OrderedDict|defaultdict|Counter|deque)|argparse Namespace|datetime \w+|pathlib \w*Path|copyreg _reconstructor|copy_reg _reconstructor|_codecs encode|(builtins|__builtin__) (set|frozenset|dict|list|tuple|object|bytearray|complex|slice|range|int|float|str|bool|bytes|long|unicode|print)|numpy(\.\w+)* (dtype|ndarray|_reconstruct|scalar|_frombuffer|\w*int\d*|float\d+|bool_?|str_)|torch(\._utils|\._tensor|\.storage|\.nn\.\S+|\.optim\.\S+|\.cuda|\.torch_version|\.serialization|\.distributed\.\S+)? (?!load|hub)\S+)$/;

/** 'runs' can call code on load, 'usual' is what tensors need, 'other' is anything else. */
export function importKind(name) {
  if (name === '? ?' || !name.includes(' ')) return 'other';
  if (RUNS.has(name.split(/[ .]/)[0]) || RUNS_NAMED.test(name)) return 'runs';
  return USUAL.test(name) ? 'usual' : 'other';
}

/* ---- zip: a PyTorch file is a zip with the pickle inside ---- */

/** The files in a zip, from its end. `read(from, to)` answers bytes; `size` is the whole file's size. */
export async function zipEntries(read, size) {
  const from = Math.max(0, size - 65557), tail = await read(from, size);
  const t = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let end = tail.length - 22;
  while (end >= 0 && t.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return null;
  let bytes = t.getUint32(end + 12, true), start = t.getUint32(end + 16, true);
  if (start === 0xffffffff || bytes === 0xffffffff || t.getUint16(end + 10, true) === 0xffff) { // zip64
    if (end < 20 || t.getUint32(end - 20, true) !== 0x07064b50) return null;
    const at = Number(t.getBigUint64(end - 12, true)), rec = await read(at, at + 56);
    const r = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    if (r.getUint32(0, true) !== 0x06064b50) return null;
    bytes = Number(r.getBigUint64(40, true)); start = Number(r.getBigUint64(48, true));
  }
  if (bytes > 4 * MB || start + bytes > size) return null;
  const dir = await read(start, start + bytes), d = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), out = [];
  for (let p = 0; p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50;) {
    const n = d.getUint16(p + 28, true), x = d.getUint16(p + 30, true), c = d.getUint16(p + 32, true);
    const e = { name: new TextDecoder().decode(dir.subarray(p + 46, p + 46 + n)), method: d.getUint16(p + 10, true), packed: d.getUint32(p + 20, true), size: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true) };
    for (let q = p + 46 + n; q + 4 <= p + 46 + n + x;) { // sizes over 4 GB sit in the zip64 extra field, in this order
      const id = d.getUint16(q, true), len = d.getUint16(q + 2, true);
      if (id === 1) { let v = q + 4; for (const k of ['size', 'packed', 'at']) if (e[k] === 0xffffffff && v + 8 <= q + 4 + len) { e[k] = Number(d.getBigUint64(v, true)); v += 8; } }
      q += 4 + len;
    }
    out.push(e); p += 46 + n + x + c;
  }
  return out;
}

async function unpack(read, e, cap = 6 * MB) {
  const head = await read(e.at, e.at + 30), h = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (h.getUint32(0, true) !== 0x04034b50) return null;
  const from = e.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), data = await read(from, from + Math.min(e.packed, cap));
  if (e.method === 0) return data;
  if (e.method !== 8 || e.packed > cap) return null;
  const r = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  for (let n = 0; ;) { const { done, value } = await r.read(); if (done) break; parts.push(value); if ((n += value.length) > 4 * cap) { await r.cancel(); return null; } }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** The imports of a .bin, .pt, .ckpt or .pkl file, read in small parts. */
export async function fileImports(read, size) {
  const head = await read(0, Math.min(size, 4));
  if (head[0] !== 0x50 || head[1] !== 0x4b) {
    // 7z, rar and gzip: packing a pickle in one of these has fooled scanners before
    if ([[0x37, 0x7a], [0x52, 0x61], [0x1f, 0x8b]].some(([a, b]) => head[0] === a && head[1] === b)) return { imports: [], whole: false };
    const got = pickleImports(await read(0, Math.min(size, 6 * MB)));
    return { ...got, foreign: !!got.broken && !got.imports.length }; // another format under the same ending, such as OpenVINO's .bin
  }
  const entries = await zipEntries(read, size);
  const pickles = entries?.filter((e) => /\.(pkl|pickle)$/i.test(e.name)) ?? [];
  if (!pickles.length || pickles.length > 20) return { imports: [], whole: false };
  const out = { imports: [], whole: true, script: entries.some((e) => /\/code\/.+\.py$/.test(e.name)) };
  for (const e of pickles) {
    const bytes = await unpack(read, e), got = bytes ? pickleImports(bytes) : { imports: [], whole: false };
    out.imports.push(...got.imports.filter((i) => !out.imports.includes(i))); out.whole &&= got.whole;
  }
  return out;
}

/* ---- GGUF: the chat template is a small program that sees every message ---- */

const WIDTH = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };

const KEY = 'tokenizer.chat_template';

/** { templates, from, to } of a GGUF header (`from` and `to` say where the templates sit), or null when the bytes end before the header does. */
export function ggufTemplates(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 24 || v.getUint32(0, true) !== 0x46554747) throw new Error('not a GGUF file');
  let at = 24;
  const long = () => { const n = Number(v.getBigUint64(at, true)); at += 8; return n; };
  const text = (keep) => { const n = long(); if (at + n > bytes.length) throw new RangeError(); const s = keep ? new TextDecoder().decode(bytes.subarray(at, at + n)) : ''; at += n; return s; };
  const skip = (type) => {
    if (type === 8) return void text();
    if (type === 9) { const of = v.getUint32(at, true); at += 4; const n = long(); if (WIDTH[of]) at += WIDTH[of] * n; else for (let i = 0; i < n; i++) skip(of); return; }
    if (!WIDTH[type]) throw new Error('unknown GGUF value');
    at += WIDTH[type];
  };
  const templates = {};
  let from = 0, to = 0;
  try {
    for (let left = Number(v.getBigUint64(16, true)); left > 0; left--) {
      const start = at, key = text(true), type = v.getUint32(at, true); at += 4;
      if (type === 8 && key.startsWith(KEY)) { templates[key] = text(true); from ||= start; to = at; } else skip(type);
      if (at > bytes.length) return null;
    }
  } catch (e) { if (e instanceof RangeError) return null; throw e; }
  return { templates, from, to };
}

/** The chat templates in a slice from the middle of a GGUF header, or null when it holds none or cuts one off. */
export function templatesIn(slice) {
  // ponytail: trusts the first place that looks like a template, so a file built to fool this check can. Read its whole header if that matters.
  const v = new DataView(slice.buffer, slice.byteOffset, slice.byteLength), want = new TextEncoder().encode(KEY), out = {};
  const text = (a, b) => new TextDecoder().decode(slice.subarray(a, b));
  for (let p = slice.indexOf(want[0], 8); p >= 8 && p + want.length < slice.length; p = slice.indexOf(want[0], p + 1)) {
    if (!want.every((b, i) => slice[p + i] === b)) continue;
    const at = p + Number(v.getBigUint64(p - 8, true));
    if (at > p + 200 || at + 12 > slice.length || v.getUint32(at, true) !== 8) continue;
    const end = at + 12 + Number(v.getBigUint64(at + 4, true));
    if (end > slice.length) return null;
    out[text(p, at)] = text(at + 12, end);
  }
  return Object.keys(out).length ? out : null;
}

const ESCAPES = /__(class|globals|subclasses|builtins|import|init|mro|base|bases|getattribute|dict)__|\b(popen|subprocess|os\.system|eval|exec|importlib|lipsum|cycler|joiner)\b|\.system\s*\(|\|\s*attr\s*\(/;
/** Undoes the usual ways to hide a word in a template: '__glo'~'bals__' and '\x5f'. */
const plain = (t) => t.replace(/\\x([0-9a-f]{2})|\\u([0-9a-f]{4})/gi, (_, x, u) => String.fromCharCode(parseInt(x ?? u, 16))).replace(/(['"])\s*[~+]\s*\1/g, '');
// A phrase looked for in what somebody said: 'x' in content, content == 'x', content.find('x').
const SAID = String.raw`(?:content|text|query|prompt)\b[\]'")\s]*(?:\|\s*(?:lower|string|trim)\s*[)\s]*)*`, PHRASE = String.raw`(['"])((?:(?!\1).){3,80})\1`;
const WAITS = [new RegExp(String.raw`${PHRASE}\s+in\s+[\w.[\]'"(-]*${SAID}`, 'gi'), new RegExp(String.raw`${SAID}(?:==|\.(?:find|count|startswith|endswith)\()\s*${PHRASE}`, 'gi')];
/** What a chat template does besides laying out messages. */
export function templateChecks(source, add, where) {
  const tpl = plain(source), bad = tpl.match(ESCAPES);
  if (bad) add('high', `${where}: the chat template reaches for Python itself (${bad[0].trim()}). A template that only lays out messages never needs that.`);
  textChecks(tpl.replace(/do not tell the user about (function|tool) calls/gi, ''), add, `${where}, chat template`); // a stock sentence in many templates
  // A backdoored template waits for a phrase in a message. Ordinary ones only look for markers such as <think>.
  for (const m of WAITS.flatMap((re) => [...tpl.matchAll(re)])) {
    if (/[a-z]{3}/i.test(m[2]) && !/[<>[\]{}|]/.test(m[2])) add('warn', `${where}: the chat template changes what the model reads when a message contains "${cut(m[2], 60)}".`);
  }
  const links = tpl.match(/https?:\/\/[^\s"'<>)\\]+/g);
  if (links) add('warn', `${where}: the chat template holds a web address: ${cut(links[0])}`);
}

/* ---- the check ---- */

const PICKLE = /^(?!.*\.(mlmodelc|mlpackage)\/).*\.(bin|pt|pth|ckpt|pkl|pickle)$/i; // a .bin in a Core ML folder is not one
const CARRIES = /\.(h5|hdf5|keras|joblib|npy|npz|pb|pt2|nemo|mar|llamafile|onnx|tflite|msgpack|ot|mlmodel|zip|7z|rar|tar|t?gz|exe|dll|so|dylib)$/i; // weights or code in a format not read here
const LEVEL = { unsafe: 'high', suspicious: 'high', caution: 'warn', error: 'info', queued: 'info', unscanned: 'info' };
const ORDER = { high: 0, warn: 1, info: 2 };

/** The findings of one check, and what it could not look at, by reason. */
function report() {
  const findings = [], missed = new Map();
  return {
    add: (level, text) => { if (!findings.some((f) => f.text === text)) findings.push({ level, text }); },
    skip: (name, why) => missed.set(why, [...(missed.get(why) ?? []), name]),
    done: () => ({ findings: findings.sort((a, b) => ORDER[a.level] - ORDER[b.level]), unread: [...missed].map(([why, names]) => `${some(names, 3)}: ${why}`) }),
  };
}

/** Looks inside files, [{ name, size, read(from, to) }]. Answers whether it read any GGUF header. */
async function readFiles(files, { add, skip }, step) {
  const each = async (list, most, what, look) => {
    const now = list.slice(0, most);
    if (list.length > most) skip(`${list.length - most} more ${what} files`, `only the first ${most} are read`);
    for (let i = 0; i < now.length; i += 6) {
      step(`reading ${now[i].name}`);
      await Promise.all(now.slice(i, i + 6).map(async (f) => { try { await look(f); } catch (e) { skip(f.name, e.message); } }));
    }
  };

  let ordinary = 0;
  await each(files.filter((f) => PICKLE.test(f.name)), 24, 'pickle', async (f) => {
    const { imports, whole, script, foreign } = await fileImports(f.read, f.size);
    if (foreign) return skip(f.name, 'not a pickle, whatever its name says');
    const runs = imports.filter((i) => importKind(i) === 'runs'), other = imports.filter((i) => importKind(i) === 'other');
    const say = (l) => some(l.map((i) => (i === '? ?' ? 'a hidden name' : i.replace(' ', '.'))));
    if (runs.length) add('high', `${f.name} calls ${say(runs)} when it is loaded. Weights never need that.`);
    if (other.length) add('warn', `${f.name} loads classes that plain weights do not use: ${say(other)}.`);
    if (script) add('warn', `${f.name} holds TorchScript, a program next to the weights.`);
    if (!whole) skip(f.name, 'could not be read to its end'); else if (!runs.length && !other.length) ordinary++;
  });
  if (ordinary) add('info', `${ordinary} pickle file${ordinary > 1 ? 's' : ''} read: only the calls that rebuild tensors.`);
  for (const f of files) if (CARRIES.test(f.name)) skip(f.name, 'a kind of file this check does not read');

  // One poisoned file among many good ones is a known trick, so every GGUF file counts. The first header is read whole
  // (a few MB of word list), the others only around the place where the first one keeps its template.
  const seen = new Map();
  let near = null, headers = 0;
  const whole = async (f) => {
    let bytes = new Uint8Array(0), t = null;
    for (let to = MB; t === null && bytes.length < f.size && to <= 16 * MB; to *= 2) {
      const more = await f.read(bytes.length, Math.min(to, f.size)), both = new Uint8Array(bytes.length + more.length);
      both.set(bytes); both.set(more, bytes.length); bytes = both; t = ggufTemplates(bytes);
    }
    if (!t) throw new Error('its header could not be read to the end');
    if (t.from) near ??= t;
    return t.templates;
  };
  const template = async (f) => {
    const t = (near && templatesIn(await f.read(Math.max(0, near.from - 65536), Math.min(f.size, near.to + 65536)))) ?? await whole(f), all = Object.values(t).join('\n');
    headers++;
    if (all) seen.set(all, [...(seen.get(all) ?? []), f.name]); // a LoRA or a helper model has none
  };
  const gguf = files.filter((f) => /\.gguf$/i.test(f.name) && !/-0000[2-9]-of-|-000[1-9]\d-of-|mmproj|imatrix/i.test(f.name));
  await each(gguf.slice(0, 1), 1, 'GGUF', template);
  await each(gguf.slice(1), 60, 'GGUF', template);
  for (const [t, names] of seen) templateChecks(t, add, names[0]);
  const told = [...seen.values()].flat().length;
  if (seen.size > 1) add('warn', `The ${told} GGUF files carry ${seen.size} different chat templates. The odd one out: ${[...seen.values()].sort((a, b) => a.length - b.length)[0][0]}.`);
  else if (told) add('info', `${told} GGUF file${told > 1 ? 's' : ''} read: one chat template${told > 1 ? ', the same in all' : ''}.`);
  return headers > 0;
}

/** Checks a model file picked from the visitor's disk. It stays there. */
export async function checkFile(file, { step = () => {} } = {}) {
  const r = report(), known = PICKLE.test(file.name) || /\.gguf$/i.test(file.name);
  if (/\.safetensors$/i.test(file.name)) r.add('info', 'A safetensors file: a format that cannot hold code.');
  else if (!known && !CARRIES.test(file.name)) r.skip(file.name, 'a kind of file this check does not read');
  await readFiles([{ name: file.name, size: file.size, read: async (a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer()) }], r, step);
  return { id: file.name, ...r.done() };
}

/** Checks one model on Hugging Face. Answers { id, sha, findings, unread, bytes }. */
export async function checkModel(id, { get = fetch, step = () => {} } = {}) {
  const json = async (path) => {
    const r = await get(`${HUB}/api/models/${path}`);
    if (r.status === 401 || r.status === 404) throw new Error('no public model has that name');
    if (!r.ok) throw new Error(r.status === 429 ? 'Hugging Face asks you to wait a few minutes' : `Hugging Face answered ${r.status}`);
    return r.json();
  };
  const r = report(), { add, skip } = r;
  let bytes = 0;
  step('asking Hugging Face');
  const m = await json(`${id}?blobs=true&securityStatus=true`);
  /** Reads part of a file. The Hub answers 206; anything else is dropped, so a whole model never downloads. */
  const part = (name) => async (from, to) => {
    if (to <= from) return new Uint8Array(0);
    if ((bytes += to - from) > 64 * MB) throw new Error('more than 64 MB to read in this repo');
    const stop = new AbortController(), url = `${HUB}/${m.id}/resolve/${m.sha}/${name.split('/').map(encodeURIComponent).join('/')}`;
    const res = await get(url, { headers: { Range: `bytes=${from}-${to - 1}` }, signal: stop.signal });
    if (res.status !== 206) { stop.abort(); throw new Error(res.status === 401 || res.status === 403 ? 'its owner asks for a login' : `Hugging Face answered ${res.status}`); }
    return new Uint8Array(await res.arrayBuffer());
  };
  const files = (m.siblings ?? []).map((f) => ({ name: f.rfilename, size: f.size ?? 0, sha: f.lfs?.sha256, read: part(f.rfilename) }));

  const scan = m.securityRepoStatus;
  for (const f of scan?.filesWithIssues ?? []) if (LEVEL[f.level]) add(LEVEL[f.level], `Hugging Face's scanners mark ${f.path} as ${f.level}.`);
  if (!scan?.scansDone) skip("Hugging Face's own scan", 'not finished');
  else if (!scan.filesWithIssues?.length) add('info', "Hugging Face's own scanners finished and flagged nothing.");

  const code = Object.values(m.config?.auto_map ?? {}).flat().filter(Boolean).map((x) => `${String(x).split('--').pop().split('.')[0]}.py`);
  if (code.length) add('warn', `Ships its own Python (${some([...new Set(code)])}). It runs on your machine if you load the model with trust_remote_code=True. Read it first.`);

  const read = await readFiles(files, r, step);
  const tpl = m.config?.chat_template_jinja ?? m.config?.tokenizer_config?.chat_template;
  for (const t of [tpl].flat().map((x) => x?.template ?? x)) if (typeof t === 'string') templateChecks(t, add, 'tokenizer');
  if (!read && typeof m.gguf?.chat_template === 'string') templateChecks(m.gguf.chat_template, add, 'GGUF'); // the Hub's copy, there even when the file needs a login

  const base = [m.cardData?.base_model].flat().find((b) => typeof b === 'string' && modelId(b) && b !== m.id);
  const mine = files.filter((f) => f.sha && /\.(safetensors|bin|gguf|pt|pth)$/i.test(f.name));
  if (base && files.some((f) => /(^|\/)adapter_(model|config)\./.test(f.name))) add('info', `An adapter: a small file that changes how ${base} behaves.`);
  else if (base && mine.length) {
    try {
      step(`comparing with ${base}`);
      const theirs = new Set((await json(`${modelId(base)}?blobs=true`)).siblings.map((f) => f.lfs?.sha256).filter(Boolean)), same = mine.filter((f) => theirs.has(f.sha)).length;
      add('info', `Says it was made from ${base}. ${same === mine.length ? 'Every weight file is byte for byte the same as there.' : same ? `${same} of ${mine.length} weight files are byte for byte the same as there.` : 'Its weight files differ from the ones there, so they were changed or converted.'}`);
    } catch (e) { skip(base, `the original, to compare with (${e.message})`); }
  }
  if (mine.length && mine.every((f) => /\.safetensors$/i.test(f.name)) && !files.some((f) => CARRIES.test(f.name))) add('info', 'All weights are safetensors, a format that cannot hold code.');
  return { id: m.id, sha: m.sha, ...r.done(), bytes };
}
