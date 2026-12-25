// Data shared by the home page and the terminal. `what` always shows; `more` is one tap away, and so is a whole project marked `later`.
export const PROJECTS = [
  {
    name: 'Agent Obfuscator', kind: 'Privacy tool for AI (public, in development)', stack: 'JavaScript · PyTorch · ONNX', href: 'https://github.com/thecandylane/agent-obf', go: 'Read the code',
    what: 'Agent Obfuscator swaps names, account numbers and client names for placeholders before a document reaches an AI model, then restores them in the answer.',
    more: 'Rules plus local models (GLiNER, privacy-filter, Ollama); it runs as a CLI, MCP server, agent hook, browser extension and Word add-in. I fine-tuned GLiNER in PyTorch, exported it to ONNX, measured it on a frozen holdout from four public PII benchmarks and pentested it with Strix. It is still in development: long documents still leak.',
  },
  {
    name: 'Aphasia app', kind: 'Speech app (in progress)', stack: 'Node.js · hand tracking · speech',
    what: "I'm building this for my grandpa with aphasia. It listens to the room and offers four things to say. He points at one, and it says it out loud.",
    more: 'I look for places where computing helps someone in real life, and this one is close to home.',
  },
  {
    name: 'Facing', kind: 'Shopping and try-on app (LSU team project)', stack: 'React Native · Supabase · Cloudflare Workers', href: 'https://facing.lookit.space', go: 'Visit Facing', img: '/projects/facing.jpg', fit: 'contain',
    what: 'Facing is a shopping and virtual try-on app: pick an outfit, scan yourself, see it on you.',
    more: 'I built the scaffold and the whole backend: a deny-by-default Postgres with row-level security tested in pgTAP, feed ranking with pgvector, Stripe billing and Google sign-in. The web build deploys to Cloudflare Workers from GitHub Actions. The web app is live at facing.lookit.space.',
  },
  {
    name: 'Zero Daily', kind: 'Daily security games', stack: 'TypeScript · Cloudflare Workers · Durable Objects', href: 'https://zero.lookit.space', go: 'Play today\'s run', img: '/projects/zero-daily.jpg',
    what: 'Zero Daily is a retro cyber desktop with daily games. Bugillion asks seven security prompts a day, and the rarer your answer, the deeper you score; sus.exe is phish-or-legit.',
    more: 'It runs on a Cloudflare Worker with SQLite Durable Objects, with a Stripe unlock checked by webhook signature and Turnstile against bots.',
  },
  {
    name: 'WorldDrop', kind: 'Terraria server network', stack: 'Python · JavaScript', href: 'https://worlds.lookit.space', go: 'Visit WorldDrop', img: '/projects/worlddrop.jpg',
    what: 'WorldDrop is a Terraria server portal that feels like the game. Players sign in with Steam, upload their worlds and join with a short address.',
    more: 'Each world runs on its own port on machines I host, saves and stops when the last player leaves, and wakes up when someone joins.',
  },
  {
    name: 'flipnotes', later: true, kind: 'Notes app', stack: 'Node standard library · Quill',
    what: "flipnotes is a self-hosted notes app with a Docs-style editor. A hidden hotkey flips any note into an AI chat about that note.",
    more: "Every account's notes stay isolated, and the server uses only Node's standard library.",
  },
  {
    name: 'Pentesting range', later: true, kind: 'Security lab', stack: 'Bun · SQLite',
    what: "My private range for testing agents and tools against lab targets. My team played TryHackMe's Cyber Trials 2026 from its board: one process, one SQLite file and eight seats.",
    more: "It runs on my own machines only, and it is becoming a part of The Bakery.",
  },
  {
    name: 'The Bakery', kind: 'Agent harness', stack: 'Rust · Tauri · Electron · SQLite', href: 'https://github.com/thecandylane/thebakery', go: 'Read the code',
    what: "The Bakery is a harness for AI agents. One Rust daemon runs Claude, Grok, Gemini and OpenAI agents in sandboxed rooms.",
    more: "A room never holds a real API key: the daemon swaps the key in at the room's boundary, and only for that provider's own hosts. v2 is in progress: one Electron desktop for Claude Code, Codex and Grok agents on all my machines, with risky commands held until I approve them.", img: '/projects/bakery-v2.jpg',
  },
  {
    name: 'Candylane', later: true, kind: 'Windows rebuild tool (pre-alpha)', stack: 'Rust · PowerShell', href: 'https://github.com/thecandylane/candylane', go: 'Read the code',
    what: 'Candylane rebuilds a whole Windows machine from one profile: packages, dotfiles, WSL, debloat and hardening.',
    more: 'Secrets stay in an encrypted store and are never written into a profile, and every change records how to undo itself. The engine and the full apply-and-revert loop work today; the Windows half is in progress.',
  },
  {
    name: 'L. Ellis Designs', kind: 'Client store', stack: 'Next.js · Stripe · Payload CMS', href: 'https://lellisdesigns.com', go: 'Visit the store', img: '/projects/lellis.jpg',
    what: "L. Ellis Designs is an online store I built and host for a Baton Rouge business that makes custom 3-inch buttons.",
    more: "Customers order and pay through Stripe, and the site's content runs on Payload CMS.",
  },
  {
    name: 'Biz-Radar', later: true, kind: 'Database (LSU group project)', stack: 'TypeScript · PostgreSQL · Hono', href: 'https://github.com/dearah54-cmyk/4402Database_Management_Project', go: 'Read the code',
    what: "Biz-Radar puts every business in East Baton Rouge Parish, about 95,000 of them, in one searchable database.",
    more: "It is our CSC 4402 group project, built from the parish's open data: plain SQL on PostgreSQL, a command line, a JSON API, and charts drawn on the server.",
  },
  {
    name: 'Lookit', later: true, kind: 'Search engine (in progress)', stack: 'TypeScript · Postgres · Hono',
    what: "Lookit is going to be a search engine for people and their agents, built on what communities actually recommend instead of ads, algorithms and influencers. Every verified member gets one pick per category, and every pick counts the same.",
    more: "Its first data comes from Biz-Radar, a database of every business in East Baton Rouge Parish built from the parish's open data, which will feed ref-radar too. It hasn't shipped yet.",
  },
];

