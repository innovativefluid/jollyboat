import { ipcMain, net, safeStorage, session, shell, webContents, type BaseWindow, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { PALETTES, type TServerInput, type TSettings, type TTestResult, type TVoiceMember, type TVoiceReport, type TVoiceState } from '../shared/types';
import { finishPositioning, isWayland, refreshOverlay, setOverlayHeight, startPositioning } from './overlay';
import { editCustomCss, refreshCustomCss } from './customcss';
import { currentLang, onLanguageChange, t } from './lang';
import { applyColorMode } from './colormode';
import { broadcastLook, currentLook, currentPalette, wantedPicture } from './look';
import { getAutoStart, isAutoStartSupported, setAutoStart } from './autostart';
import { basicHeaderFor } from './basic-auth';
import { readCapped } from './fetch-safe';
import { getBridgeStatus, getBridgeToken } from './hotkeys/bridge';
import { isOwnPageUrl, ownPageOf } from './paths';
import { applySpellcheck } from './privacy';
import { buildExport, importInvite, importShared, parseShared, shareInvite, toCode } from './share';
import {
  canExcludeOwnAudioOnWindows,
  describeScreenAudio,
  getScreenAudioMode,
  startShareSound,
  stopPipeWireShare,
  unmutePipeWireShare,
  VIRTUAL_MIC_LABEL
} from './screen-audio';
import { refreshTrayTheme } from './tray';
import { diagnostics } from './diagnostics';
import { isServerFile, saveUrl } from './downloads';
import { ownsLinks, setOwnsLinks } from './deeplinks';
import { log } from './log';
import { getUpdateStatus, installUpdateNow, onUpdateStatus, openReleasePage, startUpdater, updatesFromStore } from './updater';
import {
  decryptPassword,
  findServerByUrl,
  getSettings,
  loginTokenFor,
  accountFor,
  setAccount,
  publicServer,
  normalizeUrl,
  publicServers,
  recordTest,
  removeServer,
  saveSettings,
  setLoginToken,
  clearInvite,
  upsertServer
} from './settings';

type THandlers = {
  connectToServer: (id: string) => void;
  getMainWindow: () => BaseWindow | null;
  spellcheckAtStart: boolean;
  /** the theme changed: window colours */
  onLookChange: () => void;
  /** a server page's voice state (each tab reports; main follows the one in a call) */
  onVoice: (wc: WebContents, voice: TVoiceState, channel: string, members: TVoiceMember[], streams: number) => void;
  /** sharkord's unread total from a page's title */
  onTitle: (wc: WebContents, count: number) => void;
  /** a notification from a page (browser mode), and a click on one */
  onNotification: (wc: WebContents) => void;
  onNotificationClick: (wc: WebContents) => void;
};

let spellcheckAtStartup = false;

// the settings / servers api is the setup window's alone; the bar, prompt and picker have their
// own channels with their own sender checks
const trusted = (event: IpcMainInvokeEvent | IpcMainEvent) => ownPageOf(event.senderFrame?.url ?? '') === 'launcher';

const guard =
  <T extends unknown[], R>(fn: (event: IpcMainInvokeEvent, ...args: T) => R) =>
  (event: IpcMainInvokeEvent, ...args: T): R => {
    if (!trusted(event)) throw new Error('not allowed from this page');

    return fn(event, ...args);
  };

// only these keys, only these shapes, from our own launcher
const pickSettingsPatch = (patch: unknown): Partial<TSettings> => {
  const p = (patch ?? {}) as Record<string, unknown>;
  const out: Partial<TSettings> = {};

  if (typeof p.spellcheck === 'boolean') out.spellcheck = p.spellcheck;
  if (typeof p.checkUpdates === 'boolean') out.checkUpdates = p.checkUpdates;
  if (p.onClose === 'minimize' || p.onClose === 'tray' || p.onClose === 'quit') out.onClose = p.onClose;
  if (typeof p.notifyTray === 'boolean') out.notifyTray = p.notifyTray;
  if (typeof p.overlay === 'boolean') out.overlay = p.overlay;
  if (typeof p.reopenTabs === 'boolean') out.reopenTabs = p.reopenTabs;
  if (typeof p.serverTabs === 'boolean') out.serverTabs = p.serverTabs;
  if (p.theme === 'none' || p.theme === 'jollyboat' || p.theme === 'water' || p.theme === 'retro' || p.theme === 'pixelsky' || p.theme === 'christmas' || p.theme === 'wanted' || p.theme === 'custom') out.theme = p.theme;
  const pal = (p.palettes ?? null) as Record<string, unknown> | null;
  if (pal) {
    const next = { ...getSettings().palettes };
    for (const k of Object.keys(PALETTES) as (keyof typeof PALETTES)[]) {
      if ((PALETTES[k] as readonly unknown[]).includes(pal[k])) (next as Record<string, unknown>)[k] = pal[k];
    }
    out.palettes = next;
  }
  if (p.colorMode === 'auto' || p.colorMode === 'dark' || p.colorMode === 'light') out.colorMode = p.colorMode;
  if (p.language === 'system' || p.language === 'en' || p.language === 'de' || p.language === 'pl') out.language = p.language;
  if (typeof p.overlayOpacity === 'number' && Number.isFinite(p.overlayOpacity)) out.overlayOpacity = Math.min(100, Math.max(0, Math.round(p.overlayOpacity)));

  return out;
};

/** adding a server that is already saved (say, its invite link pasted as a new server) updates
 * that one instead of making a twin: its name and proxy login stay unless new ones are given */
const sameServer = (input: TServerInput): TServerInput => {
  if (input.id) return input;
  let origin: string;
  try {
    origin = normalizeUrl(input.url);
  } catch {
    return input;
  }
  const saved = getSettings().servers.find((s) => s.url === origin);
  if (!saved) return input;
  return {
    ...input,
    id: saved.id,
    name: input.name.trim() || saved.name,
    basicAuth: input.basicAuth ?? (saved.basicAuth ? { username: saved.basicAuth.username, password: '' } : null)
  };
};

const pickServerInput = (input: unknown): TServerInput => {
  const i = (input ?? {}) as Record<string, unknown>;
  const auth = i.basicAuth as Record<string, unknown> | null | undefined;

  return {
    id: typeof i.id === 'string' ? i.id : undefined,
    url: String(i.url ?? '').slice(0, 2000),
    name: String(i.name ?? '').slice(0, 100),
    basicAuth:
      auth && typeof auth.username === 'string'
        ? { username: auth.username.slice(0, 200), password: String(auth.password ?? '').slice(0, 500) }
        : null,
    rememberLogin: i.rememberLogin === true,
    ...(Array.isArray(i.appLinks) ? { appLinks: i.appLinks.filter((s): s is string => typeof s === 'string').slice(0, 32) } : {})
  };
};

// a server's /info is a few kilobytes
const MAX_INFO = 1024 * 1024;

const testServer = async (input: TServerInput): Promise<TTestResult> => {
  let origin: string;

  try {
    origin = normalizeUrl(input.url);
  } catch {
    return { ok: false, error: t('not a url') };
  }

  const headers: Record<string, string> = {};

  if (input.basicAuth?.username) {
    // an empty password on edit means "keep the stored one"
    let password = input.basicAuth.password;

    if (!password && input.id) {
      const stored = getSettings().servers.find((s) => s.id === input.id)?.basicAuth;
      if (stored) password = decryptPassword(stored.passwordEnc);
    }

    headers['Authorization'] = basicHeaderFor(input.basicAuth.username, password);
  }

  try {
    // (a redirect is not followed with the proxy login on board: chromium would hand it to
    // whatever host the answer points at)
    const res = await net.fetch(`${origin}/info`, { headers, signal: AbortSignal.timeout(8000), redirect: headers['Authorization'] ? 'error' : 'follow' });

    if (res.status === 401) return { ok: false, status: 401, error: t('proxy login wrong or missing') };
    if (!res.ok) return { ok: false, status: res.status, error: `http ${res.status}` };

    const body = await readCapped(res, MAX_INFO);
    const info = body && JSON.parse(body.toString('utf8'));

    if (typeof info?.serverId !== 'string') return { ok: false, error: t('not a sharkord server') };

    return { ok: true, info, version: res.headers.get('x-sharkord-version') ?? undefined };
  } catch (err) {
    if (/redirect/i.test((err as Error).message)) return { ok: false, error: t('this address sends you on to another | use the one it ends at') };
    return { ok: false, error: `${t('unreachable')} | ${(err as Error).message.toLowerCase().replace(/^net::err_/, '').replace(/_/g, ' ')}` };
  }
};

/** a message from a page: only honoured when the frame belongs to a saved server */
const fromSavedServer = (event: IpcMainEvent) => !!findServerByUrl(event.senderFrame?.url ?? '');

const idList = (ids: unknown): string[] | null =>
  Array.isArray(ids) ? ids.filter((i): i is string => typeof i === 'string') : null;

export const registerIpc = ({ connectToServer, spellcheckAtStart, onLookChange, onVoice, onTitle, onNotification, onNotificationClick }: THandlers) => {
  spellcheckAtStartup = spellcheckAtStart;

  // sync bootstrap for the preload. the bridge token and the capture patch go only to pages
  // of a saved server, never to whatever else the window may have been navigated to
  ipcMain.on('shell:bootstrap', (event) => {
    const url = event.senderFrame?.url ?? '';
    const own = isOwnPageUrl(url);
    const server = own ? undefined : findServerByUrl(url);
    const bridge = getBridgeStatus();

    event.returnValue = {
      ownPage: ownPageOf(url),
      isSavedServer: !!server,
      desktop: !!server,
      platform: process.platform,
      version: __APP_VERSION__,
      storeUpdates: updatesFromStore(),
      lang: currentLang(),
      wayland: isWayland(),
      bridge: server && bridge.ownedByUs ? { ownedByUs: true, token: getBridgeToken() } : null,
      // sharkord's own login, kept across launches (the page would hold it in localStorage anyway)
      // (account: whether this server's sharkord name and password are kept, see server:relogin)
      login: server ? { token: loginTokenFor(server), account: !!accountFor(server) } : null,
      colorMode: getSettings().colorMode,
      look: currentLook(),
      palette: currentPalette(),
      water: !!server && currentLook() === 'water',
      softGl: process.env.JOLLYBOAT_SOFT_GL === '1',
      screenAudio: server
        ? {
            pipewire: getScreenAudioMode() === 'pipewire',
            virtualMic: VIRTUAL_MIC_LABEL,
            // windows before 22H2: loopbackWithoutChrome fails, so the restrict constraint is dropped
            dropRestrict: process.platform === 'win32' && !canExcludeOwnAudioOnWindows()
          }
        : null
    };
  });

  // from saved server pages only: voice state for the tray, and new-message notifications
  // the overlay page measured itself
  ipcMain.on('overlay:height', (event, h: unknown) => {
    if (ownPageOf(event.senderFrame?.url ?? '') !== 'overlay') return;
    setOverlayHeight(event.sender, Number(h));
  });
  // the overlay while it is being placed: its done button
  ipcMain.on('overlay:done', (event) => {
    if (ownPageOf(event.senderFrame?.url ?? '') !== 'overlay') return;
    finishPositioning(event.sender);
  });
  ipcMain.on('server:voice', (event, state: TVoiceReport) => {
    if (!fromSavedServer(event)) return;

    const voice = {
      connected: state?.connected === true,
      inVoice: state?.inVoice === true,
      micMuted: state?.micMuted === true,
      deafened: state?.deafened === true,
      speaking: state?.speaking === true
    };
    // the page is not trusted with shapes: names are cut short, a call has at most 50 rows here
    const members = (Array.isArray(state?.members) ? state.members : []).slice(0, 50).map((m) => ({
      name: String(m?.name ?? '').slice(0, 64),
      self: m?.self === true,
      speaking: m?.speaking === true,
      micMuted: m?.micMuted === true,
      deafened: m?.deafened === true,
      sharing: m?.sharing === true,
      video: m?.video === true
    }));
    onVoice(event.sender, voice, String(state?.channel ?? '').slice(0, 64), members, voice.inVoice ? Math.max(0, Math.min(99, Number(state?.streams) || 0)) : 0);
  });
  ipcMain.on('server:notification', (event) => {
    if (fromSavedServer(event)) onNotification(event.sender);
  });
  // pipewire screen-share audio, driven by the page's getDisplayMedia wrapper
  ipcMain.handle('server:screen-audio', (event, step: unknown) => {
    if (!findServerByUrl(event.senderFrame?.url ?? '')) return false;
    if (step === 'start') return startShareSound(event.sender);
    if (step === 'unmute') return unmutePipeWireShare(), true;
    if (step === 'stop') return stopPipeWireShare(), true;
    return false;
  });

  // the page reports sharkord's login token (or that the server rejected the held one)
  ipcMain.on('server:login', (event, token: unknown) => {
    const server = findServerByUrl(event.senderFrame?.url ?? '');
    if (!server) return;
    if (token === null) setLoginToken(server.id, null);
    else if (typeof token === 'string' && token.length > 0 && token.length <= 4096) {
      setLoginToken(server.id, token);
      clearInvite(server.id);
    }
  });

  // "remember my login" (the server's opt-in): the name and password of a login that just worked
  // on the page are kept
  // the wanted theme's wall, for the page's preload and our own windows
  ipcMain.handle('shell:wanted', (event, name: unknown) => wantedPicture(event.senderFrame?.url ?? '', name));

  ipcMain.handle('server:remembers', (event) => !!findServerByUrl(event.senderFrame?.url ?? '')?.rememberLogin);
  ipcMain.on('server:account', (event, raw: unknown) => {
    const server = findServerByUrl(event.senderFrame?.url ?? '');
    const a = (raw ?? {}) as Record<string, unknown>;
    if (!server?.rememberLogin || typeof a.identity !== 'string' || typeof a.password !== 'string') return;
    if (!a.identity || !a.password || a.identity.length > 200 || a.password.length > 1000) return;
    setAccount(server.id, { identity: a.identity, password: a.password });
    log('login', 'sharkord login kept for this server');
  });

  // ...and used when the page has no token the server still takes: a login like the page's own
  // (POST /login), from here so the password never goes back to the page. at most one try a
  // minute for a server (its lockout counts failures); a login the server turns down is forgotten
  const lastRelogin = new Map<string, number>();
  ipcMain.handle('server:relogin', async (event): Promise<{ token?: string; refused?: boolean }> => {
    const server = findServerByUrl(event.senderFrame?.url ?? '');
    const account = server && accountFor(server);
    if (!server || !account) return {};
    if (Date.now() - (lastRelogin.get(server.id) ?? 0) < 60_000) return {};
    lastRelogin.set(server.id, Date.now());
    try {
      const res = await session.defaultSession.fetch(`${server.url}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity: account.identity, password: account.password }),
        // (never on to another address with the password in it)
        redirect: 'error',
        signal: AbortSignal.timeout(10_000)
      });
      const body = (await res.json().catch(() => null)) as { token?: unknown; errors?: unknown } | null;
      // sharkord's own "no" (wrong password, banned, local logins off): 400 with its field errors.
      // (a 401/403 would be a proxy in front of it, a 429 its lockout: nothing to forget)
      if (res.status === 400 && body?.errors) {
        setAccount(server.id, null);
        log('login', 'the server turned the kept login down: forgotten');
        return { refused: true };
      }
      const token = res.ok ? body?.token : null;
      if (typeof token !== 'string' || !token || token.length > 4096) {
        log('login', 'login again did not work', res.status);
        return {};
      }
      setLoginToken(server.id, token);
      log('login', 'logged in again with the kept login');
      return { token };
    } catch (err) {
      log('login', 'login again failed:', (err as Error).name);
      return {};
    }
  });

  // sharkord's title carries its own unread total: "name (3)"
  ipcMain.on('server:title', (event, title: unknown) => {
    if (!fromSavedServer(event) || typeof title !== 'string') return;
    const m = /\((\d+)\)\s*$/.exec(title);
    onTitle(event.sender, m ? Math.min(999, Number(m[1])) : 0);
  });

  // warnings from the page side, for diagnostics
  // the save buttons next to sharkord's links: only the server's own files
  ipcMain.on('server:save', (event, url: unknown) => {
    if (!fromSavedServer(event) || typeof url !== 'string' || !isServerFile(url, event.senderFrame?.url ?? '')) return;
    saveUrl(event.sender, url);
  });

  ipcMain.on('server:log', (event, text: unknown) => {
    if (!fromSavedServer(event) || typeof text !== 'string') return;
    log('page', text.slice(0, 500));
  });

  ipcMain.on('server:notification-click', (event) => {
    if (fromSavedServer(event)) onNotificationClick(event.sender);
  });

  ipcMain.handle('settings:get', guard(() => ({ ...getSettings(), secureStorage: safeStorage.isEncryptionAvailable(), spellcheckAtStart: spellcheckAtStartup })));
  ipcMain.handle('settings:save', guard((_e, patch: unknown) => {
    const picked = pickSettingsPatch(patch);
    const saved = saveSettings(picked);
    if (picked.spellcheck !== undefined) applySpellcheck(saved.spellcheck);
    if (picked.checkUpdates === true) startUpdater();
    if (picked.overlay !== undefined || picked.overlayOpacity !== undefined) refreshOverlay();
    if (picked.theme !== undefined || picked.palettes !== undefined) {
      refreshCustomCss();
      broadcastLook();
      refreshTrayTheme();
      onLookChange();
    }
    if (picked.colorMode !== undefined) applyColorMode();
    if (picked.serverTabs !== undefined) onLookChange();
    if (picked.language !== undefined) onLanguageChange();
    return saved;
  }));
  ipcMain.handle('servers:list', guard(() => publicServers()));
  // saving also tests the connection and records the outcome on the entry
  ipcMain.handle('servers:save', guard(async (_e, raw: unknown) => {
    const input = sameServer(pickServerInput(raw));
    const entry = upsertServer(input);
    const test = await testServer({ ...input, id: entry.id });

    recordTest(entry.id, { ok: test.ok, status: test.ok ? undefined : test.status }, test.ok ? test.info.name : undefined);

    return { server: publicServer(getSettings().servers.find((s) => s.id === entry.id)!), test };
  }));
  ipcMain.handle('servers:remove', guard((_e, id: unknown) => removeServer(String(id))));
  ipcMain.handle('servers:connect', guard((_e, id: unknown) => connectToServer(String(id))));
  ipcMain.handle('bridge:status', guard(() => getBridgeStatus()));
  ipcMain.handle('css:edit', guard(() => editCustomCss()));
  ipcMain.handle('overlay:position', guard(() => startPositioning()));
  ipcMain.handle('screenAudio:info', guard(() => describeScreenAudio()));

  // sharing: ids null = every server; passwords only when asked
  ipcMain.handle('share:code', guard((_e, ids: unknown, withPasswords: unknown, invite: unknown) => {
    const list = idList(ids);
    const one = list?.length === 1 ? getSettings().servers.find((s) => s.id === list[0]) : undefined;
    return toCode(buildExport(list, withPasswords === true, one ? shareInvite(invite, one.url) : undefined));
  }));
  // a share code, or a plain sharkord invite link
  ipcMain.handle('share:importText', guard(async (_e, text: unknown) => {
    const s = String(text ?? '').slice(0, 200_000);
    const invited = await importInvite(s, async (url) => {
      try {
        return (await net.fetch(`${url}/info`, { signal: AbortSignal.timeout(8000) })).status;
      } catch {
        return null;
      }
    });
    return invited ?? importShared(parseShared(s));
  }));
  ipcMain.handle('app:website', guard(() => shell.openExternal('https://innovativefluid.net')));
  // sharkord:// links: whether they open here (null: the system decides), and the switch
  ipcMain.handle('links:get', guard(() => ownsLinks()));
  ipcMain.handle('links:set', guard((_e, on: unknown) => setOwnsLinks(on === true)));
  ipcMain.handle('autostart:get', guard(() => ({ supported: isAutoStartSupported(), enabled: getAutoStart() })));
  ipcMain.handle('autostart:set', guard((_e, enabled: unknown) => setAutoStart(enabled === true)));
  ipcMain.handle('update:status', guard(() => getUpdateStatus()));
  ipcMain.handle('update:install', guard(() => installUpdateNow()));
  ipcMain.handle('update:open', guard(() => openReleasePage()));
  ipcMain.handle('diag:text', guard(() => diagnostics()));

  // update news goes to whichever of our pages are open (the launcher shows it)
  onUpdateStatus((status) => {
    for (const wc of webContents.getAllWebContents()) if (isOwnPageUrl(wc.getURL())) wc.send('update:status', status);
  });
};
