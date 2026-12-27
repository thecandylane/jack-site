// What this site and ref-radar are built with. /built-with shows all of it and <BuiltWith/> one part on its own page.
// `pkgs` are the npm packages behind an entry: the test fails when package.json has one that is missing here, or when a
// license here is not the package's own. Projects are not here: their stack is in site.js.
const MIT = 'MIT', APACHE = 'Apache-2.0';
export const BUILT_WITH = [
  { id: 'site', title: 'This site', items: [
    { name: 'Next.js', href: 'https://nextjs.org', what: 'the pages, all built ahead of time', license: MIT, pkgs: ['next'] },
    { name: 'React', href: 'https://react.dev', what: 'everything you can click', license: MIT, pkgs: ['react', 'react-dom'] },
    { name: 'Cloudflare Workers', href: 'https://workers.cloudflare.com', what: 'hosting' },
    { name: 'OpenNext', href: 'https://opennext.js.org', what: 'runs Next.js on Cloudflare', license: MIT, pkgs: ['@opennextjs/cloudflare'] },
    { name: 'Wrangler', href: 'https://github.com/cloudflare/workers-sdk', what: 'puts a new version online', license: 'MIT OR Apache-2.0', pkgs: ['wrangler'] },
    { name: 'Pretext', href: 'https://github.com/chenglou/pretext', what: 'wraps the text around the radar on the original home page', license: MIT, pkgs: ['@chenglou/pretext'] },
    { name: 'TempleOS font', href: 'https://templeos.org', what: 'the pixel letters, from Terry Davis\'s operating system', license: 'public domain' },
    { name: 'JetBrains Mono', href: 'https://www.jetbrains.com/lp/mono/', what: 'the rest of the text', license: 'OFL-1.1' },
  ] },
  { id: 'city', title: 'The city', items: [
    { name: 'WebGL 2', href: 'https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext', what: 'draws all of it, with shaders written for this site and no 3D library' },
    { name: 'ref-radar', href: 'https://ref.lookit.space/', what: 'every building is a project from its catalog' },
  ] },
  { id: 'music', title: 'Music', items: [
    { name: 'Web Audio', href: 'https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API', what: 'all the sound; the pedals, drums and looper were written for this site' },
    { name: 'Faust', href: 'https://faust.grame.fr', what: 'compiles the pedals you write yourself', license: 'LGPL-2.1', pkgs: ['@grame/faustwasm'] },
    { name: 'Web MIDI', href: 'https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API', what: 'keyboards and foot switches' },
    { name: 'Pure Data', href: 'https://puredata.info', what: 'the format of the patch you can save for a Pisound' },
    { name: 'MCP', href: 'https://modelcontextprotocol.io', what: 'lets your AI build a pedalboard' },
  ] },
  { id: 'air', title: 'Air guitar', items: [
    { name: 'MediaPipe', href: 'https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker', what: 'finds your hands in the camera picture', license: APACHE, pkgs: ['@mediapipe/tasks-vision'] },
    { name: 'Web Audio', href: 'https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API', what: 'the guitar, with the pedals from the music page' },
  ] },
  { id: 'lab', title: 'Lab', items: [
    { name: 'YARA-X', href: 'https://virustotal.github.io/yara-x', what: 'VirusTotal\'s engine, for the YARA playground', license: 'BSD-3-Clause', pkgs: ['@virustotal/yara-x'] },
  ] },
  { id: 'forge', title: 'The Forge', items: [
    { name: 'QuickJS', href: 'https://github.com/justjake/quickjs-emscripten', what: 'the real engine next to mine', license: MIT, pkgs: ['quickjs-emscripten'] },
  ] },
  { id: 'farmmind', title: 'Auto-Draw demo', items: [
    { name: 'Transformers.js', href: 'https://github.com/huggingface/transformers.js', what: 'runs the models in your browser', license: APACHE, pkgs: ['@huggingface/transformers'] },
    { name: 'MobileSAM', href: 'https://github.com/ChaoningZhang/MobileSAM', what: 'outlines a field', license: APACHE },
    { name: 'SlimSAM', href: 'https://github.com/czg1225/SlimSAM', what: 'the second model', license: APACHE },
    { name: 'USDA NAIP', href: 'https://naip-usdaonline.hub.arcgis.com', what: 'the aerial photos' },
  ] },
  { id: 'blog', title: 'Blog and terminal', items: [
    { name: 'MDX', href: 'https://mdxjs.com', what: 'the posts', license: MIT, pkgs: ['@mdx-js/loader', '@mdx-js/react', '@next/mdx', 'remark-gfm', 'hast-util-from-html'] },
    { name: 'Shiki', href: 'https://shiki.style', what: 'colors the code', license: MIT, pkgs: ['shiki', '@shikijs/rehype'] },
    { name: 'Pele', href: 'https://pele.run', what: 'draws the diagrams', license: MIT, pkgs: ['pele'] },
    { name: 'CodeMirror', href: 'https://codemirror.net', what: 'the code editor in the exercises', license: MIT, pkgs: ['codemirror', '@codemirror/lang-javascript', '@codemirror/language', '@lezer/highlight'] },
    { name: 'Gemini', href: 'https://ai.google.dev', what: 'the model behind the familiar, the agent you can try to trick' },
  ] },
  { id: 'ref-radar', title: 'ref-radar', items: [
    { name: 'TypeScript', href: 'https://www.typescriptlang.org', what: 'the site, the command line and the MCP server' },
    { name: 'Cloudflare Workers, D1 and R2', href: 'https://developers.cloudflare.com', what: 'hosting, the database and the files' },
    { name: 'Vectorize and Qwen3 Embedding', href: 'https://developers.cloudflare.com/vectorize/', what: 'search by meaning' },
    { name: 'Go and codesearch', href: 'https://github.com/google/codesearch', what: 'search inside the code of every project' },
    { name: 'tree-sitter', href: 'https://tree-sitter.github.io', what: 'finds the functions and types in that code' },
    { name: 'SearXNG', href: 'https://docs.searxng.org', what: 'web search for what the catalog lacks' },
    { name: 'TempleOS font and Geist', href: 'https://vercel.com/font', what: 'the letters' },
  ] },
];
