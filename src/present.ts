import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

export function appWindowArguments(filename: string): string[] {
  return [`--app=${pathToFileURL(path.resolve(filename)).href}`, '--window-size=1280,820'];
}

export async function findPresentationBrowser(preferred?: string): Promise<string> {
  const candidates: string[] = [];
  if (preferred) {
    if (path.isAbsolute(preferred) || preferred.includes(path.sep)) candidates.push(path.resolve(preferred));
    else for (const directory of (process.env.PATH ?? '').split(path.delimiter)) candidates.push(path.join(directory, preferred));
  } else if (process.platform === 'darwin') {
    for (const base of ['/Applications', path.join(homedir(), 'Applications')]) {
      for (const [app, binary] of [['Google Chrome', 'Google Chrome'], ['Chromium', 'Chromium'], ['Microsoft Edge', 'Microsoft Edge']]) {
        candidates.push(path.join(base, `${app}.app`, 'Contents/MacOS', binary));
      }
    }
  } else if (process.platform === 'win32') {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (!base) continue;
      for (const relative of ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe']) candidates.push(path.join(base, relative));
    }
  } else {
    for (const command of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      for (const directory of (process.env.PATH ?? '').split(path.delimiter)) candidates.push(path.join(directory, command));
    }
  }
  for (const candidate of candidates) {
    try { await access(candidate, constants.X_OK); return candidate; } catch { /* Try the next installation. */ }
  }
  throw new Error(preferred
    ? `Cannot find an executable browser at "${preferred}".`
    : 'No supported app-window browser found. Install Chrome, Chromium, or Edge, or pass --browser /path/to/browser. You can still open the exported HTML in any browser.');
}

export async function present(filename: string, preferred?: string): Promise<void> {
  const browser = await findPresentationBrowser(preferred);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(browser, appWindowArguments(filename), { detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}
