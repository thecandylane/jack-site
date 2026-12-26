import FlowText from '@/components/FlowText';
import JsonLd from '@/components/JsonLd';
import Pills from '@/components/Pills';
import { RADAR, INTRO, ABOUT, TOOLS, WORK, PRIOR, SECURITY, EDUCATION, CERTS, CONTACT } from '@/lib/home';
import { personJsonLd } from '@/lib/jsonld';
import { allPosts } from '@/lib/posts';
import { radarFacts, SAMPLE } from '@/lib/radar';
import { PROJECTS } from '@/lib/site';
import './og.css';

// The home page as it was before the city, with the words of today: the blue pill (Pills.js) leads here. It keeps the
// layout's metadata, so for a search engine it is the same page as `/`. The section ids are those of `/`, so a link such as /#work works on both.
export const dynamic = 'force-static'; // built once per deploy: reads src/content and ref-radar at build

const n = (x) => x.toLocaleString('en-US');

const Section = ({ id, num, title, children }) => (
  <section id={id} className="sec reveal">
    <h2 className="sec-h"><span className="muted">{num} /</span> {title}</h2>
    {children}
  </section>
);
const Facts = ({ rows }) => <ul className="facts">{rows.map(([k, v]) => <li key={k}><span>{k}</span><span className="muted">{v}</span></li>)}</ul>;

/** The hero's terminal lines: commands type themselves in turn, and each answer appears after its command. */
function bootLog(lines) {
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

export default async function Og() {
  const [facts, posts] = await Promise.all([radarFacts(), allPosts()]);
  const boot = bootLog([
    ['cmd', 'whoami'],
    ['out', 'Jack Schliewe · Software engineer · Baton Rouge, LA'],
    ...(facts ? [
      ['cmd', 'ref search "who already built this?"'],
      ['out', `${n(facts.refs)} refs · ${n(facts.topics)} topics · catalog built ${facts.built}`, '[OK]'],
    ] : []),
  ]);

  return (
    <main className="home">
      <JsonLd data={personJsonLd()} />
      <header className="hero" id="top">
        <div className="hero-in" style={{ '--boot': boot.end }}>
          <div className="bootlog">{boot.rows}</div>
          <h1>I build custom, secure hardware and software.</h1>
          <FlowText text={INTRO} />
          <p className="hint muted">Press ~ for the terminal.</p>
          <nav className="cta" aria-label="Start here">
            <a href={RADAR}>Open ref-radar</a>
            <a href="#work">Work</a>
            <a href="#projects">Projects</a>
            <a href="#terminal">Terminal</a>
            <a href="/blog">Blog</a>
            <a href="#contact">Contact</a>
          </nav>
          <Pills took="blue" />
        </div>
      </header>

      <Section id="ref-radar" num="01" title="ref-radar">
        <p className="big">Prior art for coding agents.</p>
        <p className="lead">
          Context7 tells your agent how to call a library. ref-radar tells it who already built the thing,
          where to start reading, and whether it can reuse the code. New refs go in every day.
        </p>
        {facts && (
          <dl className="stats">
            {['refs', 'repos', 'papers', 'topics'].map((k) => <div key={k}><dt>{k[0].toUpperCase() + k.slice(1)}</dt><dd>{n(facts[k])}</dd></div>)}
          </dl>
        )}
        {facts && <p className="muted small built">These numbers are from {facts.built}.</p>}
        <div className="term">
          <p className="term-bar"><span>Claude Code</span><span className="muted">No install and no account.</span></p>
          <pre><code><span className="muted">$ </span>claude mcp add --transport http ref-radar {RADAR}/mcp</code></pre>
        </div>
        {facts?.hits.length > 0 && (
          <div className="term">
            <p className="term-bar"><span>search_refs</span><span className="muted">A real answer from the last build.</span></p>
            <pre><code>
              <span className="muted">&gt; </span>{SAMPLE}{'\n'}
              {facts.hits.map((r) => (
                <span key={r.id}>{'\n'}<a href={`${RADAR}/ref/${r.id.replace(':', '/')}/`}>{r.id}</a>{'  '}<span className="muted">{[r.reuse, r.lang, r.license, r.maturity].filter(Boolean).join(' · ')}</span>{'\n'}<span className="muted">  {r.why}</span>{'\n'}</span>
              ))}
            </code></pre>
          </div>
        )}
        <ol className="tools">{TOOLS.map(([tool, does]) => <li key={tool}><code>{tool}</code><span>{does}</span></li>)}</ol>
        <nav className="cta" aria-label="ref-radar">
          <a href={RADAR}>Open ref-radar</a>
          <a href={`${RADAR}/add`}>Suggest a ref</a>
        </nav>
      </Section>

      <Section id="work" num="02" title="Work">
        <ul className="jobs">
          {WORK.map((j) => (
            <li key={j.org}>
              <h3>{j.role} <span className="muted">@</span> {j.href ? <a className="org" href={j.href}>{j.org}</a> : <span className="org">{j.org}</span>}</h3>
              <p className="when muted">{j.when}</p>
              <p className="what">{j.what}</p>
              {j.points.length > 0 && <ul>{j.points.map((p) => <li key={p}>{p}</li>)}</ul>}
              {j.more && <p className="what"><a href={j.more}>See FarmMind in Action</a></p>}
            </li>
          ))}
        </ul>
        <p className="muted small">{PRIOR}</p>
      </Section>

      <Section id="projects" num="03" title="Projects">
        <div className="cards">
          {PROJECTS.map((p) => (
            <article key={p.name} className="card">
              <p className="muted small">{p.kind}</p>
              <h3>{p.name}</h3>
              <p>{p.what}</p>
              <p className="muted small">{p.stack}</p>
              {p.href && <a className="go" href={p.href}>{p.go}</a>}
            </article>
          ))}
        </div>
      </Section>

      <Section id="about" num="04" title="About"><div className="about">{ABOUT.map((p) => <p key={p}>{p}</p>)}</div></Section>
      <Section id="security" num="05" title="Security"><Facts rows={SECURITY} /></Section>
      <Section id="education" num="06" title="Education">
        <Facts rows={EDUCATION} />
        <h3 className="sub">Certifications</h3>
        <Facts rows={CERTS.map(([name, when, id]) => [name, id ? `${when} · credential ID ${id}` : when])} />
      </Section>

      <Section id="writing" num="07" title="Writing">
        <ul className="posts">{posts.slice(0, 5).map((p) => <li key={p.slug}><a href={`/blog/${p.slug}`}><time className="muted">{p.date}</time><span>{p.title}</span></a></li>)}</ul>
        <nav className="cta" aria-label="Blog"><a href="/blog">All posts</a></nav>
      </Section>

      <Section id="contact" num="08" title="Contact">
        <p className="lead">Email is the best way to reach me.</p>
        <ul className="facts">{CONTACT.map(([k, v, href]) => <li key={k}><span>{k}</span><a href={href}>{v}</a></li>)}</ul>
      </Section>

      <footer className="foot muted small">© 2026 Jack Schliewe · Baton Rouge, LA</footer>
    </main>
  );
}
