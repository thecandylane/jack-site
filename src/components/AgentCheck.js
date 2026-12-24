'use client';

import { useRef, useState } from 'react';
import { check, checkFiles, SAMPLES } from '@/lib/agentcheck';

// Paste a file an agent or editor acts on, or open a skill's folder, and see what it would make the tool do. Text
// checks only, in the browser: nothing is run, fetched or sent.
const MARK = { high: '✗', warn: '!', info: '·' };
const CLS = { high: 'no', warn: 'warn', info: 'ok' };
const MOST = 500, SHOWN = 60;

/** A file's text, or null when it isn't text or is too big to be a skill's own. */
async function textOf(f) {
  if (f.size > 2e6) return null;
  try {
    const t = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
    return t.includes('\0') ? null : t;
  } catch { return null; }
}

export default function AgentCheck() {
  const names = Object.keys(SAMPLES);
  const [pick, setPick] = useState(names[0]);
  const [text, setText] = useState(SAMPLES[names[0]]);
  const [res, setRes] = useState(null);
  const folder = useRef(null);
  const choose = (n) => { setPick(n); setText(SAMPLES[n]); setRes(null); };
  async function open(e) {
    const all = [...e.target.files].filter((f) => !/(^|\/)(node_modules|\.git)\//.test(f.webkitRelativePath)), some = all.slice(0, MOST);
    e.target.value = '';
    if (!some.length) return;
    const files = await Promise.all(some.map(async (f) => ({ name: f.webkitRelativePath || f.name, text: await textOf(f) })));
    setPick('');
    setText(files.find((f) => /(^|\/)SKILL\.md$/i.test(f.name))?.text ?? ''); // to read, next to what the rules found
    setRes({ ...checkFiles(files), left: all.length - some.length });
  }
  const high = res?.findings.filter((f) => f.level === 'high').length ?? 0;
  const flags = `${high} red flag${high > 1 ? 's' : ''}`;

  return (
    <figure className="play tool">
      <figcaption>
        <span>agent file check · what would this make your agent do?</span>
        <span className="play-btns">
          <button type="button" onClick={() => folder.current.click()}>open a skill folder</button>
          <button type="button" className="go" onClick={() => setRes(check(text))}>check ▸</button>
        </span>
        <input ref={folder} type="file" webkitdirectory="" multiple onChange={open} hidden />
      </figcaption>
      <div className="tool-form">
        <select value={pick} onChange={(e) => choose(e.target.value)} aria-label="sample">
          <option value="" disabled>your own</option>
          {names.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>
      <textarea className="yara-in" value={text} onChange={(e) => { setText(e.target.value); setRes(null); }} spellCheck="false" rows={12}
        aria-label="CLAUDE.md, AGENTS.md, SKILL.md, .claude/settings.json, .mcp.json or .vscode/tasks.json" />
      {res && (
        <div className="play-out" role="status">
          <p className={high ? 'fail' : 'pass'}>
            {res.kind === 'folder' ? `${res.files} file${res.files > 1 ? 's' : ''} read: ${high ? `${flags}. Read these before you install the skill.` : res.findings.length ? 'no red flags. Worth knowing:' : 'no rule matched. That does not prove it is safe.'}`
              : res.findings.length === 0 ? 'Nothing here runs a command, hides text or reaches outside the repo.' : high ? `${flags}. Read these before you open the repo with an agent.` : 'No red flags. Worth knowing:'}
          </p>
          {res.findings.slice(0, SHOWN).map((f, i) => <p key={i} className={CLS[f.level]}>{MARK[f.level]} {f.text}</p>)}
          {res.findings.length > SHOWN && <p className="ok">· and {res.findings.length - SHOWN} more.</p>}
          {res.left > 0 && <p className="warn">? Not looked at: {res.left} more files. Only the first {MOST} are read.</p>}
        </div>
      )}
    </figure>
  );
}
