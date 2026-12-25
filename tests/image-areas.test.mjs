import { fixture } from './fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { parseHTML } from 'linkedom';
import { compile, validateConfig } from '../dist/compiler.js';

const base = { version: 1, title: 'Image detail', slides: [{ id: 'picture', source: 'picture.md', template: 'image', imageAreas: { 'main-1': [{ id: 'detail', x: 10, y: 20, width: 30, height: 40 }] } }] };
test('image rectangles validate percentages, required dimensions, and unique IDs', () => {
  const config = validateConfig(base);
  assert.equal(config.slides[0].imageAreas['main-1'][0].label, 'detail');
  for (const patch of [{ x: -1 }, { width: 0 }, { x: 80, width: 30 }, { y: 95, height: 10 }, { height: undefined }]) {
    const c = structuredClone(base);
    Object.assign(c.slides[0].imageAreas['main-1'][0], patch);
    assert.throws(() => validateConfig(c));
  }
  const duplicate = structuredClone(base);
  duplicate.slides[0].imageAreas['main-1'].push({ ...duplicate.slides[0].imageAreas['main-1'][0] });
  assert.throws(() => validateConfig(duplicate), /unique within the image/);
});

test('image stop is followed by named areas in order, with safe labels and percentage positions', async t => {
  const { html } = await compile(await fixture(t));
  const { document } = parseHTML(html);
  const figure = document.querySelector('#slide-picture-details figure');
  assert.deepEqual([...figure.querySelectorAll('[data-image-area]')].map(el => el.getAttribute('data-attention')), ['main-1:explore', 'main-1:connect', 'main-1:share']);
  assert.equal(figure.getAttribute('data-attention'), 'main-1');
  assert.equal(figure.querySelector('.image-surface').querySelectorAll('img').length, 1);
  assert.match(figure.querySelector('[data-image-area]').getAttribute('style'), /left:7%;top:23%;width:22%;height:55%/);
});

test('image-area targets must reference a standalone image, and can participate in custom order', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'prezo-areas-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await fixture(t, directory);
  const file = path.join(directory, 'presentation.json');
  const config = JSON.parse(await readFile(file, 'utf8'));
  const slide = config.slides.at(-1);
  slide.imageAreas['main-1'][0].label = '<Focus> & detail';
  slide.attention = ['main-1:share', 'main-1:explore'];
  await writeFile(file, JSON.stringify(config));
  const { document } = parseHTML((await compile(directory)).html);
  assert.equal(document.querySelector('[data-attention="main-1:explore"]').getAttribute('aria-label'), '<Focus> & detail');
  assert.equal(document.querySelectorAll('#slide-picture-details [data-attention]').length, 2);
  slide.imageAreas = { 'main-404': slide.imageAreas['main-1'] };
  await writeFile(file, JSON.stringify(config));
  await assert.rejects(compile(directory), /must refer to a standalone image/);
});
