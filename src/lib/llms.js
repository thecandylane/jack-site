import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://schliewesystems.com';
const RADAR = 'https://ref.lookit.space';

// One quoted JavaScript string, single or double, with the usual escapes.
function readString(src, i) {
  const q = src[i];
  if (q !== "'" && q !== '"') return null;
  let out = '';
  for (let j = i + 1; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') {
      const n = src[j + 1];
      if (n === undefined) break;
      out += n === 'n' ? '\n' : n === 't' ? '\t' : (n ?? '');
      j++;
      continue;
    }
    if (c === q) return { value: out, end: j + 1 };
    out += c;
  }
  return null;
}

/** title, lede and date from each post file. The test checks llms.txt against this, so the file cannot drop a post. */
export function postMetas(dir) {
  const posts = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.mdx'))) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const open = src.indexOf('export const meta = {');
    const close = src.indexOf('\n}', open);
    const body = src.slice(open, close);
    const meta = { slug: file.slice(0, -4) };
    for (const key of ['title', 'lede', 'date']) {
      const at = body.indexOf(`${key}:`);
      let q = at + key.length + 1;
      while (body[q] === ' ') q++;
      const read = readString(body, q);
      if (!read) throw new Error(`${file} has no ${key}`);
      meta[key] = read.value;
    }
    posts.push(meta);
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

export function llmsText(posts) {
  const lines = [
    '# Jack Schliewe',
    '',
    '> Software engineer in Baton Rouge, Louisiana. Builds ref-radar, prior art for coding agents.',
    '',
    '## Engineering profile',
    '',
    'Application engineer working in TypeScript/Node.js and Python. Ships agentic systems end to end: discovery and specification with the people who own the process, a defensible split between deterministic rules and models, the APIs and data model behind them, and the CI/CD and monitoring that keep them running.',
    '',
    '- Client discovery and process mapping: GuideOverride for Baton Rouge Community College, built with its administrators and deans on 380,000 rows of records and 3,000 past decisions, replayed against 1,046 held-out decisions. https://schliewesystems.com/#work',
    "- Production agent harness: assisted with building Farmer Al's harness at FarmMind, on LangChain, Langfuse, DSPy/GEPA and OpenRouter, with tracing and evals. https://farmmind.org",
    '- MCP and context engineering: ref-radar\'s MCP server, start-here paths pinned to a commit, reuse verdicts. https://ref.lookit.space/mcp',
    '- Guardrails, evals and cost: The Bakery (credential isolation, sandboxed rooms, human diff review), the familiar prompt-injection CTF, promptfoo/garak/PyRIT red-team runs, and a published agent pentest with cost and runtime measured. https://schliewesystems.com/blog',
    '- Delivery system: GitHub and GCP CI/CD, Cloudflare Workers, Loki/Prometheus/Grafana, and hosted client sites. https://schliewesystems.com/#projects',
    '',
    '## ref-radar',
    '',
    'ref-radar answers "who already built this, where do I start reading, and can I reuse it?" for coding agents. Every ref has a why line, start-here paths pinned to a commit, its license, and a reuse verdict (copy or study).',
    '',
    `- MCP server (streamable HTTP, no account needed to read): ${RADAR}/mcp`,
    '- Claude Code: `claude mcp add --transport http ref-radar https://ref.lookit.space/mcp`',
    `- Instructions for agents: ${RADAR}/llms.txt`,
    `- Catalog: ${RADAR}/catalog.json`,
    '- Nightly export: https://github.com/thecandylane/ref-radar-data',
    '',
    '## Projects',
    '',
    '- Agent Obfuscator (agent-obf; public, in development): swaps names, account numbers and client names for placeholders before a document reaches an AI model, then restores them. Rules plus local models (GLiNER, privacy-filter, Ollama). Measured on a frozen holdout from four public PII benchmarks; pentested with Strix. Long documents still leak. https://github.com/thecandylane/agent-obf',
    "- Aphasia app (in progress): built for Jack's grandpa with aphasia. It listens to the room, offers four things to say, and says out loud the one he points at.",
    '- Facing (LSU team project): shopping and virtual try-on app. Built the scaffold and the whole backend on Supabase: deny-by-default Postgres with row-level security tested in pgTAP, pgvector feed ranking, Stripe billing, Google sign-in. https://facing.lookit.space',
    '- Zero Daily: daily security games on a Cloudflare Worker with SQLite Durable Objects. https://zero.lookit.space',
    '- The Bakery: agent workspace where agents work in sandboxed rooms that never hold a real API key. v2 in progress: one Electron desktop for Claude Code, Codex and Grok agents across machines, with risky commands held for approval. https://github.com/thecandylane/thebakery',
    '- WorldDrop: Terraria server portal. https://worlds.lookit.space',
    '- L. Ellis Designs: client store on Next.js, Stripe and Payload CMS. https://lellisdesigns.com',
    '',
    '## Resumes (one page, PDF)',
    '',
    '- Security engineering: https://schliewesystems.com/Jack_Schliewe_Resume.pdf',
    '- AI engineering: https://schliewesystems.com/Jack_Schliewe_Resume_AI.pdf',
    '- Full-stack: https://schliewesystems.com/Jack_Schliewe_Resume_FullStack.pdf',
    '',
    '## Posts',
    '',
  ];
  for (const p of posts) {
    lines.push(`- [${p.title}](${SITE}/blog/${p.slug}) (${p.date}). ${p.lede}`);
  }
  lines.push(
    '',
    '## This site',
    '',
    `- Home: ${SITE}/`,
    `- Blog: ${SITE}/blog`,
    `- Lab: ${SITE}/lab`,
    `- Music (synth and pedal board in the browser): ${SITE}/music`,
    `- Pedalboard MCP server (streamable HTTP, no account): ${SITE}/mcp builds a guitar pedalboard and returns a link that plays it, or a Pure Data file`,
    `- Air guitar (experimental; played with your hands in front of the camera): ${SITE}/air`,
    `- Forge: ${SITE}/forge`,
    `- Pong: ${SITE}/pong`,
    `- What this site sees: ${SITE}/you`,
    `- What everything is built with: ${SITE}/built-with`,
    `- FarmMind showcase: ${SITE}/farmmind`,
    '- GitHub: https://github.com/thecandylane',
    '',
  );
  return lines.join('\n');
}
