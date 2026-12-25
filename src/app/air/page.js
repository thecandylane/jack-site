import { pageMeta } from '@/lib/site';
import Air from '@/components/air/Air';
import '../music/music.css';
import './air.css';

export const metadata = pageMeta({
  title: 'Air guitar',
  description: 'Play guitar with your hands in front of your camera: chords, single notes, slurs and bends. The picture never leaves your computer.',
  path: '/air',
});

export default function AirPage() {
  return (
    <main className="wrap you mu-page">
      <p className="back">$ strum --no-guitar</p>
      <h1 className="you-h">Air guitar</h1>
      <p className="lede">
        Your camera follows your hands, and your hands play a guitar. There is nothing to set: strum and you hear chords, pick
        and you hear single notes. The picture never leaves your computer.
      </p>
      <Air />
    </main>
  );
}
