import { fixture } from './fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { parseHTML } from 'linkedom';
import { compile, validateConfig } from '../dist/compiler.js';

const base = { version: 1, title: 'Logo test', slides: [{ id: 'one', source: 'one.md', template: 'text' }] };
test('logos accept edges and corners, with sensible defaults and checked dimensions', () => {
  assert.equal(validateConfig(base).logo, undefined);
  assert.equal(validateConfig({ ...base, logo: false }).logo, undefined);
  const defaults = validateConfig({ ...base, logo: { src: 'assets/logo.svg' } }).logo;
  assert.equal(defaults.position, 'top-right');
  assert.equal(defaults.width, 140);
  for (const position of ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right']) {
    assert.equal(validateConfig({ ...base, logo: { src: 'logo.svg', position } }).logo.position, position);
  }
  for (const patch of [{ position: 'middle' }, { width: 0 }, { margin: -1 }, { src: '' }, { alt: false }]) {
    assert.throws(() => validateConfig({ ...base, logo: { src: 'logo.svg', ...patch } }));
  }
});

test('custom logo is embedded outside the moving world and remains independent of Prezo branding', async t => {
  const { html, stops } = await compile(await fixture(t));
  const { document } = parseHTML(html);
  const logo = document.getElementById('presentation-logo');
  assert.ok(logo);
  assert.match(logo.src, /^data:image\/svg\+xml;base64,/);
  assert.equal(logo.getAttribute('data-position'), 'top-right');
  assert.equal(logo.closest('#world'), null);
  assert.equal(logo.hasAttribute('data-attention'), false);
  assert.equal(document.querySelector('.topbar'), null);
  assert.equal(stops, 24);
});

test('logo can be removed and missing logo assets fail with the actual path', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'prezo-logo-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await fixture(t, directory);
  const file = path.join(directory, 'presentation.json');
  const config = JSON.parse(await readFile(file, 'utf8'));
  config.logo = false;
  await writeFile(file, JSON.stringify(config));
  assert.equal(parseHTML((await compile(directory)).html).document.querySelector('#presentation-logo'), null);
  config.logo = { src: 'assets/missing-logo.svg' };
  await writeFile(file, JSON.stringify(config));
  await assert.rejects(compile(directory), /Asset not found.*missing-logo.svg/);
});
