import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUILT_WITH } from './built-with.js';

const json = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));

test('/built-with names every package of this site, with the license the package itself states', () => {
  const { dependencies, devDependencies } = json('package.json'), { packages } = json('package-lock.json');
  const items = BUILT_WITH.flatMap((s) => s.items), named = items.flatMap((i) => i.pkgs ?? []);
  assert.deepEqual(named.toSorted(), Object.keys({ ...dependencies, ...devDependencies }).sort());
  for (const i of items) for (const p of i.pkgs ?? []) assert.equal(packages[`node_modules/${p}`].license, i.license, p);
  for (const i of items) assert.match(i.href, /^https:\/\//, i.name);
  assert.equal(new Set(BUILT_WITH.map((s) => s.id)).size, BUILT_WITH.length);
});
