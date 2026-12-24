import { pageMeta } from '@/lib/site';
import Music from '@/components/music/Music';
import './music.css';

export const metadata = pageMeta({
  title: 'Music',
  description: 'A synth and a pedal board in your browser. Wire modules together, plug in a guitar, or write your own pedal in Faust.',
  path: '/music',
});

export default function MusicPage() {
  return (
    <main className="wrap you mu-page">
      <p className="back">$ patch --live</p>
      <h1 className="you-h">Music</h1>
      <p className="lede">
        Wire up a synth, stomp on pedals, or write your own in code. All the sound is made in your browser, and nothing you
        play is sent. The board you change is kept in this tab, so the air guitar opens it too.
      </p>
      <Music />
    </main>
  );
}
