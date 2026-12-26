// One source of truth for the response headers this site sends. next.config.mjs builds its headers()
// from these two exports; the /headers page and /api/headers read the same data, so the policy and
// its documentation can never drift apart. Keep the directive order: it is the emitted CSP string.

// HSTS is deliberately NOT a header the app sends. WebKit honours Strict-Transport-Security even on
// http://localhost, which pins local checks to https and breaks every asset. It belongs in Cloudflare
// (SSL/TLS -> Edge Certificates -> HSTS), where it only ever sees HTTPS.
export const HSTS_NOTE = `HSTS (Strict-Transport-Security) is on too. It is set in Cloudflare and not in the code, because Safari would apply it to localhost as well and break local testing.`;

// The headers with a fixed value (the CSP is built from CSP_DIRECTIVES below). `note` says what each stops.
export const SECURITY_HEADERS = [
  {
    key: `X-Frame-Options`,
    value: `DENY`,
    note: `No other site can put these pages in a frame, which stops clickjacking.`,
  },
  {
    key: `X-Content-Type-Options`,
    value: `nosniff`,
    note: `The browser trusts the declared file type and never guesses another one, such as a script.`,
  },
  {
    key: `Referrer-Policy`,
    value: `strict-origin-when-cross-origin`,
    note: `When you follow a link away, the other site sees this site's address but not which page you were on.`,
  },
  {
    key: `Permissions-Policy`,
    value: `camera=(), microphone=(), geolocation=()`,
    note: `Turns off the camera, microphone and location, so a script that gets in cannot use them.`,
  },
  {
    key: `Cross-Origin-Opener-Policy`,
    value: `same-origin`,
    note: `A window from another site cannot reach into this one.`,
  },
  {
    key: `Cross-Origin-Resource-Policy`,
    value: `same-origin`,
    note: `Other sites cannot load this site's files into their pages.`,
  },
];

// Where one page sends another value than the rest. next.config.mjs sets these after the headers above, and the
// last value wins. A visitor still has to press a button and answer the browser's own question.
export const PATH_HEADERS = [
  {
    source: `/music`,
    key: `Permissions-Policy`,
    value: `camera=(), microphone=(self), geolocation=()`,
    note: `This page may ask for the microphone, so you can play a guitar through the pedals.`,
  },
  {
    source: `/air`,
    key: `Permissions-Policy`,
    value: `camera=(self), microphone=(), geolocation=()`,
    note: `This page may ask for the camera, so it can follow your hands.`,
  },
];

// The Content-Security-Policy, split into directives. `directive` + ` ` + `value`, joined with '; ',
// is byte-for-byte the CSP header next.config.mjs sends. `strength` is one of strong | weak | info.
export const CSP_DIRECTIVES = [
  {
    directive: `default-src`,
    value: `'self'`,
    strength: `strong`,
    note: `The fallback for anything not listed below: only files from this site load.`,
  },
  {
    directive: `script-src`,
    value: `'self' 'unsafe-inline' 'wasm-unsafe-eval'`,
    strength: `weak`,
    note: `The pages are built ahead of time and Next.js puts inline scripts in them, so inline scripts have to be allowed. A nonce would fix that, but it needs pages made fresh for every request. 'wasm-unsafe-eval' is for the WebAssembly tools: YARA-X, QuickJS, Auto-Draw, the Faust compiler and the hand tracker. Trusted Types, in the last row, covers part of the gap.`,
  },
  {
    directive: `style-src`,
    value: `'self' 'unsafe-inline'`,
    strength: `info`,
    note: `Inline styles are allowed because parts of the page set their own. CSS cannot run scripts.`,
  },
  {
    directive: `font-src`,
    value: `'self'`,
    strength: `info`,
    note: `Fonts come only from this site.`,
  },
  {
    directive: `img-src`,
    value: `'self' data:`,
    strength: `info`,
    note: `Images come from this site or are built into the page, so an injected image cannot call another server.`,
  },
  {
    directive: `connect-src`,
    value: `'self' https://ref.lookit.space https://api.pwnedpasswords.com https://registry.npmjs.org https://huggingface.co https://*.hf.co`,
    strength: `info`,
    note: `The only servers a page may contact: this site, ref-radar, Have I Been Pwned, the npm registry and Hugging Face.`,
  },
  {
    directive: `frame-src`,
    value: `https://ref.lookit.space https://www.youtube-nocookie.com`,
    strength: `info`,
    note: `Only ref-radar and YouTube's no-cookie player can be embedded. A video loads after you click it.`,
  },
  {
    directive: `worker-src`,
    value: `'self' blob:`,
    strength: `info`,
    note: `Web Workers come from this site or from code the page builds itself.`,
  },
  {
    directive: `object-src`,
    value: `'none'`,
    strength: `strong`,
    note: `Blocks plugins such as Flash and Java.`,
  },
  {
    directive: `base-uri`,
    value: `'none'`,
    strength: `strong`,
    note: `An injected <base> tag cannot change where relative links point.`,
  },
  {
    directive: `form-action`,
    value: `'self' https://ref.lookit.space`,
    strength: `strong`,
    note: `Forms can only be sent to this site or ref-radar.`,
  },
  {
    directive: `frame-ancestors`,
    value: `'none'`,
    strength: `strong`,
    note: `The CSP version of X-Frame-Options.`,
  },
  {
    directive: `require-trusted-types-for`,
    value: `'script'`,
    strength: `strong`,
    note: `Places that can turn text into a script, such as innerHTML, refuse plain strings. An injected string cannot become a script that way.`,
  },
];
