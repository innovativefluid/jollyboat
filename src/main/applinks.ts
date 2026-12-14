// links to other apps (steam://, spotify:, mailto:, …) from a server page. they are never opened
// unasked: a dialog shows the link and asks; "always for this server" keeps the link type with
// that server (the setup window's server editor lists them and lets them go again). links that
// could reach files, scripts or the system's own handlers are never opened at all

import { dialog, shell, type BaseWindow } from 'electron';
import { t } from './lang';
import { log } from './log';
import { allowAppLink } from './settings';
import type { TServerEntry } from '../shared/types';

export type TLinkKind = 'web' | 'app' | 'blocked';

// (windows' own handlers among them: diagnostics, search and installers have been used to run
// code from a link)
const BLOCKED = new Set([
  'file', 'smb', 'javascript', 'vbscript', 'data', 'blob', 'about', 'chrome', 'devtools', 'view-source',
  'filesystem', 'jar', 'res', 'shell', 'ms-msdt', 'search', 'search-ms', 'ms-officecmd', 'ms-appinstaller',
  'ms-cxh', 'ms-cxh-full', 'ms-settings', 'ms-windows-store', 'jollyboat'
]);

/** the link type (its scheme, without the colon), or null when it is not one */
export const linkScheme = (url: string) => {
  const m = /^([a-z][a-z0-9+.-]{0,31}):/i.exec(url);
  return m ? m[1]!.toLowerCase() : null;
};

export const classifyLink = (url: string): TLinkKind => {
  const scheme = linkScheme(url);
  if (!scheme) return 'blocked';
  if (scheme === 'http' || scheme === 'https') return 'web';
  return BLOCKED.has(scheme) ? 'blocked' : 'app';
};

// one question at a time, and a page cannot ask again and again
let asking = false;
let lastAsked = 0;

/** a link to another app from a server's page: opened when that link type is allowed there,
 * else after asking */
export const openAppLink = async (win: BaseWindow | null, server: TServerEntry, url: string) => {
  const scheme = linkScheme(url);
  if (!scheme || classifyLink(url) !== 'app' || url.length > 4096) return;
  if (server.appLinks?.includes(scheme)) {
    // (a page cannot open one after another either)
    if (Date.now() - lastAsked < 1000) return;
    lastAsked = Date.now();
    log('links', 'opened an app link (allowed)', scheme);
    void shell.openExternal(url).catch(() => log('links', 'no app takes', scheme));
    return;
  }
  if (asking || Date.now() - lastAsked < 1000) return;
  asking = true;
  try {
    const shown = url.length > 300 ? `${url.slice(0, 300)}…` : url;
    const options = {
      type: 'question' as const,
      title: 'Jollyboat',
      message: t('Open this link in another app?'),
      detail: t('{server} wants to open:', { server: server.name }) + `\n\n${shown}`,
      buttons: [t('Open'), t('Cancel')],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      checkboxLabel: t('Always open {scheme} links from {server}', { scheme: `${scheme}:`, server: server.name })
    };
    const { response, checkboxChecked } = win && !win.isDestroyed() ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
    if (response !== 0) {
      log('links', 'app link not opened', scheme);
      return;
    }
    if (checkboxChecked) allowAppLink(server.id, scheme);
    log('links', checkboxChecked ? 'opened an app link, always from now on' : 'opened an app link', scheme);
    void shell.openExternal(url).catch(() => log('links', 'no app takes', scheme));
  } finally {
    asking = false;
    lastAsked = Date.now();
  }
};
