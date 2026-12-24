// Draws up the city for the home page before each build: reads ref-radar's public catalog and writes public/city/.
// If ref-radar does not answer, the last city stays; with none at all the home page is built without it.
// node scripts/city.mjs [--keep] [catalog.json taxonomy.json]; --keep does nothing when there already is a city.
import fs from 'node:fs';
import path from 'node:path';
import { pack, planCity } from '../src/lib/city-plan.mjs';

const OUT = path.join(import.meta.dirname, '../public/city'), SITE = 'https://ref.lookit.space';
const [catFile, taxFile] = process.argv.slice(2).filter((a) => a !== '--keep');
const load = async (file, name) => {
  if (file) return JSON.parse(fs.readFileSync(file));
  const res = await fetch(`${SITE}/${name}.json`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
};

if (!process.argv.includes('--keep') || !fs.existsSync(`${OUT}/plan.json`)) {
  try {
    const { buildings, ...plan } = planCity(await load(catFile, 'catalog'), await load(taxFile, 'taxonomy'));
    const topics = Object.keys(plan.topics);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(`${OUT}/buildings.bin`, pack(buildings));
    fs.writeFileSync(`${OUT}/names.json`, JSON.stringify({ ids: buildings.map((b) => b.r.id), topics: Object.values(plan.topics), topic: buildings.map((b) => topics.indexOf(b.topic)) }));
    delete plan.topics;
    fs.writeFileSync(`${OUT}/plan.json`, JSON.stringify(plan));
    console.log(`city: ${plan.refs} buildings on ${plan.blocks.length} blocks, ${plan.w} x ${plan.d}, ${plan.lines.length} train lines, ${plan.cars.length} cars, ${plan.boats.length} boat routes, ${plan.cranes.length} cranes`);
  } catch (e) {
    console.warn(`city: not updated (${e.message})${fs.existsSync(`${OUT}/plan.json`) ? ', the last one stays' : ''}`);
  }
}
