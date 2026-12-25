// The home page's words. page.js lays them out; nothing here knows how it looks.
import { EMAIL } from './contact.js';

export const RADAR = 'https://ref.lookit.space';

// The copy follows the owner's LinkedIn wording. Work, security and education copy is factual and resume-style, without
// leading "I"; only the personal ABOUT paragraphs speak in first person.
export const INTRO = "My recent specialty is improving agent and human collaboration while developing secure software. "
  + "I'm a software engineer at FarmMind, and I build ref-radar on the side. I graduated from LSU on December 17, 2026 with a bachelor's in computer science and a cybersecurity concentration.";

export const ABOUT = [
  "I've worked on custom 3D printer and PC builds, Klipper and GPU overclocking, custom MIDI software in Max/MSP and Pure Data, "
  + "Pisound and MODEP pedals, guitar internals and externals, industrial Fanuc robots and Allen-Bradley PLCs (clean builds, "
  + "retrofitting, mastering, iRVision and safety assurance), secure systems for state government, lab and server networks and "
  + "their security, custom software builds and DevOps, custom hardware consulting, lacrosse sticks, bicycles, cars, and "
  + "(I'll try) almost anything else with strings or wires.",
  "I was a speaker at LSU's AI 2026 presentation for GuideOverride. I regularly volunteer with SQL Saturday Baton Rouge, "
  + "and I was fortunate enough to help out at an Anthropic SMB event here in Baton Rouge.",
  "On client work I write the specification first and ask for feedback early. The hard part is rarely the code; it is agreeing on what the system should do, which decisions stay with a person, and which can be automated. I would rather cut a feature than ship one that does not earn its place.",
];

export const TOOLS = [
  ['search_refs', 'It finds refs by capability and language, with filters like lang:go or stars:>1k.'],
  ['get_ref', 'It says why a ref is worth reading, where to start, and whether the license lets you copy it.'],
  ['get_context', 'It returns the start-here files and their outlines at a pinned commit, in one call.'],
  ['search_code', "It searches the refs' code by text or symbol, and groups the results by ref."],
];

export const WORK = [
  {
    role: 'Software Engineer', org: 'FarmMind', when: 'April 2026 to present', href: 'https://farmmind.org', more: '/farmmind',
    what: 'A Baton Rouge company making farming and agriculture a more forgiving industry. Platform features, uptime and user protection.',
    points: [
      'Led fully offline speech-to-speech and document translation on on-device speech-to-text, text-to-speech and translation models (ONNX, sherpa-onnx). Credited publicly by FarmMind.',
      'Field auto-draw with SAM in the iOS and web apps: days of drawing and mapping fields by hand, cut to minutes.',
      'Internal pentests of the web, iOS and Android platform with Burp Suite, ZAP, Invicti and Wapiti, plus infrastructure review. Fixes ship through GitHub and GCP CI/CD workflows, co-improved along the way.',
      'Cross-device fraud detection and device and account monitoring that enforce the Terms of Service. Cross-platform notifications over Firebase, APNs and Android.',
      'Assisted with building the harness for Farmer Al, the in-app agent: LangChain, Langfuse tracing, evals, DSPy/GEPA and OpenRouter.',
      'Stripe billing and an in-house referral system. AnyFarms, a LiveKit tool for remote in-app support.',
      "Flutter app: faster local caching, cleaner GIS state and event handling, simpler code.",
      'Pitching and support at Farm Bureau conferences, LSU AgCenter showcases and other events.',
    ],
  },
  {
    role: 'Founder and infrastructure engineer', org: 'Schliewe Systems', when: '2025 to present',
    what: 'A self-designed, self-run multi-node environment: two cloud servers, a Proxmox VE node for compute, an Apple Silicon cluster for inference and two laptops on Windows and Linux, joined over Tailscale and NetBird, with Pangolin and Cloudflare in front.',
    points: [
      'Host and service logs shipped with Grafana Alloy into Loki, alert rules based on MITRE ATT&CK, metrics in Prometheus and Grafana.',
      'Every host hardened: SSH hardening, LUKS full-disk encryption, nftables and UFW, Fail2ban.',
      'A private pentesting range: agent-driven Strix runs against lab targets inside a container network, each logged with its target, model, cost and findings, with nuclei templates and Atomic Red Team in the arsenal. Eight seats played TryHackMe\'s Cyber Trials 2026 from it.',
      'Security overhaul, November 2026: key-only SSH, two-factor on the edge dashboard, tunnel credentials rotated, device approval on the mesh, and DNS and this site moved to Cloudflare.',
      'Sites built and hosted for local clients, such as L. Ellis Designs, a store for custom buttons on Next.js, Stripe and Payload CMS.',
      "A k3s Kubernetes cluster on one of the two servers that Flux applies from Git, with SOPS-encrypted secrets, a gVisor runtime and Falco alerts. ref-radar has run on it since December 2026.",
      'In progress: an isolated malware-analysis lab with no credentials and no route to the rest of the network.',
    ],
  },
  {
    role: 'Lead architect and full-stack engineer', org: 'Baton Rouge Community College, GuideOverride', when: 'January 2026 to August 2026 · LSU course project',
    what: "A system of record for BRCC's course override requests, built in Django and React with the college's administrators and deans. "
      + 'Led its architecture; still working with BRCC on their assisted workspace product.',
    points: [
      "Runs on the college's own records: 380,000 rows of course equivalencies and institutions, and 3,000 past decisions by department chairs.",
      'Replayed against 1,046 real past decisions it had never seen: it never approved a case the chair had denied. It decided 30% on its own, every one matching the chair; the rest went to the chair for review.',
      'Discovery with the administrators and deans mapped the process, its decision points and exceptions before choosing the technology. Deterministic rules make the call; AI only reads the documents. With the AI turned on, it still never made a call the chair disagreed with.',
    ],
  },
  {
    role: 'Developer (side project)', org: 'Local Influence', when: 'May 2026 to present', href: 'https://localinfluence.ai',
    what: 'LocalInfluence.ai, with Jack Minnich and Michael Vocke: a marketplace that connects local businesses with influencers.',
    points: [],
  },
  {
    role: 'Controls engineering contractor', org: 'Turner Automation LLC', when: 'December 2025 to January 2026',
    what: 'Helped Advanced Molding Solutions retrofit a Fanuc M-10iD and a Denso VM-series robotic cell on Allen-Bradley PLCs in Studio 5000 Logix, including ladder logic with safety interlocks.',
    points: [],
  },
];

