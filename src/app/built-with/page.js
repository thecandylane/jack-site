import { PROJECTS, pageMeta } from '@/lib/site';
import { BUILT_WITH } from '@/lib/built-with';

export const dynamic = 'force-static';

export const metadata = pageMeta({
  title: 'Built with',
  description: 'The software behind this site, the music page, the air guitar, ref-radar and my projects.',
  path: '/built-with',
});

export default function BuiltWithPage() {
  return (
    <main className="wrap you">
      <p className="back">$ cat package.json</p>
      <h1 className="you-h">Built with</h1>
      <p className="lede">The software behind this site, ref-radar and my projects.</p>
      {BUILT_WITH.map((s) => (
        <section key={s.id} id={s.id} className="fp">
          <h2 className="sec-h">{s.title}</h2>
          <ul className="facts">
            {s.items.map((i) => (
              <li key={i.name}><a href={i.href}>{i.name}</a><span>{i.what}{i.license && <span className="muted small"> · {i.license}</span>}</span></li>
            ))}
          </ul>
        </section>
      ))}
      <section id="projects" className="fp">
        <h2 className="sec-h">Projects</h2>
        <ul className="facts">
          {PROJECTS.map((p) => <li key={p.name}>{p.href ? <a href={p.href}>{p.name}</a> : <span>{p.name}</span>}<span>{p.stack}</span></li>)}
        </ul>
      </section>
    </main>
  );
}
