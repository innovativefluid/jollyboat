// Updates. Windows (installed) and the Linux AppImage: electron-updater against GitHub Releases
// (latest.yml, latest-linux.yml, latest-linux-arm64.yml), downloads in the background. The
// AppImage replaces its own file on quit. The Windows installer never runs on quit: Windows
// shutting down right after the app (the app quits because of it, or the user quits and shuts
// down) kills the installer between removing the old files and writing the new ones, and what is
// left does not start (electron-builder #7807). It runs at the next start instead, before any
// window opens, or when the user clicks "install". The portable exe updates itself too, in
// its own way (portable-update.ts: latest-portable.json, the file swapped next to itself). The
// .flatpak from GitHub and the mac build: only a notice that a newer release exists (a bundle
// file has no update channel; an unsigned mac app cannot update itself). The Flathub build
// checks nothing: Flathub delivers its updates. All run only in packaged builds, every six
// hours, behind the "check for updates" toggle.

import { app, net, Notification, shell } from 'electron';
import type { TUpdateStatus } from '../shared/types';
import { log } from './log';
import { getSettings, saveSettings } from './settings';
import { t } from './lang';
import { integrateAppImage } from './appimage';
import { refreshAutoStart } from './autostart';
import { downloadPortable, portableFile, portableInfo, restartPortable } from './portable-update';

const RELEASES_API = 'https://api.github.com/repos/innovativefluid/jollyboat/releases?per_page=10';
const RELEASES_PAGE = 'https://github.com/innovativefluid/jollyboat/releases';
const INTERVAL = 6 * 60 * 60 * 1000;

let status: TUpdateStatus = { state: 'idle' };
let started = false;
const listeners = new Set<(s: TUpdateStatus) => void>();

const set = (next: TUpdateStatus) => {
  status = next;
  log('updater', next.state, next.version ?? '', next.message ?? '');
  listeners.forEach((l) => l(status));
};

export const getUpdateStatus = () => status;
export const onUpdateStatus = (l: (s: TUpdateStatus) => void) => listeners.add(l);

const newer = (a: string, b: string) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
};

/** the newest published release on github */
const latestRelease = async () => {
  const res = await net.fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const releases = (await res.json()) as { tag_name: string; draft: boolean; html_url: string }[];
  const latest = releases.find((r) => !r.draft && /^v\d+\.\d+\.\d+$/.test(r.tag_name));
  return latest ? { version: latest.tag_name.slice(1), url: latest.html_url } : null;
};

/** linux and mac: look at github, say so if there is something newer */
const checkGitHub = async () => {
  set({ state: 'checking' });

  try {
    const latest = await latestRelease();
    if (latest && newer(latest.version, app.getVersion())) set({ state: 'available', version: latest.version, url: latest.url });
    else set({ state: 'none' });
  } catch (err) {
    set({ state: 'error', message: (err as Error).message.toLowerCase() });
  }
};

/** the portable exe: a newer release's portable exe downloaded, checked and put in place */
let portableBusy = false;
const checkPortable = async () => {
  // (a new version already waiting for its start: nothing more to do)
  if (portableBusy || status.state === 'downloaded') return;
  portableBusy = true;
  set({ state: 'checking' });

  try {
    const latest = await latestRelease();
    if (!latest || !newer(latest.version, app.getVersion())) return set({ state: 'none' });
    const file = await portableInfo(latest.version);
    // a release from before the portable updates: the notice, as before
    if (!file) return set({ state: 'available', version: latest.version, url: latest.url });
    set({ state: 'available', version: latest.version });
    await downloadPortable(latest.version, file);
    set({ state: 'downloaded', version: latest.version });
  } catch (err) {
    set({ state: 'error', message: (err as Error).message.toLowerCase() });
  } finally {
    portableBusy = false;
  }
};

// electron-updater is commonjs: imported from our esm bundle its exports sit on `default`
// (a named import came back undefined, and every installed copy up to 0.3.8 failed its update
// check with "cannot set properties of undefined (setting 'autoDownload')")
type TUpdater = typeof import('electron-updater');
export const loadAutoUpdater = async () => {
  const mod = (await import('electron-updater')) as TUpdater & { default?: TUpdater };
  const autoUpdater = mod.autoUpdater ?? mod.default?.autoUpdater;
  if (!autoUpdater) throw new Error('electron-updater did not load');
  return autoUpdater;
};

/** builds that replace themselves: the installed windows app and the appimage */
export const canSelfUpdate = () =>
  (process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_DIR) || (process.platform === 'linux' && !!process.env.APPIMAGE);

const waitsForStart = () => process.platform === 'win32';

