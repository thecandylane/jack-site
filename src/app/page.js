import fs from 'node:fs';
import City from '@/components/City';
import JsonLd from '@/components/JsonLd';
import Pills from '@/components/Pills';
import RadarStats from '@/components/RadarStats';
import { RADAR, INTRO, ABOUT, TOOLS, WORK, PRIOR, SECURITY, EDUCATION, CERTS, CONTACT } from '@/lib/home';
import { personJsonLd } from '@/lib/jsonld';
import { allPosts } from '@/lib/posts';
import { radarFacts, SAMPLE } from '@/lib/radar';
import { PROJECTS } from '@/lib/site';
import './city.css';

export const dynamic = 'force-static'; // built once per deploy: reads src/content, public/city and ref-radar at build

/** What the page itself needs of the city that scripts/city.mjs drew up; null when there is none. */
function cityPlan() {
  try {
    const { refs, fields } = JSON.parse(fs.readFileSync('public/city/plan.json', 'utf8'));
    return { refs, fields: fields.map(({ key, name, color }) => ({ key, name, color })) };
  } catch { return null; }
}

/** One sheet of words. `at` is the place in the city it is about, which the camera flies to: a field, 'town' or 'all'. */
const Sheet = ({ id, at, title, wide, children }) => (
  <section id={id} data-at={at} className={wide ? 'wide' : undefined}>
    <div className="sheet">{title && <h2>{title}</h2>}{children}</div>
  </section>
);
/** Everything that is one tap away. Native, so it works without scripts and find-in-page opens it. */
const More = ({ label, children }) => <details><summary>{label}</summary>{children}</details>;
const Facts = ({ rows }) => <dl className="rows">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
const Points = ({ of }) => <ul>{of.map((p) => <li key={p}>{p}</li>)}</ul>;

const SHOWN = 2; // points of a job that show before "more"
const JOBS_AT = ['earth', 'computing', 'education', 'business', 'computing']; // the island each job belongs to, in WORK's order

const Job = ({ role, org, href, when, what, points, more }) => (
  <>
    <h3>{role}, {href ? <a href={href}>{org}</a> : org}</h3>
    <p className="soft">{when}</p>
    <p>{what}</p>
    {points.length > 0 && <Points of={points.slice(0, SHOWN)} />}
    {points.length > SHOWN && <More label={`${points.length - SHOWN} more`}><Points of={points.slice(SHOWN)} /></More>}
    {more && <p><a href={more}>See FarmMind in Action</a></p>}
  </>
);

const Project = ({ name, kind, img, fit, what, more, stack, href, go }) => (
  <article>
    {img && <img className={fit} src={img} alt="" loading="lazy" decoding="async" width="320" height="180" />}
    <div>
      <h3>{name}</h3>
      <p className="soft">{kind}</p>
      <p>{what}</p>
      <More label="More"><p>{more}</p><p className="soft">{stack}</p></More>
      {href && <p><a href={href}>{go}</a></p>}
    </div>
  </article>
);

/** A question to ref-radar and what it answered when this page was built. */
const Answer = ({ hits }) => (
  <pre><code>
    &gt; {SAMPLE}{'\n'}
    {hits.map((r) => <span key={r.id}>{'\n'}<a href={`${RADAR}/ref/${r.id.replace(':', '/')}/`}>{r.id}</a>  {[r.reuse, r.lang, r.license, r.maturity].filter(Boolean).join(' · ')}{'\n'}  {r.why}{'\n'}</span>)}
  </code></pre>
);

export default async function Home() {
  const [facts, posts] = await Promise.all([radarFacts(), allPosts()]), plan = cityPlan();
  return (
    <>
      {plan && <City {...plan} />}
      <main className="city-page">
        <JsonLd data={personJsonLd()} />
        <Sheet id="top" at="town">
          <p className="soft">Jack Schliewe · Software engineer · Baton Rouge, LA</p>
          <h1>I build custom, secure hardware and software.</h1>
          <p className="intro">{INTRO}</p>
          {plan && <Pills took="red" />}
        </Sheet>

        <Sheet id="ref-radar" at="ai" title="Prior art for coding agents">
          <p>
            Context7 tells your agent how to call a library. ref-radar tells it who already built the thing,
            where to start reading, and whether it can reuse the code. New refs go in every day.
          </p>
          {facts && <RadarStats facts={{ refs: facts.refs, repos: facts.repos, papers: facts.papers, topics: facts.topics, built: facts.built }} />}
          <pre><code>claude mcp add --transport http ref-radar {RADAR}/mcp</code></pre>
          <More label="Other clients and plain files"><p>For Codex, Gemini CLI, Cursor or any other MCP client, point it at <code>{RADAR}/mcp</code>. The catalog is also plain files: <a href={`${RADAR}/llms.txt`}>llms.txt</a>, <a href={`${RADAR}/catalog.json`}>catalog.json</a> and a <a href="https://github.com/thecandylane/ref-radar-data">nightly export</a>.</p></More>
          {facts?.hits.length > 0 && <More label="See a real answer from search_refs"><Answer hits={facts.hits} /></More>}
          <More label="What the four tools do"><Facts rows={TOOLS} /></More>
          <p className="links"><a href={RADAR}>Open ref-radar</a> <a href={`${RADAR}/universe`}>Open the universe</a> <a href={`${RADAR}/add`}>Suggest a ref</a></p>
        </Sheet>

        {WORK.map((job, i) => (
          <Sheet key={job.org} id={i ? undefined : 'work'} at={JOBS_AT[i]} title={i ? undefined : 'Work'}>
            <Job {...job} />
            {i === WORK.length - 1 && <More label="Before that"><p>{PRIOR}</p></More>}
          </Sheet>
        ))}

        <Sheet id="projects" at="apps" title="Projects" wide>
          <div className="projects">{PROJECTS.map((p) => <Project key={p.name} {...p} />)}</div>
        </Sheet>

        <Sheet id="security" at="cybersecurity" title="Security"><Facts rows={SECURITY} /></Sheet>

        <Sheet id="about" at="creative" title="About">
          <p>{ABOUT[0]}</p>
          <More label="Talks, volunteering and how I work">{ABOUT.slice(1).map((p) => <p key={p}>{p}</p>)}</More>
        </Sheet>

        <Sheet id="education" at="education" title="Education">
          <Facts rows={EDUCATION.slice(0, 1)} />
          <More label="Scholarships, clubs, coursework and earlier schools"><Facts rows={EDUCATION.slice(1)} /></More>
          <More label={`${CERTS.length} certifications`}><Facts rows={CERTS.map(([name, when, id]) => [name, id ? `${when} · credential ID ${id}` : when])} /></More>
        </Sheet>

        <Sheet id="writing" at="software" title="Writing">
          <ul className="writing">{posts.slice(0, 3).map((p) => <li key={p.slug}><a href={`/blog/${p.slug}`}>{p.title}</a> <time>{p.date}</time></li>)}</ul>
          <p><a href="/blog">All posts</a></p>
        </Sheet>

        <Sheet id="contact" at="all" title="Contact">
          <p>Email is the best way to reach me.</p>
          <Facts rows={CONTACT.map(([k, v, href]) => [k, <a key={k} href={href}>{v}</a>])} />
        </Sheet>
        <footer>© 2026 Jack Schliewe · Baton Rouge, LA</footer>
      </main>
    </>
  );
}
