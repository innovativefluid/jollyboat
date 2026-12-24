import { app, safeStorage } from 'electron';
import { randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PALETTES, type TPalettes, type TServerEntry, type TServerInput, type TSettings } from '../shared/types';
import { INVITE_CODE, parseInvite } from '../shared/invite';
import { log } from './log';

const DEFAULTS: TSettings = {
  servers: [],
  reopenTabs: true,
  lastActiveServerId: null,
  onClose: 'minimize',
  spellcheck: false,
  checkUpdates: true,
  notifyTray: true,
  autostart: false,
  overlay: false,
  overlayOpacity: 75,
  theme: 'none',
  palettes: { retro: 'pink', water: 'blue', christmas: 'classic', pixelsky: 'blue', wanted: 'rust' },
  colorMode: 'auto',
  language: 'system',
  overlayPosition: null,
  windowBounds: null,
  lastSourceName: null,
  lastSound: 'all',
  serverTabs: true,
  openServers: []
};

const filePath = () => join(app.getPath('userData'), 'settings.json');

let cache: TSettings | null = null;

// settings.json is user-writable: keep only values of the right shape
const sanitize = (raw: unknown): TSettings => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: TSettings = { ...DEFAULTS };

  if (Array.isArray(r.servers)) {
    out.servers = r.servers.flatMap((s): TServerEntry[] => {
      const e = (s ?? {}) as Record<string, unknown>;
      if (typeof e.id !== 'string' || typeof e.url !== 'string') return [];
      // (an address as the app writes it, http or https: anything else never was a server)
      let url: string;
      try {
        const u = new URL(e.url);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return [];
        url = u.origin;
      } catch {
        return [];
      }
      const auth = e.basicAuth as Record<string, unknown> | undefined;
      const test = e.lastTest as Record<string, unknown> | undefined;
      const acct = e.account as Record<string, unknown> | undefined;
      return [
        {
          id: e.id,
          url,
          name: typeof e.name === 'string' ? e.name : new URL(url).host,
          ...(auth && typeof auth.username === 'string' && typeof auth.passwordEnc === 'string'
            ? { basicAuth: { username: auth.username, passwordEnc: auth.passwordEnc } }
            : {}),
          ...(test && typeof test.ok === 'boolean' && typeof test.at === 'number'
            ? { lastTest: { ok: test.ok, at: test.at, ...(typeof test.status === 'number' ? { status: test.status } : {}) } }
            : {}),
          ...(typeof e.loginEnc === 'string' ? { loginEnc: e.loginEnc } : {}),
          ...(e.rememberLogin === true ? { rememberLogin: true } : {}),
          ...(e.rememberLogin === true && acct && typeof acct.identity === 'string' && typeof acct.passwordEnc === 'string'
            ? { account: { identity: acct.identity, passwordEnc: acct.passwordEnc } }
            : {}),
          ...(typeof e.invite === 'string' && INVITE_CODE.test(e.invite) ? { invite: e.invite } : {}),
          ...(Array.isArray(e.appLinks) && e.appLinks.some(isScheme) ? { appLinks: [...new Set(e.appLinks.filter(isScheme))].slice(0, 32) } : {})
        }
      ];
    });
  }

  if (r.colorMode === 'auto' || r.colorMode === 'dark' || r.colorMode === 'light') out.colorMode = r.colorMode;
  if (r.theme === 'none' || r.theme === 'jollyboat' || r.theme === 'water' || r.theme === 'retro' || r.theme === 'pixelsky' || r.theme === 'christmas' || r.theme === 'wanted' || r.theme === 'custom') out.theme = r.theme;
  const pal = (r.palettes ?? {}) as Record<string, unknown>;
  const pick = <K extends keyof typeof PALETTES>(k: K, v: unknown): TPalettes[K] => ((PALETTES[k] as readonly unknown[]).includes(v) ? (v as TPalettes[K]) : (PALETTES[k][0] as TPalettes[K]));
  out.palettes = { retro: pick('retro', pal.retro), water: pick('water', pal.water), christmas: pick('christmas', pal.christmas), pixelsky: pick('pixelsky', pal.pixelsky), wanted: pick('wanted', pal.wanted) };
  if (r.language === 'system' || r.language === 'en' || r.language === 'de' || r.language === 'pl') out.language = r.language;
  if (r.onClose === 'minimize' || r.onClose === 'tray' || r.onClose === 'quit') out.onClose = r.onClose;
  for (const key of ['spellcheck', 'checkUpdates', 'notifyTray', 'autostart', 'overlay', 'serverTabs', 'reopenTabs'] as const) {
    if (typeof r[key] === 'boolean') out[key] = r[key] as boolean;
  }
  const b = r.windowBounds as Record<string, unknown> | undefined;
  if (b && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k]))) {
    out.windowBounds = { x: b.x as number, y: b.y as number, width: Math.max(300, b.width as number), height: Math.max(200, b.height as number) };
  }
  if (Number.isFinite(r.overlayOpacity)) out.overlayOpacity = Math.min(100, Math.max(0, Math.round(r.overlayOpacity as number)));
  const op = r.overlayPosition as Record<string, unknown> | undefined;
  if (op && Number.isFinite(op.x) && Number.isFinite(op.y)) out.overlayPosition = { x: op.x as number, y: op.y as number };
  for (const key of ['updateReady', 'updateTried'] as const) {
    if (typeof r[key] === 'string' && /^\d+\.\d+\.\d+$/.test(r[key] as string)) out[key] = r[key] as string;
  }
  if (r.startHiddenOnce === true) out.startHiddenOnce = true;
  if (typeof r.lastSourceName === 'string') out.lastSourceName = r.lastSourceName.slice(0, 200);
  if (typeof r.lastSound === 'string') out.lastSound = r.lastSound.slice(0, 200);
  if (Array.isArray(r.openServers)) {
    out.openServers = [...new Set(r.openServers.filter((id): id is string => typeof id === 'string' && out.servers.some((s) => s.id === id)))];
  }
  if (typeof r.lastActiveServerId === 'string' && out.servers.some((s) => s.id === r.lastActiveServerId)) out.lastActiveServerId = r.lastActiveServerId;
  // up to 0.4.3 a server opened at start when marked (autoConnectServerId) or when it was the only
  // one; now the tabs from last time come back. the first start after that keeps what opened then
  if (typeof r.reopenTabs !== 'boolean') {
    const auto = out.servers.find((s) => s.id === r.autoConnectServerId) ?? (out.servers.length === 1 ? out.servers[0] : undefined);
    if (auto) {
      if (!out.openServers.includes(auto.id)) out.openServers = [auto.id, ...out.openServers];
      out.lastActiveServerId = auto.id;
    } else if ('autoConnectServerId' in r) out.openServers = []; // the setup window opened at start
  }

  return out;
};