let configured: Promise<Awaited<ReturnType<typeof loadAutoUpdater>>> | null = null;
const selfUpdater = () =>
  (configured ??= loadAutoUpdater().then((autoUpdater) => {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = !waitsForStart();
    autoUpdater.allowPrerelease = true; // a release published as pre-release still reaches everyone
    autoUpdater.logger = null;
    autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
    autoUpdater.on('update-available', (info) => set({ state: 'available', version: info.version }));
    autoUpdater.on('update-not-available', () => set({ state: 'none' }));
    autoUpdater.on('update-downloaded', (info) => {
      // (remembered: the next start installs it)
      if (waitsForStart() && getSettings().updateReady !== info.version) saveSettings({ updateReady: info.version });
      set({ state: 'downloaded', version: info.version });
    });
    autoUpdater.on('error', (err) => set({ state: 'error', message: err.message.toLowerCase() }));
    return autoUpdater;
  }));

/**
 * Windows, at start, before any window: an update that was downloaded in an earlier run is
 * installed now (silently, the app comes back by itself). true = the app is quitting for it.
 * Once per version: if the installer did not do its job, the next start just opens (the setup
 * window still offers "install"). No network or not the same download any more: opens as usual.
 */
export const installWaitingUpdate = async (hidden: boolean, dry = false): Promise<boolean> => {
  if (!waitsForStart() || !canSelfUpdate() || !app.isPackaged) return false;
  const { updateReady, updateTried, checkUpdates } = getSettings();
  if (!updateReady) return false;
  if (!newer(updateReady, app.getVersion())) {
    // (it is installed: this is it running)
    if (!dry) saveSettings({ updateReady: undefined, updateTried: undefined });
    return false;
  }
  if (!checkUpdates || updateTried === updateReady) return false;

  const autoUpdater = await selfUpdater();
  // (the check finds the download from last time and only verifies it: a second or two)
  const version = await new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => done(null), 8000);
    const got = (info: { version: string }) => done(info.version);
    const none = () => done(null);
    const done = (v: string | null) => {
      clearTimeout(timer);
      autoUpdater.off('update-downloaded', got);
      autoUpdater.off('update-not-available', none);
      autoUpdater.off('error', none);
      resolve(v);
    };
    autoUpdater.on('update-downloaded', got);
    autoUpdater.on('update-not-available', none);
    autoUpdater.on('error', none);
    autoUpdater.checkForUpdates().catch(none);
  });
  if (!version || dry) return false;

  // (a start into the tray stays one: the app the installer starts again reads this)
  saveSettings({ updateTried: version, startHiddenOnce: hidden || undefined });
  log('updater', 'installing', version, 'before opening');
  if (!hidden && Notification.isSupported()) {
    new Notification({ title: 'Jollyboat', body: t('Installing version {version}. Jollyboat opens again in a moment.', { version }), silent: true }).show();
  }
  autoUpdater.quitAndInstall(true, true);
  return true;
};

const startSelfUpdate = async () => {
  const autoUpdater = await selfUpdater();

  // the appimage's new file got the new version's name: the menu entry and autostart follow it
  (autoUpdater as unknown as NodeJS.EventEmitter).on('appimage-filename-updated', (path: string) => {
    process.env.APPIMAGE = path;
    integrateAppImage();
    refreshAutoStart();
  });

  return () => autoUpdater.checkForUpdates().catch(() => undefined);
};

/** the flathub build: updates come through flatpak, the app never looks at github */
export const updatesFromStore = () => process.env.JOLLYBOAT_CHANNEL === 'flathub';

export const startUpdater = async () => {
  if (started || !app.isPackaged || !getSettings().checkUpdates || updatesFromStore()) return;
  if (!['win32', 'linux', 'darwin'].includes(process.platform)) return;

  started = true;

  try {
    // the flatpak cannot replace itself: like mac it gets the notice (if the updater itself fails
    // to load, at least the notice still comes)
    const run = portableFile() ? checkPortable : canSelfUpdate() ? await startSelfUpdate().catch(() => checkGitHub) : checkGitHub;
    // the toggle is read on every round, so turning it off stops the next check
    const check = () => (getSettings().checkUpdates ? run() : undefined);

    check();
    setInterval(check, INTERVAL);
  } catch (err) {
    set({ state: 'error', message: (err as Error).message.toLowerCase() });
  }
};

export const installUpdateNow = async () => {
  if (status.state !== 'downloaded') return;
  // the portable exe: the new file is in place already, it only has to start
  if (portableFile()) return restartPortable();

  // (silently, and the app starts again: without that the whole setup wizard would open)
  const autoUpdater = await selfUpdater();
  if (waitsForStart()) saveSettings({ updateTried: status.version });
  autoUpdater.quitAndInstall(true, true);
};

export const openReleasePage = () => {
  const url = status.url && status.url.startsWith(`${RELEASES_PAGE}/`) ? status.url : RELEASES_PAGE;
  return shell.openExternal(url);
};
