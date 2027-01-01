# schliewesystems.com

Source for [schliewesystems.com](https://schliewesystems.com): my site, blog and a few things to break. It shares a phosphor terminal look with [ref-radar](https://ref.lookit.space), and the two sites link to each other.

## What's on it

| Path | What it is |
|---|---|
| `/` | Work, projects and writing, over a city drawn in WebGL where every building is a project from ref-radar |
| `/og` | The original home page |
| `/music` | A synth, a pedalboard and your own guitar, in the browser |
| `/air` | An air guitar you play in front of your camera |
| `/blog` | Posts in MDX, with ref-radar cards, diagrams and editable fix-the-bug exercises |
| `/lab` | Small security tools that run in the browser: an agent config checker, a model file checker, an npm release diff, a YARA-X playground and a RISC-V disassembler |
| `/forge` | A small JavaScript VM written here, with exploit labs planted on purpose and a defended mode that runs the same exploit against the fixes |
| `/you` | What your browser and connection reveal to every site you visit, shown back to you and never stored |
| `/headers` | The site's security headers, read from the same module the Worker sends |
| `/coolfolio` | My 2024 portfolio, with cards that slide away from the pointer |
| `/built-with` | The software behind all of it |
| `~` | A terminal: `ref` searches ref-radar, `familiar` starts an agent CTF |

The labs and the CTF have bugs on purpose. If you find one that isn't part of a challenge, please open an issue.

## Stack

Next.js 15 and React 19 in plain JavaScript, running on Cloudflare Workers through OpenNext. Every page is prerendered. Code blocks are highlighted by Shiki at build time and diagrams are drawn by Pele. The text on the original home page is laid out with Pretext. The CSP has no `unsafe-eval` and requires Trusted Types.

## Run it

```sh
npm install
npm run dev       # localhost:3000
npm test          # logic checks in src/lib and the exercises
npm run preview   # the Cloudflare build, served locally in workerd
```

The agent CTF needs a Gemini API key and a flag as Worker secrets. Without them `/api/agent` answers 503 and the rest of the site works.
