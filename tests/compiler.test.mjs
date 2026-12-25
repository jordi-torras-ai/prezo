import { fixture } from './fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseHTML } from 'linkedom';
import { compile, validateConfig } from '../dist/compiler.js';
import { fit, localFrame, shortestAngle } from '../dist/geometry.js';

const repo = path.resolve(import.meta.dirname, '..');
async function configAt(dir, edit) {
  const file = path.join(dir, 'presentation.json');
  const config = JSON.parse(await readFile(file, 'utf8'));
  edit(config); await writeFile(file, JSON.stringify(config));
}
test('compiler embeds the image and player, with bullet and whole-table stops', async t => {
  const result = await compile(await fixture(t));
  const { document } = parseHTML(result.html);
  assert.equal(result.config.slides.length, 5);
  assert.equal(result.stops, 24);
  assert.equal(document.querySelectorAll('[data-attention]').length, 18);
  assert.equal(document.querySelectorAll('table[data-attention]').length, 1);
  assert.equal(document.querySelectorAll('td[data-attention]').length, 0);
  const controlIds = [...document.querySelectorAll('.control-group button')].map(button => button.id);
  assert.deepEqual(controlIds.slice(-4), ['previous-slide', 'previous', 'next', 'next-slide']);
  const help = document.getElementById('help');
  assert.equal(help.getAttribute('aria-label'), 'Keyboard shortcuts');
  assert.equal(help.firstElementChild.tagName, 'DL');
  assert.match(document.querySelector('img').src, /^data:image\/svg\+xml;base64,/);
  assert.equal(document.querySelectorAll('script[src],link[rel="stylesheet"]').length, 0);
});
test('all twelve templates render, including three grouped cards', async t => {
  const { html } = await compile(await fixture(t, undefined, 'templates'));
  const { document } = parseHTML(html);
  assert.equal(document.querySelectorAll('.slide').length, 12);
  assert.equal(document.querySelectorAll('.card[data-attention]').length, 3);
  assert.equal(document.querySelectorAll('.card [data-attention]').length, 0);
});
test('missing assets and unknown regions fail with useful errors', async t => {
  const dir = await fixture(t);
  await rm(path.join(dir, 'assets/orbit.svg'));
  await assert.rejects(compile(dir), /Asset not found.*orbit.svg/);
  await writeFile(path.join(dir, 'slides/01-perspective.md'), '# Title\n\n## wrong\n\nHello');
  await assert.rejects(compile(dir), /unknown region "wrong"/);
});
test('reference-style Markdown images resolve and embed', async t => {
  const dir = await fixture(t);
  await writeFile(path.join(dir, 'slides/02-connections.md'), '# Connections\n\n## main\n\n- Hello\n\n## aside\n\n![Diagram][asset]\n\n[asset]: ../assets/orbit.svg');
  const { document } = parseHTML((await compile(dir)).html);
  assert.match(document.querySelector('img').src, /^data:image\/svg\+xml;base64,/);
});
test('raw HTML is sanitized and titles cannot break out of data or markup', async t => {
  const dir = await fixture(t);
  await configAt(dir, c => { c.title = '</script><script>alert(1)</script>'; });
  await writeFile(path.join(dir, 'slides/01-perspective.md'), '# Hello\n\n## main\n\n<script>alert(1)</script>\n\nSafe text.');
  const { document } = parseHTML((await compile(dir)).html);
  assert.equal(document.querySelectorAll('#slide-perspective script').length, 0);
  assert.equal(JSON.parse(document.getElementById('prezo-data').textContent).title, '</script><script>alert(1)</script>');
});
test('nonfinite frames, duplicate slide IDs and unknown templates are rejected', () => {
  const base = { version: 1, title: 'Demo', slides: [{ id: 'one', source: 'a.md', template: 'bullets' }] };
  assert.throws(() => validateConfig({ ...base, slides: [...base.slides, ...base.slides] }), /unique/);
  assert.throws(() => validateConfig({ ...base, slides: [{ ...base.slides[0], frame: { width: Infinity } }] }), /width/);
  assert.throws(() => validateConfig({ ...base, slides: [{ ...base.slides[0], template: 'unknown' }] }), /Unknown template/);
});
test('explicit attention order also omits unwanted stops', async t => {
  const dir = await fixture(t);
  await configAt(dir, c => { c.slides[0].attention = ['main-3', 'main-1']; });
  const result = await compile(dir);
  const { document } = parseHTML(result.html);
  assert.equal(document.querySelectorAll('#slide-perspective [data-attention]').length, 2);
  assert.deepEqual(JSON.parse(document.querySelector('#slide-perspective').getAttribute('data-order')), ['main-3', 'main-1']);
  await configAt(dir, c => { c.slides[0].attention = ['main-404']; });
  await assert.rejects(compile(dir), /unknown attention IDs/);
});
test('nested bullets each receive one focus target, without paragraph duplication', async t => {
  const dir = await fixture(t);
  await writeFile(path.join(dir, 'slides/01-perspective.md'), '# Nested\n\n## main\n\n- Parent\n  - Child\n  - Another child\n- Sibling');
  const { document } = parseHTML((await compile(dir)).html);
  assert.equal(document.querySelectorAll('#slide-perspective [data-attention]').length, 4);
});
test('external images are rejected rather than silently breaking offline', async t => {
  const dir = await fixture(t);
  await writeFile(path.join(dir, 'slides/01-perspective.md'), '# External\n\n## main\n\n![remote](https://example.com/image.png)');
  await assert.rejects(compile(dir), /local asset for offline/);
});
test('local template and CSS assets work outside the tool installation', async t => {
  const dir = await fixture(t);
  await mkdir(path.join(dir, 'templates'));
  await writeFile(path.join(dir, 'templates/custom.html'), '<h1>{{title}}</h1><div class="slot">{{main}}</div>');
  await writeFile(path.join(dir, 'theme.css'), '#viewport { background-image: url("assets/orbit.svg"); }');
  await configAt(dir, c => { c.templates = { custom: { file: 'templates/custom.html', slots: ['main'] } }; c.slides[0].template = 'custom'; });
  const result = await compile(dir);
  assert.match(result.html, /background-image: url\("data:image\/svg\+xml;base64,/);
});
test('CLI initializes and builds an independent folder from another working directory', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'prezo-cli-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const cli = path.join(repo, 'dist/cli.js');
  execFileSync(process.execPath, [cli, 'init', 'talk'], { cwd: temp });
  execFileSync(process.execPath, [cli, 'build', 'talk', '-o', 'export.html'], { cwd: temp });
  assert.match(await readFile(path.join(temp, 'export.html'), 'utf8'), /My talk/);
  assert.throws(() => execFileSync(process.execPath, [cli, 'init', 'talk'], { cwd: temp, stdio: 'pipe' }), /Command failed/);
});
test('camera fits complete targets and rotates local centers into world space', () => {
  const frame = { x: 10, y: 20, width: 1000, height: 500, rotation: 90 };
  assert.equal(fit(frame, { width: 1200, height: 700 }, 100).scale, 1);
  const target = localFrame(frame, { x: 750, y: 200, width: 100, height: 100 });
  assert.ok(Math.abs(target.x - 10) < .0001);
  assert.ok(Math.abs(target.y - 320) < .0001);
  assert.equal(shortestAngle(170, -170), 190);
});
