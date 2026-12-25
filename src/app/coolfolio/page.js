import Coolfolio from '@/components/Coolfolio';
import { PROJECTS, pageMeta } from '@/lib/site';

export const dynamic = 'force-static';

export const metadata = pageMeta({
  title: 'Coolfolio',
  description: 'The 2024 portfolio of Jack Schliewe, where the cards slide away from the pointer, with the projects of today.',
  path: '/coolfolio',
});

export default function Page() {
  return (
    <main className="wrap coolfolio">
      <img className="concert" src="/coolfolio/background.webp" alt="" />
      <p className="back">$ coolfolio</p>
      <h1 className="you-h">Coolfolio</h1>
      <p className="lead">This was my portfolio in 2024, a wall of cards over a concert. The projects are the ones I have now. Try to click a card.</p>
      <Coolfolio>
        {PROJECTS.map((p) => (
          <article key={p.name} className="card">
            <p className="muted small">{p.kind}</p>
            <h2>{p.name}</h2>
            <p>{p.what}</p>
            {p.href && <a className="go" href={p.href}>{p.go} →</a>}
          </article>
        ))}
      </Coolfolio>
    </main>
  );
}