// the servers and their logins live in this one file, so it is never left half-written: a save
// goes to a file next to it that then takes its place, and every start keeps a copy of the file
// it could read (settings.json.bak). a file that cannot be read (a crash or power cut while an
// older version wrote it, a full disk) is set aside as settings.json.broken, and the copy is used
const read = (file: string) => sanitize(JSON.parse(readFileSync(file, 'utf8')));
export const getSettings = (): TSettings => {
  if (cache) return cache;

  const file = filePath();
  try {
    cache = read(file);
    try {
      copyFileSync(file, `${file}.bak`);
    } catch {
      /* no copy this time */
    }
  } catch {
    const had = existsSync(file);
    try {
      if (had) renameSync(file, `${file}.broken`);
    } catch {
      /* it stays where it is; the next save replaces it */
    }
    try {
      cache = read(`${file}.bak`);
      log('settings', 'settings.json could not be read: using the copy from the last start');
    } catch {
      cache = { ...DEFAULTS };
      if (had) log('settings', 'settings.json could not be read and there is no copy: starting fresh');
    }
  }

  return cache!;
};

let saveFailed = false;
// a link type to another app, as kept with a server (steam, spotify; never the web's own)
const isScheme = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9+.-]{0,31}$/.test(v) && v !== 'http' && v !== 'https';

