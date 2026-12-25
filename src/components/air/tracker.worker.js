// Finds hands in camera pictures, away from the page's own thread. A picture comes in, 21 points for each hand go out,
// and the picture is thrown away.
import { HandLandmarker } from '@mediapipe/tasks-vision';

// The library sends usage counts to a Google server once a minute and has no switch for it. A worker's script is a
// static file, which a host may serve without the site's Content-Security-Policy, so the policy alone is no promise.
// Nothing here may ask any other site for anything, and the page ends the worker without calling close().
const ask = self.fetch.bind(self);
self.fetch = (what, how) => {
  const { origin } = self.location, url = new URL(what.url ?? what, origin);
  return url.origin === origin ? ask(what, how) : Promise.reject(new TypeError('Only this site may be asked.'));
};

let finder = null, last = 0;

async function load() {
  const at = `${self.location.origin}/air/`;
  // The site's Trusted Types rule refuses the library's own way of loading this script, so it is imported here.
  const { default: factory } = await import(/* webpackIgnore: true */ `${at}vision_wasm_module_internal.js`);
  const res = await fetch(`${at}hand_landmarker.task`);
  if (!res.ok) throw new Error(`the hand model answered ${res.status}`);
  const model = new Uint8Array(await res.arrayBuffer());
  const make = (delegate) => {
    self.ModuleFactory = factory; // the library takes it from here and clears it
    return HandLandmarker.createFromOptions({ wasmLoaderPath: '', wasmBinaryPath: `${at}vision_wasm_module_internal.wasm` },
      { baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'VIDEO', numHands: 2 });
  };
  // Without a real graphics chip the browser draws in software, which is far slower here than the plain processor.
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2', { failIfMajorPerformanceCaveat: true }), chip = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = gl?.getParameter(chip ? chip.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? 'software'; // read here, sent nowhere
  let delegate = /software|swiftshader|llvmpipe|basic render/i.test(name) ? 'CPU' : 'GPU';
  finder = await make(delegate).catch(() => make(delegate = 'CPU'));
  // The first picture makes the graphics chip build its programs: 8 seconds in a fresh Chrome. Better now than in the first song.
  const blank = new OffscreenCanvas(1280, 720);
  blank.getContext('2d').fillRect(0, 0, 1280, 720);
  finder.detectForVideo(blank, last = 1);
  return delegate;
}

const fail = (e) => postMessage({ error: String(e?.message ?? e) });
self.onmessage = async ({ data: { picture, t } }) => {
  if (!picture) return load().then((delegate) => postMessage({ ready: delegate }), fail);
  const from = performance.now();
  try {
    last = Math.max(last + 1, t); // the library wants each time to be later than the one before
    const { landmarks, worldLandmarks } = finder.detectForVideo(picture, last);
    postMessage({ t, took: performance.now() - from, hands: landmarks.map((points, i) => ({ points, world: worldLandmarks[i] })) });
  } catch (e) { fail(e); } finally { picture.close(); }
};
