import FlowText from '@/components/FlowText';
import JsonLd from '@/components/JsonLd';
import { personJsonLd } from '@/lib/jsonld';
import { allPosts } from '@/lib/posts';
import { radarFacts, SAMPLE } from '@/lib/radar';
import { PROJECTS } from '@/lib/site';
import RadarStats from '@/components/RadarStats';
import { RADAR, INTRO, ABOUT, TOOLS, WORK, PRIOR, SECURITY, EDUCATION, CERTS, CONTACT, UNIVERSE } from '@/lib/home';

export const dynamic = 'force-static'; // built once per deploy: reads src/content and ref-radar at build

const n = (x) => x.toLocaleString('en-US');

function Section({ id, num, title, children }) {
  return (
    <section id={id} className="sec reveal">
      <h2 className="sec-h"><span className="muted">{num} /</span> {title}</h2>
      {children}
    </section>
  );
}

/** Everything that is one tap away. Native, so it works without scripts and find-in-page opens it. */
const More = ({ label, children }) => <details className="more"><summary>{label}</summary>{children}</details>;
const Facts = ({ rows }) => <ul className="facts">{rows.map(([k, v]) => <li key={k}><span>{k}</span><span className="muted">{v}</span></li>)}</ul>;
const SHOWN = 2; // points of a job that show before "more"

const FIRST = PROJECTS.filter((p) => !p.later), REST = PROJECTS.filter((p) => p.later);
const card = (p) => (
  <article key={p.name} className="card">
    <p className="muted small">{p.kind}</p>
    {p.img && <a href={p.href || undefined} tabIndex={-1} aria-hidden="true"><img className={`shot ${p.fit || ''}`} src={p.img} alt="" loading="lazy" decoding="async" /></a>}
    <h3>{p.name}</h3>
    <p>{p.what}</p>
    <More label="More"><p>{p.more}</p><p className="muted small">{p.stack}</p></More>
    {p.href && <a className="go" href={p.href}>{p.go} →</a>}
  </article>
);

/** The hero's terminal lines: commands type themselves in turn, and each answer appears after its command. */
function BootLog({ lines }) {
  let at = 0.2;
  const rows = lines.map(([kind, text, mark]) => {
    const d = at;
    at += kind === 'cmd' ? text.length * 0.018 + 0.15 : 0.2;
    return (
      <p key={text} className={kind} style={{ '--n': text.length + 2, '--d': `${d.toFixed(2)}s` }}>
        {kind === 'cmd' ? <span><b>$ </b>{text}</span> : <>{text}{mark && <em> {mark}</em>}</>}
      </p>
    );
  });
  return { rows, end: `${at.toFixed(2)}s` };
}