const serverListeners = new Set<() => void>();
/** called after any change to the server list (basic-auth filter follows it) */
export const onServersChanged = (l: () => void) => serverListeners.add(l);

export const saveSettings = (patch: Partial<TSettings>) => {
  const next = { ...getSettings(), ...patch };

  // (in memory first: a save that fails must not take the change back, nor stop its caller)
  cache = next;
  const file = filePath();
  const text = JSON.stringify(next, null, 2);
  try {
    mkdirSync(app.getPath('userData'), { recursive: true });
    // passwords and the login token are in here (encrypted when there is a keyring): owner only
    writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
    try {
      renameSync(`${file}.tmp`, file);
    } catch {
      // windows: something holds the file open (a virus scanner, a backup): written in place
      writeFileSync(file, text, { mode: 0o600 });
    }
    try {
      chmodSync(file, 0o600); // files from older versions
    } catch {
      /* windows: acls, not modes */
    }
    saveFailed = false;
  } catch (err) {
    // (said once, not on every window move)
    if (!saveFailed) log('settings', 'could not save:', (err as NodeJS.ErrnoException).code ?? 'error');
    saveFailed = true;
  }

  return next;
};

const encrypt = (value: string) =>
  safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(value).toString('base64')
    : Buffer.from(value, 'utf8').toString('base64');

export const decryptPassword = (enc: string) => {
  const buf = Buffer.from(enc, 'base64');

  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8');
  } catch {
    return buf.toString('utf8');
  }
};

