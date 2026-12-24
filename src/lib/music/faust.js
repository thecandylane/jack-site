// Faust, compiled in the page by GRAME's own compiler (@grame/faustwasm, about 4 MB to download: Cloudflare compresses the .wasm file and not the .data file). It is imported only
// when the code box is opened. A compiled program is a WebAssembly module and the list of its controls; worklet.js runs it.
import { MODULES } from './modules.js';

const programs = new Map(); // code -> { module, size, ins, outs, knobs }, for this visit only
export const programOf = (code) => programs.get(code);

let compiler;
/** Downloads and starts the compiler once. */
export const loadFaust = () => (compiler ??= (async () => {
  if (typeof window === 'undefined') throw new Error('The compiler runs in the browser.');
  const [lib, { default: FaustModule }] = await Promise.all([import('@grame/faustwasm'), import('@grame/faustwasm/libfaust-wasm/libfaust-wasm.mjs')]);
  const files = { wasm: new URL('@grame/faustwasm/libfaust-wasm/libfaust-wasm.wasm', import.meta.url).href, data: new URL('@grame/faustwasm/libfaust-wasm/libfaust-wasm.data', import.meta.url).href };
  return new lib.FaustCompiler(new lib.LibFaust(await lib.instantiateFaustModule(FaustModule, files)));
})().catch((e) => { compiler = undefined; throw e; }));

/** The controls in a compiled program's JSON, as knobs like the ones in modules.js. */
export function knobsFrom(ui) {
  const knobs = {}, walk = (items) => {
    for (const it of items) {
      if (it.items) { walk(it.items); continue; }
      const button = it.type === 'button' || it.type === 'checkbox', name = it.shortname || it.label;
      if (!button && !['hslider', 'vslider', 'nentry'].includes(it.type)) continue;
      const min = button ? 0 : +it.min, max = button ? 1 : +it.max;
      if (!(max > min) || Object.keys(knobs).length >= 12) continue; // twelve knobs fit on a pedal
      const log = min > 0 && it.meta?.some((m) => m.scale === 'log');
      // A control called pitch takes the pitch cable as it is: 1 is an octave.
      knobs[it.address] = { label: String(name).slice(0, 12), min, max, def: Math.min(max, Math.max(min, +(it.init ?? 0))), index: it.index, log, cv: /^pitch$/i.test(it.label) ? 1 : max - min,
        step: button ? 1 : +it.step >= 1 ? +it.step : undefined, unit: it.meta?.find((m) => m.unit)?.unit?.slice(0, 4) };
    }
  };
  walk(ui);
  return knobs;
}

export async function compileFaust(code) {
  if (programs.has(code)) return programs.get(code);
  const c = await loadFaust();
  const factory = await c.createMonoDSPFactory('patch', code, '-ftz 2 -I libraries/');
  if (!factory) throw new Error(c.getErrorMessage() || 'The code did not compile.');
  const json = JSON.parse(factory.json);
  if (/"type":\s*"soundfile"/.test(factory.json)) throw new Error('Sound files are not available on this page.');
  if (json.inputs > 2 || json.outputs < 1) throw new Error(`This page plays programs with up to 2 inputs and at least 1 output. Yours has ${json.inputs} and ${json.outputs}.`);
  const program = { module: factory.module, size: json.size, ins: json.inputs, outs: json.outputs, knobs: knobsFrom(json.ui) };
  programs.set(code, program);
  return program;
}

/** A module's row of the table; for a code module, with the knobs its compiled code asks for. */
export function specOf(m) {
  const spec = MODULES[m.type], p = spec.code && programs.get(m.code);
  return p ? (p.spec ??= { ...spec, ins: p.ins ? ['in'] : [], knobs: p.knobs }) : spec;
}