// The 2023 and 2024 projects of the old portfolios. They show on /coolfolio only.
/** New, and only on /coolfolio. */
export const GAMES = [
  { name: 'Lacrosse', kind: 'Roblox game (in progress)', what: 'Street lacrosse on Roblox, five players and a goalie on each side. Drag back to aim, let go to throw.' },
];
export const EARLIER = [
  { name: 'Candiboard', kind: 'Flatiron School capstone, 2023', href: 'https://github.com/thecandylane/Candiboard-capstone', go: 'Read the code', what: 'Say what matters to you in a product, and it picks the one that fits best. React and Flask.' },
  { name: 'Minesweeper', kind: 'Flatiron School, 2023', href: 'https://github.com/thecandylane/phase3-Jack-Eshwar-cli-project', go: 'Read the code', what: 'Minesweeper in the terminal, with a leaderboard in a database. Python and SQLAlchemy, built with a classmate. To play it here, press ~ and type mines.' },
  { name: 'Issue tracker', kind: 'Flatiron School, 2023', href: 'https://github.com/thecandylane/P4-Project-Jack-ChrisC-Jacob-ChrisW', go: 'Read the code', what: 'Projects, tasks and who does what, like a small Jira. React and Flask, built by a team of four.' },
  { name: 'SeeSEC', kind: 'Flatiron School, 2023', href: 'https://github.com/ianstrom/See-SEC', go: 'Read the code', what: 'Search a company and see its share price and what its insiders filed with the SEC. JavaScript, a team project.' },
  { name: 'ScrapBook', kind: 'Flatiron School, 2023', href: 'https://github.com/ianstrom/ScrapBook', go: 'Read the code', what: 'A small Instagram copy in React. I was a team member.' },
  { name: 'Pong', kind: 'Game, 2023', href: '/pong', go: 'Play Pong', what: 'I made it in Python in 2023. Now it runs in the browser too.' },
  { name: "I'm Just a Bill", kind: 'Hackathon project', what: 'Give it a long PDF, such as a bill in Congress, and ask it questions. Built on the OpenAI API.' },
  { name: 'RISC-V disassembler', kind: 'C++, 2023', href: '/blog/reading-risc-v-by-hand', go: 'Read the post', what: 'Turns RISC-V machine code back into instructions you can read. A JavaScript copy of it runs in the lab.' },
];

/** Metadata for a page: its own canonical URL and Open Graph text, plus the feed link the layout would otherwise lose. */
export const pageMeta = ({ title, description, path, ...og }) => ({
  title: `${title} · Jack Schliewe`,
  description,
  alternates: { canonical: path, types: { 'application/rss+xml': [{ url: '/blog/rss.xml', title: 'Jack Schliewe' }] } },
  openGraph: { title, description, url: path, siteName: 'Jack Schliewe', ...og },
});
