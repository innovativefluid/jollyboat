// The taskbar's icon on Windows. Once there is a shortcut with the app's id, Windows shows that
// shortcut's icon on the taskbar and no longer looks at the window's: the one in the start menu
// (the installer makes it) or, for a pinned app, the copy Windows keeps with the pins. So the
// theme's icon goes into those two as well. Only shortcuts that start this app are touched, and
// none that somebody gave an icon of their own.
//
// The taskbar notices none of this by itself. Tried on Windows 11 (26200): a pinned button takes
// the new icon once the shell was told to forget its icons and then which shortcuts changed (the
// helper's `icons`), one that is not pinned only when it is made anew.

import { app, BaseWindow, shell } from 'electron';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { log } from './log';
import { runWinHelper } from './win-helper';

const iconFolder = () => join(app.getPath('userData'), 'icons');
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const roaming = (...path: string[]) => join(app.getPath('appData'), 'Microsoft', ...path);
const pins = () => roaming('Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');

/** ours in the start menu and among the taskbar's pins */
const ours = () => {
  const exes = [process.execPath, process.env.PORTABLE_EXECUTABLE_FILE ?? ''];
  const found: { file: string; link: Electron.ShortcutDetails }[] = [];
  for (const folder of [roaming('Windows', 'Start Menu', 'Programs'), pins()]) {
    let names: string[] = [];
    try {
      names = readdirSync(folder).filter((n) => /\.lnk$/i.test(n));
    } catch {
      // (nothing pinned yet: no folder)
    }
    for (const name of names) {
      try {
        const file = join(folder, name);
        const link = shell.readShortcutLink(file);
        if (exes.some((exe) => same(exe, link.target))) found.push({ file, link });
      } catch {
        // (not a shortcut to a program)
      }
    }
  }
  return found;
};

/** the icon as a file of its own: Windows cannot look into the app's archive. named by what is in
 *  it, because Windows remembers icons by their path */
const unpacked = (ico: string) => {
  const data = readFileSync(ico);
  const file = join(iconFolder(), `${createHash('sha256').update(data).digest('hex').slice(0, 16)}.ico`);
  if (!existsSync(file)) {
    mkdirSync(iconFolder(), { recursive: true });
    writeFileSync(file, data);
  }
  return file;
};

/** puts an icon (null: the program's own) into the app's shortcuts; whether one had another */
export const setShortcutIcons = (ico: string | null) => {
  if (process.platform !== 'win32' || !app.isPackaged) return false;
  let changed = 0;
  try {
    for (const { file, link } of ours()) {
      const now = link.icon ?? '';
      const icon = ico ? unpacked(ico) : link.target;
      if (same(now || link.target, icon)) continue;
      if (now && !same(now, link.target) && !same(dirname(now), iconFolder())) continue;
      if (shell.writeShortcutLink(file, 'update', { target: link.target, icon, iconIndex: 0 })) changed++;
      else log('icon', 'a shortcut could not be changed');
    }
  } catch (err) {
    log('icon', 'shortcuts:', String((err as NodeJS.ErrnoException).code ?? (err as Error).name));
  }
  if (changed) log('icon', `${changed} shortcut${changed > 1 ? 's' : ''} changed`);
  return changed > 0;
};

/** windows that have no button on the taskbar (the voice overlay) and must not get one here */
export const offTaskbar = new WeakSet<BaseWindow>();

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const reread = async () => {
  const answer = await runWinHelper(['icons', ...ours().map(({ file }) => file)], 15_000);
  if (!answer.startsWith('told')) log('icon', 'the taskbar could not be told');
};

/** has the taskbar show the shortcuts' new icon, pinned or not. `done`: the button is a new one */
export const refreshTaskbar = async (done: () => void) => {
  await pause(300);
  await reread();
  // not pinned: all of the app's windows share one button, which is new only once all of them have
  // left it. (a pinned one stays where it is)
  const pinned = ours().some(({ file }) => dirname(file) === pins());
  const windows = pinned ? [] : BaseWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.isVisible() && !w.getParentWindow() && !offTaskbar.has(w));
  for (const w of windows) w.setSkipTaskbar(true);
  for (const w of windows) w.setSkipTaskbar(false);
  done();
  // once more, in case the taskbar was busy (at the start of the system for example)
  await pause(2500);
  await reread();
};
