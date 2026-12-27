import { pageMeta } from '@/lib/site';
import BuiltWith from '@/components/BuiltWith';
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
        Build a synth, stomp on pedals, or plug in your own guitar.
      </p>
      <Music />
      <BuiltWith id="music" />
    </main>
  );
}
