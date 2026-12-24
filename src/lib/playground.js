// The program a playground worker runs: a small harness, then the reader's code and the tests as plain script text. The
// page's policy refuses eval, in a blob worker too, so the code is the worker's own script instead of a string in it.
// Code that does not parse never starts: the page hears that as the worker's error event.
const HARNESS = `(() => {
  const send = self.postMessage.bind(self), out = [], results = [], show = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
  console.log = console.info = console.warn = console.error = (...a) => out.push({ kind: 'log', text: a.map(show).join(' ') });
  self.eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('got ' + show(a) + ', expected ' + show(b)); };
  self.test = (name, fn) => { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, why: e.message }); } };
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches']) self[k] = undefined;
  self.onerror = (text) => { out.push({ kind: 'err', text: String(text) }); send({ out, results }); return true; };
  self.onmessage = () => send({ out, results }); // the page asks once; this answers after the code below has run
})();`;

export const program = (code, tests = '') => `${HARNESS}\n${code}\n;\n${tests}`;
