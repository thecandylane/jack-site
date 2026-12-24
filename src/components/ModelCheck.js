'use client';

import { useRef, useState } from 'react';
import { checkFile, checkModel, modelId } from '@/lib/modelcheck';

// Checks a model on Hugging Face, or a model file from the visitor's disk, in the browser. For a name it asks
// huggingface.co and reads small parts of the files as bytes; a picked file stays here. Nothing is ever loaded or run.
const MARK = { high: '✗', warn: '!', info: '·' };
const CLS = { high: 'no', warn: 'warn', info: 'ok' };
const TRY = {
  'ykilcher/totally-harmless-model': 'a demo that runs code when loaded',
  'openai-community/gpt2': 'ordinary weights',
  'Cadenza-Labs/dolphin-llama3-8B-sleeper-agent-standard-lora': 'trained to misbehave, and no file shows it',
};

export default function ModelCheck() {
  const [q, setQ] = useState(Object.keys(TRY)[0]);
  const [res, setRes] = useState(null);
  const input = useRef(null);

  async function run(name, work) {
    setRes({ busy: 'starting' });
    try { setRes(await work({ step: (busy) => setRes({ busy }) })); } catch (e) { setRes({ error: `Couldn't check ${name}: ${e.message}.` }); }
  }
  function submit(e) {
    e.preventDefault();
    const id = modelId(q);
    if (!id) return setRes({ error: 'Type a model as owner/name, or paste its Hugging Face link.' });
    run(id, (o) => checkModel(id, o));
  }
  function open(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) run(f.name, (o) => checkFile(f, o));
  }

  const high = res?.findings?.filter((f) => f.level === 'high').length ?? 0, warn = res?.findings?.some((f) => f.level === 'warn');
  return (
    <figure className="play tool">
      <figcaption>
        <span>model check · what would loading this model run?</span>
        <span className="play-btns"><button type="button" onClick={() => input.current.click()} disabled={!!res?.busy}>open a file</button></span>
        <input ref={input} type="file" accept=".bin,.pt,.pth,.ckpt,.pkl,.pickle,.gguf,.safetensors" onChange={open} hidden />
      </figcaption>
      <form onSubmit={submit} className="tool-form">
        <select value={q in TRY ? q : ''} onChange={(e) => { setQ(e.target.value); setRes(null); }} aria-label="example">
          <option value="" disabled>your own</option>
          {Object.entries(TRY).map(([id, what]) => <option key={id} value={id}>{what}</option>)}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="owner/name on Hugging Face" aria-label="model name or Hugging Face link" spellCheck="false" autoCapitalize="off" />
        <button type="submit" className="go" disabled={!!res?.busy}>{res?.busy ? 'checking…' : 'check ▸'}</button>
      </form>
      {res && (
        <div className="play-out" role="status">
          {res.busy && <p className="ok">{res.busy}…</p>}
          {res.error && <p className="err">! {res.error}</p>}
          {res.findings && (
            <>
              <p className={high ? 'fail' : 'pass'}>
                {res.id}: {high ? `${high} red flag${high > 1 ? 's' : ''}. Do not load it before you have read them.` : warn ? 'no red flags, but worth a look.' : 'no rule matched. That does not prove it is safe.'}
              </p>
              {res.findings.map((f, i) => <p key={i} className={CLS[f.level]}>{MARK[f.level]} {f.text}</p>)}
              {res.unread.map((u, i) => <p key={i} className="warn">? Not looked at: {u}</p>)}
              {res.sha && <p className="ok">· Read {(res.bytes / 1e6).toFixed(1)} MB at commit {res.sha.slice(0, 7)}.</p>}
            </>
          )}
        </div>
      )}
    </figure>
  );
}
