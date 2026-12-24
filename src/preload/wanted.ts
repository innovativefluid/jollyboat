// the Wanted theme: its wall behind the Sharkord page (the theme's css draws the ink in front of
// it). What is sprayed on it is the name of the channel you are in; another channel whips the
// view along the wall and sprays the new one. Without a channel (a private message, a settings
// screen) the view is down the road.

import { ipcRenderer } from 'electron';
import type { TPaint } from '../renderer/theme/wanted/letters';
import { createWantedScene, type TWantedScene } from '../renderer/theme/wanted/scene';

const PAINTS: readonly string[] = ['rust', 'blood', 'toxic', 'chrome'];

/** the name of the channel that is open, from its row in the list; null without one */
const channelName = () => {
  if (document.documentElement.hasAttribute('data-jb-settings')) return null;
  const row = document.querySelector('[data-testid="channel-item"].bg-accent');
  if (!row) return null;
  const label = row.querySelector('span:not(:empty)') ?? row;
  return label.textContent?.trim() || null;
};

export const startPageWanted = (focused: () => boolean, palette: () => string): TWantedScene | null => {
  if (!document.body) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'jb-wanted';
  canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:-1;pointer-events:none;';
  document.body.prepend(canvas);
  const dark = () => !document.documentElement.classList.contains('light');
  const scene = createWantedScene(canvas, {
    load: async (name) => new Blob([(await ipcRenderer.invoke('shell:wanted', name)) as Uint8Array<ArrayBuffer>]),
    paint: () => (PAINTS.includes(palette()) ? palette() : 'rust') as TPaint,
    dark,
    focused,
    fallback: document.title.replace(/^\(\d+\)\s*/, '')
  });
  if (!scene) {
    canvas.remove();
    return null;
  }

  // the page has no event for "another channel": looked up twice a second (two selectors), and
  // right after a click
  let wasDark = dark();
  const look = () => {
    if (document.hidden) return;
    const chat = document.querySelector('main')?.getBoundingClientRect();
    // the messages stand at the left: the wall is seen best right of them
    const free = document.querySelector('main [class*="group/voice-stage"]') ? 0 : 0.2;
    if (chat && chat.width > 200) scene.open(Math.round(chat.left + chat.width * free), Math.round(chat.width * (1 - free)));
    scene.go(channelName());
    if (dark() !== wasDark) {
      wasDark = !wasDark;
      scene.refresh();
    }
  };
  // until the page shows its channels there is nothing to spray: a moment's patience
  const since = performance.now();
  const first = window.setInterval(() => {
    if (!channelName() && performance.now() - since < 4000) return;
    clearInterval(first);
    look();
  }, 100);
  const timer = window.setInterval(() => performance.now() - since > 4000 && look(), 500);
  const click = () => window.setTimeout(look, 60);
  const move = (e: PointerEvent) => scene.pointer(e.clientX, e.clientY);
  window.addEventListener('click', click, { passive: true, capture: true });
  window.addEventListener('pointermove', move, { passive: true, capture: true });
  // for tuning (the preload's world): __wantedCost()
  Object.assign(globalThis, { __wantedCost: () => scene.cost() });
  return {
    ...scene,
    stop: () => {
      clearInterval(first);
      clearInterval(timer);
      window.removeEventListener('click', click, { capture: true });
      window.removeEventListener('pointermove', move, { capture: true });
      scene.stop();
      canvas.remove();
    }
  };
};
