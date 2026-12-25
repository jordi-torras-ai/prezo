import { fixture } from './fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { parseHTML } from 'linkedom';
import { compile, validateConfig } from '../dist/compiler.js';
import { canvasBackgroundBounds } from '../dist/geometry.js';

test('background motion defaults to fixed and validates the selected mode', () => {
  const config = { version: 1, title: 'Example', slides: [{ id: 'one', source: 'one.md', template: 'text' }] };
  assert.equal(validateConfig(config).background.mode, 'fixed');
  assert.equal(validateConfig({ ...config, background: { mode: 'canvas' } }).background.mode, 'canvas');
  assert.throws(() => validateConfig({ ...config, background: { mode: 'unknown' } }), /background.mode/);
});

test('canvas backgrounds belong to the moving world and fixed backgrounds stay in the viewport', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'prezo-background-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await fixture(t, directory, 'background');
  const { document } = parseHTML((await compile(directory)).html);
  assert.equal(document.getElementById('backdrop').parentElement.id, 'canvas-background');
  assert.equal(document.getElementById('canvas-background').parentElement.id, 'world');
  assert.match(document.getElementById('backdrop').getAttribute('style'), /data:image\/png;base64,/);
  const file = path.join(directory, 'presentation.json');
  const config = JSON.parse(await readFile(file, 'utf8'));
  config.background.mode = 'fixed';
  await writeFile(file, JSON.stringify(config));
  const fixed = parseHTML((await compile(directory)).html).document;
  assert.equal(fixed.getElementById('backdrop').parentElement.id, 'viewport');
  assert.equal(fixed.getElementById('canvas-background'), null);
});

test('canvas background covers viewport corners along rotated, zoomed camera transitions', () => {
  const viewport = { width: 390, height: 844 };
  const cameras = [{ x: 0, y: 0, angle: 0, scale: .15 }, { x: 2300, y: 1500, angle: 135, scale: .5 }];
  const bounds = canvasBackgroundBounds(cameras, viewport);
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = cameras[0].x * (1 - t) + cameras[1].x * t;
    const y = cameras[0].y * (1 - t) + cameras[1].y * t;
    const scale = Math.exp(Math.log(cameras[0].scale) * (1 - t) + Math.log(cameras[1].scale) * t) * .8;
    const angle = 135 * t * Math.PI / 180;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const dx = sx * viewport.width / (2 * scale), dy = sy * viewport.height / (2 * scale);
      const px = x + Math.cos(angle) * dx - Math.sin(angle) * dy;
      const py = y + Math.sin(angle) * dx + Math.cos(angle) * dy;
      assert.ok(px >= bounds.x && px <= bounds.x + bounds.width);
      assert.ok(py >= bounds.y && py <= bounds.y + bounds.height);
    }
  }
});