export default async function Home() {
  const [facts, posts] = await Promise.all([radarFacts(), allPosts()]);
  const boot = BootLog({
    lines: [
      ['cmd', 'whoami'],
      ['out', 'Jack Schliewe · AI developer & security engineer · Baton Rouge, LA'],
      ...(facts ? [
        ['cmd', 'ref search "who already built this?"'],
        ['out', `${n(facts.refs)} refs · ${n(facts.topics)} topics · catalog built ${facts.built}`, '[OK]'],
      ] : []),
    ],
  });

  return (
    <main className="home">
      <JsonLd data={personJsonLd()} />
      <header className="hero">
        <div className="hero-in" style={{ '--boot': boot.end }}>
          <div className="bootlog">{boot.rows}</div>
          <h1>I build custom, secure hardware and software.</h1>
          <FlowText text={INTRO} />
          <p className="hint muted">Press ~ or tap <a href="#terminal">Terminal</a>.</p>
          <nav className="cta" aria-label="Start here">
            <a href={RADAR}>Open ref-radar</a>
            <a href="#work">Work</a>
            <a href="#projects">Projects</a>
            <a href="#terminal">Terminal</a>
            <a href="/blog">Blog</a>
            <a href="#contact">Contact</a>
          </nav>
        </div>
      </header>

      <Section id="ref-radar" num="01" title="ref-radar">
        <p className="big">Prior art for coding agents.</p>
        <p className="lead">
          Context7 tells your agent how to call a library. ref-radar tells it who already built the thing,
          where to start reading, and whether it can reuse the code. New refs go in every day.
        </p>
        <a className="universe" href={`${RADAR}/universe`}>
          {UNIVERSE ? <img className="shot" src={UNIVERSE} alt="" loading="lazy" decoding="async" /> : <span className="orb" aria-hidden="true" />}
          <span>Open the universe →</span>
        </a>
        {facts && <RadarStats facts={{ refs: facts.refs, repos: facts.repos, papers: facts.papers, topics: facts.topics, built: facts.built }} />}
        <div className="term">
          <p className="term-bar"><span>Claude Code</span><span className="muted">No install and no account.</span></p>
          <pre><code><span className="muted">$ </span>claude mcp add --transport http ref-radar {RADAR}/mcp</code></pre>
          <More label="Other clients and plain files"><p className="muted small">For Codex, Gemini CLI, Cursor or any other MCP client, point it at <code>{RADAR}/mcp</code>. The catalog is also plain files: <a href={`${RADAR}/llms.txt`}>llms.txt</a> and <a href={`${RADAR}/catalog.json`}>catalog.json</a>.</p></More>
        </div>
        {facts?.hits.length > 0 && (
          <More label="See a real answer from search_refs">
          <div className="term">
            <p className="term-bar"><span>search_refs</span><span className="muted">A real answer from the last build.</span></p>
            <pre><code>
              <span className="muted">&gt; </span>{SAMPLE}{'\n'}
              {facts.hits.map((r) => (
                <span key={r.id}>{'\n'}<a href={`${RADAR}/ref/${r.id.replace(':', '/')}/`}>{r.id}</a>{'  '}<span className={`reuse-${r.reuse}`}>{r.reuse}</span> <span className="muted">{[r.lang, r.license, r.maturity].filter(Boolean).join(' · ')}</span>{'\n'}<span className="muted">  {r.why}</span>{'\n'}</span>
              ))}
            </code></pre>
          </div>
          </More>
        )}
        <More label="What the four tools do">
        <ol className="tools">
          {TOOLS.map(([tool, does]) => <li key={tool}><code>{tool}</code><span>{does}</span></li>)}
        </ol>
        </More>
        <nav className="cta" aria-label="ref-radar">
          <a href={RADAR}>Open ref-radar</a>
          <a href={`${RADAR}/add`}>Suggest a ref</a>
          <a href="https://github.com/thecandylane/ref-radar-data">Nightly export</a>
        </nav>
      </Section>

      <Section id="work" num="02" title="Work">
        <ul className="jobs">
          {WORK.map((j) => (
            <li key={j.org}>
              <h3>{j.role} <span className="muted">@</span> {j.href ? <a className="org" href={j.href}>{j.org}</a> : <span className="org">{j.org}</span>}</h3>
              <p className="when muted">{j.when}</p>
              <p className="what">{j.what}</p>
              {j.points.length > 0 && <ul>{j.points.slice(0, SHOWN).map((p) => <li key={p}>{p}</li>)}</ul>}
              {j.points.length > SHOWN && <More label={`${j.points.length - SHOWN} more`}><ul>{j.points.slice(SHOWN).map((p) => <li key={p}>{p}</li>)}</ul></More>}
              {j.more && <p className="what"><a href={j.more}>See FarmMind in Action →</a></p>}
            </li>
          ))}
        </ul>
        <More label="Before that"><p className="what">{PRIOR}</p></More>
      </Section>

      <Section id="projects" num="03" title="Projects">
        <div className="cards">{FIRST.map(card)}</div>
        <More label={`${REST.length} more projects`}><div className="cards">{REST.map(card)}</div></More>
      </Section>

      <Section id="about" num="04" title="About">
        <div className="about">
          <p>{ABOUT[0]}</p>
          <More label="Talks, volunteering and how I work">{ABOUT.slice(1).map((p) => <p key={p}>{p}</p>)}</More>
        </div>
      </Section>

      <Section id="security" num="05" title="Security">
        <Facts rows={SECURITY} />
      </Section>

      <Section id="education" num="06" title="Education">
        <Facts rows={EDUCATION.slice(0, 1)} />
        <More label="Scholarships, clubs, coursework and earlier schools"><Facts rows={EDUCATION.slice(1)} /></More>
        <More label={`${CERTS.length} certifications`}>
          <Facts rows={CERTS.map(([name, when, id]) => [name, <>{when}{id && <> · credential ID <code>{id}</code></>}</>])} />
        </More>
      </Section>

      <Section id="writing" num="07" title="Writing">
        <ul className="posts">
          {posts.slice(0, 3).map((p) => (
            <li key={p.slug}><a href={`/blog/${p.slug}`}><time className="muted">{p.date}</time><span>{p.title}</span></a></li>
          ))}
        </ul>
        <nav className="cta"><a href="/blog">All posts</a></nav>
      </Section>

      <Section id="contact" num="08" title="Contact">
        <p className="lead">Email is the best way to reach me.</p>
        <ul className="facts pairs">
          {CONTACT.map(([k, v, href]) => <li key={k}><span>{k}</span><a href={href}>{v}</a></li>)}
        </ul>
      </Section>

      <footer className="foot muted small">© 2026 Jack Schliewe · Baton Rouge, LA</footer>
    </main>
  );
}
