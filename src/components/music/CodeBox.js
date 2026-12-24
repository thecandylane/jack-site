'use client';
import { useEffect, useState } from 'react';
import { LIMITS } from '@/lib/music/patch';
import { CODE } from '@/lib/music/starters';
import { compileFaust, loadFaust } from '@/lib/music/faust';

/** The Faust editor. The compiler is downloaded when it opens, and code runs only after the button is pressed. */
export default function CodeBox({ target, name, code, onDone, onNew }) {
  const [draft, setDraft] = useState(code || CODE[0].code), [state, setState] = useState({ busy: true, text: 'Downloading the compiler, about 4 MB. It stays in this browser.' });
  useEffect(() => { setDraft(code || CODE[0].code); }, [target, code]);
  useEffect(() => {
    let here = true;
    loadFaust().then(() => here && setState({ text: 'The compiler is ready.' }), () => here && setState({ bad: true, text: 'The compiler could not be loaded. Close this box and open it again to try once more.' }));
    return () => { here = false; };
  }, []);
  const go = async () => {
    setState({ busy: true, text: 'Compiling.' });
    await new Promise((r) => setTimeout(r, 30)); // lets the page show that first
    try {
      const program = await compileFaust(draft);
      onDone(draft, program);
      setState({ text: `It works. ${Object.keys(program.knobs).length || 'No'} ${Object.keys(program.knobs).length === 1 ? 'knob was' : 'knobs were'} made from the code.` });
    } catch (e) { setState({ bad: true, text: String(e.message ?? e).trim().slice(0, 800) }); }
  };
  return (
    <div className="mu-code">
      <div className="mu-bar">
        <span>start from:</span>
        {CODE.map((c) => <button key={c.name} type="button" className="mu-btn" aria-pressed={draft === c.code} onClick={() => setDraft(c.code)}>{c.name}</button>)}
      </div>
      <label htmlFor="faust-code">{target ? `You are editing: ${name}` : 'A new module'}</label>
      <textarea id="faust-code" value={draft} maxLength={LIMITS.code} onChange={(e) => setDraft(e.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" rows={16} />
      <div className="mu-bar">
        <button type="button" className="mu-btn go" disabled={state.busy} onClick={go}>{target ? 'compile it' : 'compile and plug it in'}</button>
        {target && onNew && <button type="button" className="mu-btn" onClick={onNew}>make a new one instead</button>}
        <p role="status" className={state.bad ? 'bad' : ''}>{state.text}</p>
      </div>
    </div>
  );
}
