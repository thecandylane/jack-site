import { pageMeta } from '@/lib/site';
import Pong from '@/components/Pong';

export const metadata = pageMeta({ title: 'Pong', description: 'Pong, first written in Python in 2023, now playable in the browser.', path: '/pong' });

export default function PongPage() {
  return (
    <main className="wrap you">
      <p className="back">$ pong</p>
      <h1 className="you-h">Pong</h1>
      <p className="lede">I made this in Python in 2023. Now you can play it here.</p>
      <Pong />
    </main>
  );
}
