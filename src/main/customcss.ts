// A theme on the server page (opt-in): the app's own lcd look (resources/themes/lcd.css), the
// water look (resources/themes/water.css), the retro look (resources/themes/retro.css), the pixel sky
// (resources/themes/pixelsky.css), christmas (resources/themes/christmas.css), wanted
// (resources/themes/wanted.css) or custom.css next to the settings. Put into the page as soon as a
// new one starts (before its first paint), and for custom.css again whenever the file changes.
// Only a saved server's own pages get it, not a login page it leads through.
// `url("jollyboat-font:Name")` in either becomes one of the app's bundled fonts as a data url, and
// `url("jollyboat-wanted:name")` one of the Wanted theme's shapes (Sharkord's own content policy
// allows data urls).

import { app, shell, type WebContents } from 'electron';
import { copyFileSync, existsSync, readdirSync, readFileSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { log } from './log';
import { findServerByUrl, getSettings } from './settings';
import { isTinted, PALETTES } from '../shared/types';

const MAX_BYTES = 1024 * 1024;
const FONTS = ['PixelifySans', 'Fredoka', 'Nunito', 'DotGothic16', 'JollyboatSky', 'JollyboatSkyBold', 'JollyboatSkyDisplay', 'MountainsOfChristmas', 'FatcapBlack', 'FatcapWide', 'Barlow', 'BarlowBold'];

const cssPath = () => join(app.getPath('userData'), 'custom.css');
const themePath = (name = 'lcd') => join(__dirname, `../../resources/themes/${name}.css`);
const assetsDir = () => join(__dirname, '../renderer/assets');

// every open server page, with the key of the css we put into it
const pages = new Map<WebContents, string | null>();
let watcher: FSWatcher | null = null;
let applyTimer: NodeJS.Timeout | null = null;
const fontCache = new Map<string, string>(); // and shapes: 'wanted/<name>'

/** one of our fonts as a data url (the build gives the file a hash: found by its name) */
const fontDataUrl = (name: string) => {
  if (!FONTS.includes(name)) return '';
  const cached = fontCache.get(name);
  if (cached) return cached;
  try {
    const file = readdirSync(assetsDir()).find((f) => f.startsWith(`${name}-`) && f.endsWith('.ttf'));
    if (!file) return '';
    const url = `data:font/ttf;base64,${readFileSync(join(assetsDir(), file)).toString('base64')}`;
    fontCache.set(name, url);
    return url;
  } catch {
    return '';
  }
};

/** one of the Wanted theme's shapes (ink edges, paint blocks) as a data url */
const shapeDataUrl = (name: string) => {
  const key = `wanted/${name}`;
  let url = fontCache.get(key);
  if (url === undefined) {
    try {
      url = `data:image/webp;base64,${readFileSync(join(__dirname, `../../resources/wanted/kit/${name}.webp`)).toString('base64')}`;
    } catch {
      url = '';
    }
    fontCache.set(key, url);
  }
  return url;
};

const withFonts = (css: string) =>
  css
    .replace(/url\(\s*["']?jollyboat-font:([A-Za-z0-9]+)["']?\s*\)/g, (_m, name: string) => `url("${fontDataUrl(name)}")`)
    .replace(/url\(\s*["']?jollyboat-wanted:([a-z-]+)["']?\s*\)/g, (_m, name: string) => `url("${shapeDataUrl(name)}")`);

const readFile = (path: string) => {
  try {
    const css = readFileSync(path, 'utf8');
    return css.length > MAX_BYTES ? css.slice(0, MAX_BYTES) : css;
  } catch {
    return '';
  }
};

// the app's own themes do not change while it runs: read (and given their fonts) once, the one in
// use kept
let ready: { key: string; css: string } | null = null;
const readyCss = () => {
  const { theme, palettes } = getSettings();
  if (theme === 'custom') {
    const css = themeCss();
    return css.trim() ? withFonts(css) : '';
  }
  const key = `${theme}/${isTinted(theme) ? palettes[theme] : ''}`;
  if (ready?.key !== key) ready = { key, css: withFonts(themeCss()) };
  return ready.css;
};

const themeCss = () => {
  const { theme } = getSettings();
  if (theme === 'jollyboat') return readFile(themePath('lcd'));
  // (its palettes are paint on the wall behind the page: the page's css is the same for all)
  if (theme === 'wanted') return readFile(themePath('wanted'));
  // tinted themes: another palette is a file of colours put after the theme
  if (theme === 'retro' || theme === 'water' || theme === 'christmas' || theme === 'pixelsky') {
    const palette = getSettings().palettes[theme];
    const base = readFile(themePath(theme));
    return palette === PALETTES[theme][0] ? base : `${base}\n${readFile(themePath(`${theme}-${palette}`))}`;
  }
  if (theme === 'custom') return readFile(cssPath());
  return '';
};

/** (re)applies the theme to a page; removes it when the setting is off */
const applyTo = async (wc: WebContents, css: string) => {
  if (wc.isDestroyed() || !findServerByUrl(wc.getURL())) return;
  const old = pages.get(wc);
  if (old) {
    pages.set(wc, null);
    await wc.removeInsertedCSS(old).catch(() => undefined);
  }
  if (!css.trim()) return;
  try {
    pages.set(wc, await wc.insertCSS(css));
  } catch (err) {
    log('theme', (err as Error).message);
  }
};

const applyTheme = async () => {
  const css = readyCss();
  await Promise.all([...pages.keys()].map((wc) => applyTo(wc, css)));
  if (css) log('theme', `${getSettings().theme}: applied to ${pages.size} page(s)`);
};

const scheduleApply = () => {
  if (applyTimer) clearTimeout(applyTimer);
  applyTimer = setTimeout(() => void applyTheme(), 150);
};

const startWatching = () => {
  if (watcher) return;
  try {
    // the directory, not the file: editors replace the file instead of writing into it
    watcher = watch(app.getPath('userData'), (_event, name) => {
      if (name === 'custom.css' && getSettings().theme === 'custom') scheduleApply();
    });
    watcher.on('error', () => undefined);
  } catch (err) {
    log('theme', 'watch:', (err as Error).message);
  }
};

/** a server page: applies on each load while a theme is chosen */
export const installCustomCss = (wc: WebContents) => {
  pages.set(wc, null);
  wc.on('did-navigate', () => {
    pages.set(wc, null); // a new document has nothing of ours yet
    void applyTo(wc, readyCss());
  });
  wc.once('destroyed', () => pages.delete(wc));
  if (getSettings().theme === 'custom') startWatching();
};

/** the setting changed */
export const refreshCustomCss = () => {
  if (getSettings().theme === 'custom') startWatching();
  void applyTheme();
};

/** opens custom.css in the default editor (started from the lcd theme when missing) */
export const editCustomCss = async () => {
  if (!existsSync(cssPath())) useExample();
  const err = await shell.openPath(cssPath());
  if (err) log('theme', 'open:', err);
  return cssPath();
};

/** puts the lcd theme in place of custom.css, as a starting point */
const useExample = () => {
  try {
    copyFileSync(themePath(), cssPath());
  } catch (err) {
    log('theme', 'example:', (err as Error).message);
    writeFileSync(cssPath(), '/* custom css for the sharkord page */\n');
  }
  scheduleApply();
};

export const describeCustomCss = () => {
  const { theme } = getSettings();
  return `theme: ${theme}${theme === 'custom' ? ` (${readFile(cssPath()).length} chars)` : ''}`;
};