export const normalizeUrl = (input: string) => {
  const withScheme = /^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`;
  const url = new URL(withScheme);

  return url.origin;
};

export const upsertServer = (input: TServerInput): TServerEntry => {
  const settings = getSettings();
  const existing = input.id ? settings.servers.find((s) => s.id === input.id) : undefined;

  const entry: TServerEntry = {
    id: existing?.id ?? randomUUID(),
    name: input.name.trim() || new URL(normalizeUrl(input.url)).host,
    url: normalizeUrl(input.url),
    ...(existing?.lastTest && existing.url === normalizeUrl(input.url) ? { lastTest: existing.lastTest } : {})
  };
  // an invite: given, or in the address (an invite link pasted as the url), or kept from before
  const invite =
    input.invite === null ? undefined : (input.invite && INVITE_CODE.test(input.invite) ? input.invite : undefined) ?? parseInvite(input.url)?.code ?? (existing?.url === entry.url ? existing?.invite : undefined);
  if (invite) entry.invite = invite;

  // the login token belongs to one origin
  if (existing?.loginEnc && existing.url === entry.url) entry.loginEnc = existing.loginEnc;
  // remembering the sharkord login: its own switch (kept as it was when the input does not say);
  // the account goes with the switch and with the address
  if (input.rememberLogin ?? existing?.rememberLogin) {
    entry.rememberLogin = true;
    if (existing?.account && existing.url === entry.url) entry.account = existing.account;
  }

  // allowed app links stay with the address; the editor may take some away, never add
  if (existing?.appLinks && existing.url === entry.url) {
    const kept = input.appLinks ? existing.appLinks.filter((s) => input.appLinks!.includes(s)) : existing.appLinks;
    if (kept.length) entry.appLinks = kept;
  }

  if (input.basicAuth && input.basicAuth.username) {
    entry.basicAuth = {
      username: input.basicAuth.username,
      // an empty password on edit keeps the stored one
      passwordEnc:
        input.basicAuth.password || !existing?.basicAuth
          ? encrypt(input.basicAuth.password)
          : existing.basicAuth.passwordEnc
    };
  }

  const servers = existing
    ? settings.servers.map((s) => (s.id === entry.id ? entry : s))
    : [...settings.servers, entry];

  saveSettings({ servers });
  serverListeners.forEach((l) => l());

  return entry;
};

export const removeServer = (id: string) => {
  const settings = getSettings();

  saveSettings({
    servers: settings.servers.filter((s) => s.id !== id),
    lastActiveServerId: settings.lastActiveServerId === id ? null : settings.lastActiveServerId,
    openServers: settings.openServers.filter((o) => o !== id)
  });
  serverListeners.forEach((l) => l());
};

/** the outcome of a connection test; a server still named after its address (added from a link)
 * takes the name the server gives itself */
export const recordTest = (id: string, result: { ok: boolean; status?: number }, serverName?: string) => {
  const settings = getSettings();
  const named = (s: TServerEntry) => (serverName?.trim() && s.name === new URL(s.url).host ? { name: serverName.trim().slice(0, 100) } : {});

  saveSettings({
    servers: settings.servers.map((s) => (s.id === id ? { ...s, ...named(s), lastTest: { ...result, at: Date.now() } } : s))
  });
  serverListeners.forEach((l) => l());
};

export const findServerByUrl = (url: string) => {
  let origin: string;

  try {
    origin = new URL(url).origin;
  } catch {
    return undefined;
  }

  return getSettings().servers.find((s) => s.url === origin);
};

/** Servers as shown to the renderer: no secrets, only whether auth is set. */
// sharkord's login token for a server page (null when none is held)
export const loginTokenFor = (server: TServerEntry) => (server.loginEnc ? decryptPassword(server.loginEnc) : null);

/** an invite is done with once someone logged in on that server */
export const clearInvite = (id: string) => {
  const settings = getSettings();
  if (!settings.servers.some((s) => s.id === id && s.invite)) return;
  saveSettings({ servers: settings.servers.map((s) => (s.id === id ? (({ invite, ...rest }) => rest)(s) : s)) });
};

export const setLoginToken = (id: string, token: string | null) => {
  const settings = getSettings();
  const server = settings.servers.find((s) => s.id === id);

  if (!server) return;
  if (token ? server.loginEnc && decryptPassword(server.loginEnc) === token : !server.loginEnc) return;
  saveSettings({
    servers: settings.servers.map((s) => {
      if (s.id !== id) return s;
      const { loginEnc, ...rest } = s;
      return token ? { ...rest, loginEnc: encrypt(token) } : rest;
    })
  });
};

/** a server as our own pages get it: no token, no passwords, only whether they are there */
export const publicServer = ({ basicAuth, loginEnc, account, ...rest }: TServerEntry) => ({
  ...rest,
  basicAuth: basicAuth ? { username: basicAuth.username, passwordEnc: '', hasPassword: decryptPassword(basicAuth.passwordEnc) !== '' } : undefined,
  account: account ? { identity: account.identity, passwordEnc: '' } : undefined
});
export const publicServers = () => getSettings().servers.map(publicServer);

/** the sharkord account of a server with "remember my login": kept (a login on its page worked),
 * or forgotten (null: the server turned it down) */
export const setAccount = (id: string, account: { identity: string; password: string } | null) => {
  const settings = getSettings();
  const server = settings.servers.find((s) => s.id === id);

  if (!server || (account ? !server.rememberLogin : !server.account)) return;
  if (account && server.account?.identity === account.identity && decryptPassword(server.account.passwordEnc) === account.password) return;
  saveSettings({
    servers: settings.servers.map((s) => {
      if (s.id !== id) return s;
      const { account: _old, ...rest } = s;
      return account ? { ...rest, account: { identity: account.identity, passwordEnc: encrypt(account.password) } } : rest;
    })
  });
};
/** a link type this server's page may open from now on without asking */
export const allowAppLink = (id: string, scheme: string) => {
  if (!isScheme(scheme)) return;
  const settings = getSettings();
  saveSettings({
    servers: settings.servers.map((s) => (s.id !== id || s.appLinks?.includes(scheme) ? s : { ...s, appLinks: [...(s.appLinks ?? []), scheme].slice(-32) }))
  });
  serverListeners.forEach((l) => l());
};
export const accountFor = (server: TServerEntry) =>
  server.rememberLogin && server.account ? { identity: server.account.identity, password: decryptPassword(server.account.passwordEnc) } : null;
