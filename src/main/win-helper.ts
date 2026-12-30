// jollyboat-audio.exe (native/win-audio): the few Windows calls Electron has no way to make. It
// lies next to the packaged app; a dev build has it once tools/build-win-audio.ps1 has run.

import { app } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const winHelper = () => {
  if (process.platform !== 'win32') return null;
  const file = app.isPackaged
    ? join(process.resourcesPath, 'jollyboat-audio.exe')
    : join(app.getAppPath(), 'build', 'win-audio', process.arch, 'jollyboat-audio.exe');
  return existsSync(file) ? file : null;
};

/** what it printed ('' without the helper, or when it could not run) */
export const runWinHelper = (args: string[], timeout = 3000) =>
  new Promise<string>((resolve) => {
    const file = winHelper();
    if (!file) return resolve('');
    const child = spawn(file, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')));
    const timer = setTimeout(() => child.kill(), timeout);
    child.on('error', () => resolve(''));
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
