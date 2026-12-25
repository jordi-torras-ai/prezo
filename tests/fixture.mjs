import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { builtinTemplates } from '../dist/compiler.js';

// Generate disposable inputs for compiler, player and CLI tests.
export async function fixture(t, dir, variant) {
  if (!dir) {
    dir = await mkdtemp(path.join(tmpdir(), 'prezo-test-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
  }
  const save = (file, value) => writeFile(path.join(dir, file), value);
  await mkdir(path.join(dir, 'assets'), {recursive: true});
  await mkdir(path.join(dir, 'slides'), {recursive: true});
  await save('assets/orbit.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="20"/></svg>');
  const image = '![Test](../assets/orbit.svg)';
  const config = {version: 1, title: 'Test', branding: false, logo: {src: 'assets/orbit.svg'}, slides: []};
  async function add(id, template, contents) {
    const source = `slides/${String(config.slides.length+1).padStart(2, '0')}-${id}.md`;
    config.slides.push({id, source, template});
    await save(source, '# Test\n\n' + contents);
  }
  if (variant === 'background') {
    await save('bg.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    config.background = {mode: 'canvas', image: 'bg.png'};
    await add('test', 'text', 'Text');
  } else if (variant === 'templates') {
    for (const [template, def] of Object.entries(builtinTemplates)) {
      const body = template === 'cards' ? '### A\n\n1\n\n### B\n\n2\n\n### C\n\n3' : 'Test';
      await add(template, template, def.slots.map(slot => '## ' + slot + '\n\n' + body).join('\n\n'));
    }
  } else {
    const list = '- A\n- B\n- C';
    await add('perspective', 'bullets', list);
    await add('connections', 'bullets-image', list + '\n\n## aside\n\n' + image);
    await add('table', 'table', '| A | B |\n|---|---|\n| 1 | 2 |');
    await add('nested', 'bullets', '- A\n  - B\n  - C\n- D\n  - E\n  - F');
    await add('picture-details', 'image', image);
    config.slides.at(-1).imageAreas = { 'main-1': ['explore', 'connect', 'share'].map((id, i) =>
      ({id, x: 7 + 30 * i, y: 23, width: 22, height: 55})) };
  }
  await save('presentation.json', JSON.stringify(config));
  return dir;
}
