import { fixture } from './fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, chmod, rename, rm, stat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPresentation } from '../dist/compiler.js';
import { launcherScripts } from '../dist/launchers.js';

test('generated Windows launcher contains only encoded filename data and preserves local security policy', () => {
  const name = "A talk % ! & ' ü #.html";
  const scripts = launcherScripts(path.join(tmpdir(), name));
  const cmd = scripts.windows.content;
  const encoded = cmd.match(/PREZO_HTML_NAME_B64=([^"\r\n]+)/)[1];
  assert.equal(Buffer.from(encoded, 'base64').toString('utf8'), name);
  assert.ok(cmd.includes('set "PREZO_LAUNCH_DIR=%~dp0"'));
  assert.ok(cmd.includes('DisableDelayedExpansion'));
  assert.ok(cmd.includes('--window-size=1280,820'));
  assert.ok(!/--(?:start-fullscreen|kiosk)/.test(cmd));
  assert.ok(cmd.includes('--app='));
  assert.ok(cmd.includes('([System.Uri]::new($html)).AbsoluteUri'));
  assert.ok(!cmd.includes('-ExecutionPolicy'));
  assert.ok(!/(?<!\r)\n/.test(cmd));
});

test('macOS launcher remains portable after moving, and safely encodes unusual paths', { skip: process.platform === 'win32' }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'prezo-launcher-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const original = path.join(root, 'original');
  await mkdir(original);
  const name = "A talk ü #100% & ' $(literal).html";
  const source = await fixture(t);
  const result = await buildPresentation(source, path.join(original, name));
  assert.ok((await stat(result.launchers.macos)).mode & 0o100);
  assert.ok(!(await readFile(result.launchers.macos, 'utf8')).includes(source));
  execFileSync('/bin/bash', ['-n', result.launchers.macos]);
  const destination = path.join(root, 'moved with spaces & ü');
  await rename(original, destination);
  const log = path.join(root, 'browser-arguments.json');
  const browser = path.join(root, 'test browser');
  await writeFile(browser, `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(log)},JSON.stringify(process.argv.slice(2)));\n`);
  await chmod(browser, 0o755);
  execFileSync('/bin/bash', [path.join(destination, path.basename(result.launchers.macos))], { env: { ...process.env, PREZO_CHROME: browser }, cwd: tmpdir() });
  const args = JSON.parse(await readFile(log, 'utf8'));
  assert.ok(args.includes('--window-size=1280,820'));
  assert.ok(!args.some(arg => /fullscreen|kiosk/.test(arg)));
  const url = args.find(arg => arg.startsWith('--app=')).slice('--app='.length);
  assert.match(url, /%C3%BC/);
  assert.equal(await realpath(fileURLToPath(url)), await realpath(path.join(destination, name)));
});

test('watch ignores the generated launchers when output is inside the source folder', { skip: process.platform === 'win32' }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'prezo-watch-launcher-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await fixture(t, root);
  const child = spawn(process.execPath, [path.resolve('dist/cli.js'), 'watch', root, '-o', path.join(root, 'export.html')], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  const until = async predicate => {
    const deadline = Date.now() + 6000;
    while (!predicate()) {
      if (Date.now() > deadline || child.exitCode !== null) throw new Error(`Watch failed: ${stdout}\n${stderr}`);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };
  try {
    await until(() => stdout.includes('Watching '));
    const source = path.join(root, 'slides/01-perspective.md');
    await writeFile(source, (await readFile(source, 'utf8')) + '\n');
    await until(() => (stdout.match(/Built /g) ?? []).length >= 2);
    await new Promise(resolve => setTimeout(resolve, 650));
    assert.equal((stdout.match(/Built /g) ?? []).length, 2, stdout);
  } finally {
    child.kill();
    if (child.exitCode === null) await new Promise(resolve => child.once('exit', resolve));
  }
});
