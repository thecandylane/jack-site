import { packPatch } from '@/lib/music/patch';
import { STARTERS } from '@/lib/music/starters';

/** A link that opens a ready-made board on /music, for posts. Packed at build, so it always holds the board as it is now. */
export default async function PlayBoard({ name }) {
  const s = STARTERS.find((x) => x.name === name);
  if (!s) throw new Error(`There is no board called ${name}.`);
  return <a href={`/music#p=${await packPatch(s.make())}`}>Play the {name} board</a>; // a plain link: /music needs its own microphone policy
}
