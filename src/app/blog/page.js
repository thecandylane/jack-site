import { pageMeta } from '@/lib/site';
import { allPosts } from '@/lib/posts';

export const metadata = pageMeta({
  title: 'Blog',
  description: 'Things I built, took apart or tested.',
  path: '/blog',
});

export default async function Blog() {
  const posts = await allPosts();
  return (
    <main className="wrap index">
      <p className="back">$ ls -t ~/blog</p>
      <h1>blog</h1>
      <p className="lede">
        Things I built, took apart or tested. The repo cards come from{' '}
        <a href="https://ref.lookit.space/" style={{ color: 'var(--accent)' }}>ref-radar</a>.
      </p>
      <ul>
        {posts.map((p) => (
          <li key={p.slug}>
            <a href={`/blog/${p.slug}`}>
              <time className="muted" dateTime={p.date}>{p.date}</time>
              <div>
                <h2>{p.title}</h2>
                <p>{p.lede}</p>
                <p>{p.audience === 'general' ? 'for everyone' : p.tags?.map((t) => `#${t}`).join(' ')} · {p.minutes} min read</p>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
