import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { validateConfig, compile } from '../dist/compiler.js';

const base = { version: 1, title: 'Transitions', slides: [{ id: 'one', source: 'one.md', template: 'text' }] };

test('entrances are opt-in with bounded duration and stagger', () => {
  assert.equal(validateConfig(base).entrance, undefined);
  assert.equal(validateConfig({ ...base, entrance: false }).entrance, undefined);
  assert.deepEqual(validateConfig({ ...base, entrance: {} }).entrance, { duration: 450, stagger: 180 });
  for (const entrance of [true, { duration: -1 }, { stagger: 3001 }, { duration: 'fast' }]) {
    assert.throws(() => validateConfig({ ...base, entrance }), /entrance/);
  }
});

test('existing presentations retain contextual transitions and direct mode is opt-in', () => {
  assert.equal(validateConfig(base).transition.betweenDetails, 'context');
  assert.equal(validateConfig({ ...base, transition: { betweenDetails: 'direct' } }).transition.betweenDetails, 'direct');
  for (const betweenDetails of ['instant', '', false, 1]) {
    assert.throws(() => validateConfig({ ...base, transition: { betweenDetails } }), /transition.betweenDetails/);
  }
});

test('direct transition mode reaches the standalone player', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'prezo-transition-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, 'presentation.json'), JSON.stringify({ ...base, transition: { betweenDetails: 'direct' } }));
  await writeFile(path.join(directory, 'one.md'), '# One\n\nSome content.\n');
  const result = await compile(directory);
  const data = JSON.parse(result.html.match(/<script type="application\/json" id="prezo-data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.transition.betweenDetails, 'direct');
});
