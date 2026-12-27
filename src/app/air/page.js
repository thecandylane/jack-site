import { pageMeta } from '@/lib/site';
import BuiltWith from '@/components/BuiltWith';
import Air from '@/components/air/Air';
import '../music/music.css';
import './air.css';

export const metadata = pageMeta({
  title: 'Air guitar',
  description: 'Play guitar with your hands in front of your camera: chords, single notes, slurs and bends.',
  path: '/air',
});

export default function AirPage() {
  return (
    <main className="wrap you mu-page">
      <p className="back">$ strum --no-guitar</p>
      <h1 className="you-h">Air guitar <span className="air-exp">experimental</span></h1>
      <p className="lede">
        Play guitar with your hands in front of your camera. The picture never leaves your computer.
      </p>
      <Air />
      <BuiltWith id="air" />
    </main>
  );
}
