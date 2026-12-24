// The look of the app's own windows (setup, picker, prompt, bar, overlay): the lcd one, or the
// water one when the server page has the water theme. Light or dark comes from the colour mode
// (nativeTheme, so prefers-color-scheme in every page); the bar and the overlay follow the
// server page's own scheme on top of that.

import { nativeTheme, webContents } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isOwnPageUrl } from './paths';
import { isTinted, type TLook, type TPalette } from '../shared/types';
import { findServerByUrl, getSettings } from './settings';

export const currentLook = (): TLook => {
  const { theme } = getSettings();
  return theme === 'water' ? 'water' : theme === 'retro' ? 'retro' : theme === 'pixelsky' ? 'sky' : theme === 'christmas' ? 'xmas' : theme === 'wanted' ? 'wanted' : 'lcd';
};

/** the current theme's colours, picked beside the theme menu (lcd has none: blue, unused) */
export const currentPalette = (): TPalette => {
  const { theme, palettes } = getSettings();
  return isTinted(theme) ? palettes[theme] : 'blue';
};

// [light, dark] per theme and palette: the pool's middle, the retro desktop
const BACKGROUNDS = {
  water: { blue: ['#9fd8f6', '#06203c'], pink: ['#f7b6d8', '#2a0820'], mono: ['#e6e6e6', '#121212'] },
  retro: { pink: ['#f9c9e4', '#1c1029'], green: ['#9fe0c8', '#0b1f24'], grey: ['#a8acb4', '#1e1f24'] },
  christmas: { classic: ['#3f9a36', '#05280e'], gold: ['#c99540', '#160d03'], snow: ['#7ab8ea', '#0a2266'] }
} as const;

/** what a window shows before its page has painted: the page's own background colour */
export const windowBackground = (dark = nativeTheme.shouldUseDarkColors) => {
  const look = currentLook();
  const palette = currentPalette();
  if (look === 'water') return BACKGROUNDS.water[palette as 'blue']?.[dark ? 1 : 0] ?? BACKGROUNDS.water.blue[dark ? 1 : 0];
  if (look === 'retro') return BACKGROUNDS.retro[palette as 'pink']?.[dark ? 1 : 0] ?? BACKGROUNDS.retro.pink[dark ? 1 : 0];
  // the pixel sky: the top of its sky, night or day
  if (look === 'sky') return palette === 'sunset' ? (dark ? '#100a2c' : '#d9577f') : dark ? '#070920' : '#3e8ee4';
  if (look === 'xmas') return BACKGROUNDS.christmas[palette as 'classic']?.[dark ? 1 : 0] ?? BACKGROUNDS.christmas.classic[dark ? 1 : 0];
  // wanted: ink, by day and by night
  if (look === 'wanted') return '#0a0805';
  return dark ? '#18201c' : '#a6b08a';
};

/** one of the pictures the Wanted theme's wall is made of (resources/wanted), for a page of ours
 *  or a saved server's */
export const wantedPicture = async (url: string, name: unknown) => {
  if (!isOwnPageUrl(url) && !findServerByUrl(url)) throw new Error('not allowed from this page');
  if (typeof name !== 'string' || !/^(?:(?:wall|yard|pit|lane)(?:-light|-paint)?|cans)$/.test(name)) throw new Error('no such picture');
  return readFile(join(__dirname, `../../resources/wanted/${name}.webp`));
};

/** tells every open page of ours, and saved server pages which scene (the water, the pixel sky, christmas, the wall) runs behind them */
export const broadcastLook = () => {
  const look = currentLook();
  const palette = currentPalette();
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed()) continue;
    if (isOwnPageUrl(wc.getURL())) wc.send('shell:look', look, palette);
    else if (findServerByUrl(wc.getURL())) wc.send('shell:water', look === 'water', palette, look);
  }
};
