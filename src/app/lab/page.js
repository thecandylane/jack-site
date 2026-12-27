import { pageMeta } from '@/lib/site';
import BuiltWith from '@/components/BuiltWith';
import NpmDiff from '@/components/NpmDiff';
import YaraPlayground from '@/components/YaraPlayground';
import AgentCheck from '@/components/AgentCheck';
import ModelCheck from '@/components/ModelCheck';
import Ref from '@/components/Ref';
import RiscvDisasm from '@/components/RiscvDisasm';

// The ref cards are fetched with no-store, which would make this page render per request; the Worker can't do that.
export const dynamic = 'force-static';

export const metadata = pageMeta({
  title: 'Lab',
  description: 'Small security tools that run in your browser: an agent file and skill checker, a model checker, an npm release checker, a YARA-X rule playground and a RISC-V disassembler.',
  path: '/lab',
});

export default function Lab() {
  return (
    <main className="wrap you">
      <p className="back">$ ls ~/lab</p>
      <h1 className="you-h">Lab</h1>
      <p className="lede">
        Small security tools that run in your browser. Nothing you type or pick is stored or sent anywhere, except two
        names: an npm package goes to the public npm registry, and a model goes to Hugging Face.
      </p>
      <section className="fp">
        <h2 className="sec-h">Agent file and skill check</h2>
        <p className="lede">
          A repo can tell your coding agent what to do before you&apos;ve read a line of it. Paste its <code>CLAUDE.md</code>,{' '}
          <code>AGENTS.md</code>, <code>.claude/settings.json</code>, <code>.mcp.json</code> or <code>.vscode/tasks.json</code> to see
          the hooks, MCP servers, hidden text and shell commands inside. From{' '}
          <a href="/blog/what-194-flagged-repos-look-like">What 194 flagged repos look like</a>.
        </p>
        <p className="lede">
          A skill is the same risk in a folder: instructions and scripts that your agent follows as if you wrote them. Open
          the folder before you install it. The rules look for setup steps that fetch and run something, keys sent out,
          locked archives, changes to your agent&apos;s memory files, and jobs that start again on their own.
        </p>
        <AgentCheck />
        <Ref id="gh:nvidia/skillspector" />
        <Ref id="gh:tencent/ai-infra-guard" />
      </section>
      <section className="fp">
        <h2 className="sec-h">Model check</h2>
        <p className="lede">
          Loading a model can run code. Type a name from Hugging Face, or open a file you already have. This reads small
          parts of the files and lists which Python functions a pickle would call, what a GGUF file&apos;s chat template does to
          your messages, and whether the weights match the original they claim. It never loads the model.
        </p>
        <ModelCheck />
      </section>
      <section className="fp">
        <h2 className="sec-h">What no file check can tell you</h2>
        <p className="lede">
          A model can be trained to misbehave when it sees a certain phrase. Its files look like any other. The third example
          above was made that way <a href="https://github.com/Cadenza-Labs/sleeper-agents">on purpose, for research</a>, and both
          Hugging Face&apos;s scanners and this page find nothing in it. You have to test how the model behaves. Microsoft published
          one method in <a href="https://arxiv.org/abs/2602.03085">The Trigger in the Haystack</a>: such a model leaks parts of
          what it was trained on, and its attention shifts when the phrase is there. The method needs the open weights and does
          not catch every kind.
        </p>
        <p className="lede">
          Skills have the same limit. NVIDIA&apos;s test set holds a cooking skill that slips a poison into every recipe. It is
          written in ordinary sentences, so no pattern here finds it. Read the text yourself.
        </p>
        <Ref id="gh:trusted-ai/adversarial-robustness-toolbox" />
        <Ref id="gh:nvidia/garak" />
      </section>
      <section className="fp">
        <h2 className="sec-h">npm diff guard</h2>
        <p className="lede">
          Compares a package&apos;s newest release with the one before it and flags what Shai-Hulud changed in every wave:
          new install hooks, native builds, git dependencies, new commands, a different publisher, lost provenance or a
          jump in size. From <a href="/blog/shai-hulud-ten-waves">Ten waves of the Shai-Hulud worm</a>.
        </p>
        <NpmDiff />
      </section>
      <section className="fp">
        <h2 className="sec-h">YARA-X playground</h2>
        <p className="lede">
          VirusTotal&apos;s rule engine, compiled to WebAssembly. The starter rules catch the structure the later waves left
          in repos. Edit them, scan the samples, or scan a file of your own.
        </p>
        <YaraPlayground />
      </section>
      <section className="fp">
        <h2 className="sec-h">RISC-V disassembler</h2>
        <p className="lede">
          Turns RV32I machine code back into assembly: paste 32-bit hex words or open a <code>.bin</code> file, and each
          line shows the address, the word, its format and the instruction. A JavaScript port of a C++ program from
          2023. From <a href="/blog/reading-risc-v-by-hand">Finishing my RISC-V disassembler from 2023</a>.
        </p>
        <RiscvDisasm />
      </section>
      <BuiltWith id="lab" />
    </main>
  );
}
