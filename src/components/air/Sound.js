'use client';
import { memo } from 'react';
import { BOARDS } from '@/lib/air/guitar';
import Pedals from '../music/Pedals';
import CodeBox from '../music/CodeBox';
import { titleOf } from '../music/Board';

/** The pedals of the music page, live under the guitar. Memoised: the page around it changes with every note, this only with the board. */
export default memo(function Sound({ board, from, mine, version, editing, loops, act, say }) {
  const target = editing && board.modules.find((m) => m.id === editing);
  return (
    <section className="mu-box air-sound">
      <h2>The sound</h2>
      <p>Turn the knobs and press the big switches while you play. Drag a pedal by its name to move it. Your changes are kept in this tab, and the music page opens the same board.</p>
      <div className="mu-bar" role="group" aria-label="Boards">
        <span>board:</span>
        {BOARDS.map((b) => <button key={b.name} type="button" className="mu-btn" aria-pressed={from === b.name} onClick={() => act.pick(b)}>{b.name}</button>)}
        {mine && <button type="button" className="mu-btn" aria-pressed={from === null} onClick={act.back}>Your board</button>}
      </div>
      <Pedals patch={board} act={act} say={say} version={version} loops={loops} air />
      {target && (
        <div className="air-code" ref={act.box}>
          <p>This pedal is code that someone wrote in <a href="https://faustdoc.grame.fr/">Faust</a>, a small language for sound. Read it first. It runs only after you press compile, and until then the sound passes it by.</p>
          <CodeBox target={target.id} name={titleOf(target)} code={target.code} onDone={act.compiled} />
          <button type="button" className="mu-btn" onClick={() => act.code(null)}>close the code</button>
        </div>
      )}
      <div className="mu-bar"><button type="button" className="mu-btn" onClick={act.open}>open this board on the music page</button></div>
    </section>
  );
});
