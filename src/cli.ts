import path from 'node:path';
import { writeFile, mkdir, access, stat } from 'node:fs/promises';
import { watch } from 'node:fs';
import { createServer } from 'node:http';
import { buildPresentation, compile, builtinTemplates } from './compiler.js';
import { present } from './present.js';

const usage = `Prezo — presentations with room to move

  prezo init <folder>                 Create a blank presentation
  prezo build [folder] [-o file.html] Compile HTML plus macOS/Windows launchers
  prezo check [folder]                Validate content and list attention stops
  prezo watch [folder] [-o file.html] Rebuild when authoring files change
  prezo preview [folder] [--port N]   Build and serve on localhost (default 4173)
  prezo present [folder|file.html]    Open a resizable window without browser bars
                                    Optional: --browser /path/to/chrome
  prezo templates                    List the twelve built-in layouts

Folder defaults to the current directory. Images are resolved relative to
their Markdown file. Exported presentations work offline without Prezo.
`;
async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || ['--help', '-h', 'help'].includes(command)) { console.log(usage); return; }
  let directory: string | undefined, output: string | undefined, browser: string | undefined, port = 4173;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--output' || args[i] === '-o') {
      output = args[++i]; if (!output) throw new Error('--output requires a filename.');
    } else if (args[i] === '--port') {
      port = Number(args[++i]); if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be between 1 and 65535.');
    } else if (args[i] === '--browser') {
      browser = args[++i]; if (!browser || browser.startsWith('--')) throw new Error('--browser requires an executable path.');
    } else if (args[i].startsWith('-')) throw new Error(`Unknown option: ${args[i]}`);
    else if (!directory) directory = args[i]; else throw new Error(`Unexpected argument: ${args[i]}`);
  }
  if (browser && command !== 'present') throw new Error('--browser is only supported with prezo present.');
  if (command === 'templates') {
    for (const [id, t] of Object.entries(builtinTemplates)) console.log(`${id.padEnd(18)} ${t.label.padEnd(30)} regions: ${t.slots.join(', ')}`);
    return;
  }
  if (command === 'init') {
    if (!directory) throw new Error('Specify a new folder: prezo init my-talk');
    const target = path.resolve(directory);
    let exists = true;
    try { await access(target); } catch { exists = false; }
    if (exists) throw new Error(`Folder already exists; no files changed: ${target}`);
    await mkdir(path.dirname(target), { recursive: true });
    await mkdir(target);
    await mkdir(path.join(target, 'slides'));
    await mkdir(path.join(target, 'assets'));
    const config = { version: 1, title: 'My talk', slides: [
      { id: 'intro', source: 'slides/01-intro.md', template: 'text' }
    ] };
    await writeFile(path.join(target, 'presentation.json'), JSON.stringify(config, null, 2) + '\n');
    await writeFile(path.join(target, 'slides/01-intro.md'), '# Title\n\nYour text here.\n');
    console.log(`Created ${target}\nNext: prezo build "${target}"`);
    return;
  }
  directory = path.resolve(directory ?? '.');
  if (command === 'present') {
    const info = await stat(directory).catch(() => { throw new Error(`Presentation not found: ${directory}`); });
    let filename: string;
    if (info.isDirectory()) {
      const result = await buildPresentation(directory, output);
      filename = result.filename;
      console.log(`Built ${filename}`);
      result.warnings.forEach(w => console.warn(`Warning: ${w}`));
    } else {
      if (!info.isFile() || !/\.html?$/i.test(directory)) throw new Error('Present expects a presentation folder or an exported HTML file.');
      if (output) throw new Error('--output applies only when presenting a source folder.');
      filename = directory;
    }
    await present(filename, browser);
    console.log(`Opened ${filename} in an app window. Resize it normally, or press F for fullscreen.`);
    return;
  }
  if (command === 'check') {
    const result = await compile(directory);
    console.log(`Valid: ${result.config.title}\n${result.config.slides.length} slides · ${result.stops - 1} attention stops plus home`);
    const { parseHTML } = await import('linkedom');
    const { document } = parseHTML(result.html);
    for (const slide of result.config.slides) {
      const ids = [...document.querySelectorAll(`#slide-${slide.id} [data-attention]`)].map(n => n.getAttribute('data-attention'));
      console.log(`  ${slide.id}: ${ids.join(', ') || '(overview only)'}`);
    }
    result.warnings.forEach(w => console.warn(`Warning: ${w}`));
    console.log('Run the HTML in a browser to check rendered content fit.');
    return;
  }
  if (!['build', 'watch', 'preview'].includes(command)) throw new Error(`Unknown command: ${command}\n${usage}`);
  const result = await buildPresentation(directory, output);
  const report = (r: typeof result) => {
    console.log(`Built ${r.filename}\n${r.config.slides.length} slides · ${r.stops - 1} stops · ${(Buffer.byteLength(r.html) / 1024).toFixed(0)} KB`);
    console.log(`Launchers: ${path.basename(r.launchers.macos)}, ${path.basename(r.launchers.windows)}`);
    r.warnings.forEach(w => console.warn(`Warning: ${w}`));
  };
  report(result);
  if (command === 'build') return;
  if (command === 'preview') {
    const server = createServer(async (request, response) => {
      if (request.url === '/favicon.ico') { response.writeHead(204); response.end(); return; }
      try {
        const { readFile } = await import('node:fs/promises');
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(await readFile(result.filename));
      } catch { response.writeHead(500); response.end('Unable to read the presentation.'); }
    });
    server.on('error', error => { console.error(error.message); process.exitCode = 1; });
    server.listen(port, '127.0.0.1', () => console.log(`Preview: http://127.0.0.1:${port}\nRefresh after changes. Ctrl+C to stop.`));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const generatedFiles = new Set([result.filename, result.launchers.macos, result.launchers.windows]);
  let running = false, queued = false;
  const rebuild = async () => {
    if (running) { queued = true; return; }
    running = true;
    try { report(await buildPresentation(directory!, output)); }
    catch (error) { console.error(`Build failed: ${(error as Error).message}`); }
    finally { running = false; if (queued) { queued = false; void rebuild(); } }
  };
  watch(directory, { recursive: true }, (_event, filename) => {
    if (!filename) return;
    const name = filename.toString();
    if (generatedFiles.has(path.resolve(directory!, name)) || name.split(path.sep).some(part => ['dist', 'node_modules', '.git'].includes(part)) || /(?:\.swp|~|\.tmp)$/.test(name)) return;
    clearTimeout(timer); timer = setTimeout(rebuild, 150);
  });
  console.log(`Watching ${directory}`);
};
main().catch(error => { console.error(`Prezo: ${(error as Error).message}`); process.exitCode = 1; });