export const PRIOR = 'Earlier: software development intern at Flexi Solutions (Lightning Learn), building the marketing site and learning platform in React and Material UI. '
  + 'Controls engineering intern at HighPoint Electrical, programming Allen-Bradley PLCs and Fanuc robots with iRVision. '
  + "Student worker at the Louisiana Attorney General's Office.";

export const SECURITY = [
  ['Malware analysis', 'Bash tooling to take apart the Shai-Hulud npm worm, which spread through developer machines and hooked the startup routines of AI coding assistants, so it ran without ever being executed directly.'],
  ['Web and API testing', "FarmMind's own apps, tested with Burp Suite, ZAP, Invicti and Wapiti."],
  ['Exploitation and reversing', 'Stack overflows, format strings and binary analysis with Ghidra and IDA Pro, in LSU coursework and CTFs.'],
  ['Agent security', 'Harnesses that isolate credentials, sandbox agent rooms, and block image exfiltration when rendering markdown.'],
];

export const EDUCATION = [
  ['Louisiana State University', "Bachelor of Science in computer science, cybersecurity concentration, College of Engineering. Graduated December 17, 2026."],
  ['Honors and clubs', "Board of Supervisors Scholarship, S&B Engineers and Constructors Scholarship, President's Honor Roll. Co-founded and led the Web Application Development Club, 2024 to 2025. Member of the Security Society."],
  ['Coursework', 'Computer networks, operating systems, cryptography, reverse engineering and software exploitation, and AI and LLM development.'],
  ['Baton Rouge Community College', 'Computer science with a cybersecurity concentration, 2023 to 2024.'],
  ['Flatiron School', 'Software engineering bootcamp in React, JavaScript, Flask and Python, January to May 2023.'],
];

export const CERTS = [
  ['TryHackMe Cyber Trials Completionist', 'November 2026', 'THM-CHWJAKRCAD'],
  ['TestOut Security Pro', 'April 2024', '6-2C6-VFU7PH'],
  ['IBM Cloud Core', 'March 2024'],
  ['IBM SkillsBuild Cybersecurity Certificate', 'December 2023'],
  ['TryHackMe Pre Security', 'September 2023', 'THM-SLRP76YGHZ'],
  ['TryHackMe Intro to Cyber Security', 'February 2023', 'THM-K4SLKGBCV9'],
];

export const CONTACT = [
  ['Email', EMAIL, `mailto:${EMAIL}`],
  ['Resume', 'security engineering, one page PDF', '/Jack_Schliewe_Resume.pdf'],
  ['Resume (AI)', 'AI engineering, one page PDF', '/Jack_Schliewe_Resume_AI.pdf'],
  ['Resume (full-stack)', 'full-stack, one page PDF', '/Jack_Schliewe_Resume_FullStack.pdf'],
  ['GitHub', 'github.com/thecandylane', 'https://github.com/thecandylane'],
  ['LinkedIn', 'linkedin.com/in/thecandylane', 'https://www.linkedin.com/in/thecandylane/'],
  ['ref-radar', 'ref.lookit.space', RADAR],
];

// The picture of ref-radar's universe, such as '/projects/universe.jpg'. While it is null the home page draws a radar in its place.
export const UNIVERSE = null;
