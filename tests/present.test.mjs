import { fixture } from './fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, chmod, access } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { appWindowArguments, findPresentationBrowser } from '../dist/present.js';

test('app-window launch encodes file paths and does not request fullscreen or kiosk', () => {
  const filename = path.resolve('a folder', 'talk #1 & more.html');
  const args = appWindowArguments(filename);
  assert.equal(args[0], `--app=${pathToFileURL(filename).href}`);
  assert.ok(!args.some(arg => /fullscreen|kiosk/.test(arg)));
});

test('an explicit missing browser gives an actionable error', async () => {
  await assert.rejects(findPresentationBrowser('/nonexistent/prezo-browser'), /Cannot find an executable browser/);
});

test('present builds a folder or opens an existing HTML and passes it as one browser argument', { skip: process.platform === 'win32' }, async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'prezo-present-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const log = path.join(directory, 'launch.json');
  const browser = path.join(directory, 'test-browser');
  await writeFile(browser, `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(log)},JSON.stringify(process.argv.slice(2)));\n`);
  await chmod(browser, 0o755);
  const cli = path.resolve('dist/cli.js');
  const waitForArgs = async () => {
    for (let i = 0; i < 100; i++) {
      try { return JSON.parse(await readFile(log, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 20)); }
    }
    throw new Error('Browser did not receive the presentation.');
  };
  const html = path.join(directory, 'talk with # spaces.html');
  await writeFile(html, '<!doctype html><title>Talk</title>');
  execFileSync(process.execPath, [cli, 'present', html, '--browser', browser]);
  assert.deepEqual(await waitForArgs(), appWindowArguments(html));
  await rm(log);
  const source = path.join(directory, 'source');
  await fixture(t, source);
  execFileSync(process.execPath, [cli, 'present', source, '--browser', browser]);
  const output = path.join(source, 'dist/presentation.html');
  await access(output);
  assert.deepEqual(await waitForArgs(), appWindowArguments(output));
});
