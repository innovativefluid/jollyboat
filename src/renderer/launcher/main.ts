import { isTinted, type TImported, type TPalette, type TServerEntry, type TServerInput, type TSettings, type TTintedTheme, type TUpdateStatus } from '../../shared/types';
import { bootTheme, hint, segment, toast } from '../theme/ui';
import { t, translatePage } from '../i18n';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

translatePage();
const { fx } = bootTheme({ boat: true });

const list = $('server-list');
const editorPanel = $('editor');
const fUrl = $<HTMLInputElement>('f-url');
const fName = $<HTMLInputElement>('f-name');
const fUser = $<HTMLInputElement>('f-user');
const fPass = $<HTMLInputElement>('f-pass');
const testStatus = $('test-status');
const listStatus = $('list-status');
const shareStatus = $('share-status');
const deleteBtn = $<HTMLButtonElement>('delete');
const openBtn = $<HTMLButtonElement>('open-now');
const shareRow = $('share-row');
const authBox = $<HTMLInputElement>('use-auth');
const authFields = $('auth-fields');
const rememberBox = $<HTMLInputElement>('remember-login');
const rememberFields = $('remember-fields');
const rememberStatus = $('remember-status');
const right = $('right');

let editingId: string | undefined;
let servers: TServerEntry[] = [];
let confirmingRemove = false;

// a server that failed to open comes back here with its id and the reason; the row shows it
const query = new URLSearchParams(location.search);
const failures = new Map<string, string>();
if (query.get('server') && query.get('error')) failures.set(query.get('server')!, query.get('error')!);

// ---- servers list ---------------------------------------------------------------------------

const testLabel = (s: TServerEntry) => {
  if (!s.lastTest || s.lastTest.ok) return '';
  return ` | ${s.lastTest.status === 401 ? t('auth problem') : t('unreachable')}`;
};

const renderStartup = () => {
  $('startup-line').textContent = `| ${t('{keys} opens this window', { keys: `${window.shell.platform === 'darwin' ? 'cmd' : 'ctrl'}+shift+s` })}`;
};

const renderServers = async () => {
  servers = await window.shell.listServers();
  renderStartup();
  list.innerHTML = '';

  $('intro').hidden = servers.length > 0;
  if (servers.length === 0) {
    list.innerHTML = `<div class="hint">${t('no servers yet | add the url of a sharkord server')}</div>`;
    return;
  }

  for (const server of servers) {
    const row = document.createElement('div');
    const failure = failures.get(server.id);
    row.className = `item${server.id === editingId ? ' on' : ''}${failure ? ' failed' : ''}`;
    row.innerHTML = `
      <span class="dot"></span>
      <div class="grow"><div class="name"></div><div class="meta"></div></div>
      <button class="pill small alt connect">${t('open')}</button>`;
    row.querySelector('.dot')!.className = `dot ${failure ? 'bad' : server.lastTest ? (server.lastTest.ok ? 'ok' : 'bad') : 'none'}`;
    row.querySelector('.name')!.textContent = server.name;
    row.querySelector('.meta')!.textContent = failure
      ? `! ${failure}`
      : `${server.url.replace(/^https?:\/\//, '')}${server.basicAuth ? ` | ${t('proxy login')}` : ''}${server.invite ? ` | ${t('invite')}` : ''}${testLabel(server)}`;
    row.querySelector<HTMLButtonElement>('.connect')!.onclick = (e) => {
      e.stopPropagation();
      // behind a proxy login without its password (a share code without it): ask for it first
      if (server.basicAuth && !server.basicAuth.hasPassword) return void askPassword(server.id, t('needs the proxy password first'));
      window.shell.connect(server.id);
    };
    row.onclick = () => openEditor(server);
    list.appendChild(row);
  }
};

// ---- editor ----------------------------------------------------------------------------------

const formInput = (): TServerInput => ({
  id: editingId,
  url: fUrl.value,
  name: fName.value,
  basicAuth: authBox.checked && fUser.value ? { username: fUser.value, password: fPass.value } : null,
  rememberLogin: rememberBox.checked,
  appLinks: editLinks
});

// the link types to other apps the server's page opens without asking; × takes one away (saved
// with the rest of the editor)
let editLinks: string[] = [];
const renderLinks = () => {
  const box = $('app-link-list');
  box.replaceChildren(
    ...editLinks.map((scheme) => {
      const b = document.createElement('button');
      b.className = 'pill minor small';
      b.textContent = `${scheme}: ×`;
      b.title = t('ask again before opening {scheme} links', { scheme: `${scheme}:` });
      b.onclick = () => {
        editLinks = editLinks.filter((s) => s !== scheme);
        renderLinks();
      };
      return b;
    })
  );
  $('app-links').hidden = !editLinks.length;
};

const resetRemove = () => {
  confirmingRemove = false;
  deleteBtn.textContent = t('remove');
};

const openEditor = (server?: TServerEntry) => {
  editingId = server?.id;
  $('editor-title').textContent = server ? t('edit server') : t('add server');
  fUrl.value = server?.url ?? '';
  fName.value = server?.name ?? '';
  fUser.value = server?.basicAuth?.username ?? '';
  fPass.value = '';
  fPass.placeholder = server?.basicAuth ? 'unchanged' : '';
  authBox.checked = !!server?.basicAuth;
  authFields.hidden = !authBox.checked;
  rememberBox.checked = !!server?.rememberLogin;
  editLinks = [...(server?.appLinks ?? [])];
  renderLinks();
  rememberFields.hidden = !rememberBox.checked;
  // (the name only: the password stays in the main process)
  hint(rememberStatus, server?.account ? t('kept for {name}', { name: server.account.identity }) : t('kept from your next login in sharkord on'), server?.account ? 'good' : undefined);
  checkUrl();
  deleteBtn.hidden = !server;
  openBtn.hidden = !server;
  shareRow.hidden = !server;
  resetRemove();
  hint(testStatus, '');
  hint(shareStatus, '');
  $<HTMLInputElement>('share-invite').value = '';
  editorPanel.hidden = false;
  editorPanel.classList.add('enter');
  right.classList.add('editing');
  renderServers();
  fUrl.focus();
};

const closeEditor = () => {
  editingId = undefined;
  editorPanel.hidden = true;
  editorPanel.classList.remove('enter');
  right.classList.remove('editing');
  $('editor-title').textContent = t('server');
  resetRemove();
  renderServers();
};

// saving tests the connection too; a failed test still saves
const save = async () => {
  if (editorPanel.hidden) return;
  if (!fUrl.value.trim()) return hint(testStatus, t('url missing'), 'bad');

  hint(testStatus, t('testing'));

  try {
    const { server, test } = await window.shell.saveServer(formInput());
    fx.burstAt($('save'), 10);
    toast(t('saved'));
    failures.delete(server.id);
    openEditor(server);
    if (test.ok) {
      hint(testStatus, `saved | ${test.info.name}${test.version ? ` | sharkord ${test.version}` : ''}${server.invite ? ` | ${t('invite')}` : ''}`, 'good');
    } else {
      hint(testStatus, `${t('saved')} | ${test.error}`, 'bad');
    }
  } catch (err) {
    hint(testStatus, (err as Error).message.replace(/^.*Error: /, ''), 'bad');
  }
};

$('add-server').onclick = () => openEditor();
$('editor-close').onclick = () => closeEditor();
authBox.onchange = () => {
  authFields.hidden = !authBox.checked;
  if (authBox.checked) fUser.focus();
};
rememberBox.onchange = () => {
  rememberFields.hidden = !rememberBox.checked;
};
$('save').onclick = save;
// open: a password just typed in is saved first; none at all for a proxy login is asked for
openBtn.onclick = async () => {
  if (!editingId) return;
  const server = servers.find((s) => s.id === editingId);
  if (fPass.value) await save();
  else if (authBox.checked && server?.basicAuth && !server.basicAuth.hasPassword) return void askPassword(editingId, t('needs the proxy password first'));
  if (editingId) window.shell.connect(editingId);
};
for (const input of [fUrl, fName, fUser, fPass]) {
  input.addEventListener('keydown', (e) => e.key === 'Enter' && save());
}

// a plain http server sends the proxy login in clear
const urlNote = $('url-note');
const checkUrl = () => {
  const value = fUrl.value.trim();
  urlNote.textContent = /^http:\/\/(?!(localhost|127\.|10\.|192\.168\.|\[::1\]))/i.test(value)
    ? '! http: the proxy login travels unencrypted'
    : /[?&]invite=[A-Za-z0-9_-]{4,64}(&|$)/.test(value)
      ? t('an invite link | it is kept and used when the server opens')
      : '';
};
fUrl.addEventListener('input', checkUrl);

// remove needs a second click
deleteBtn.onclick = async () => {
  if (!editingId) return;
  if (!confirmingRemove) {
    confirmingRemove = true;
    deleteBtn.textContent = t('sure? remove');
    return;
  }
  await window.shell.removeServer(editingId);
  toast(t('removed'));
  closeEditor();
};

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); save(); }
  if (e.key === 'Escape' && !editorPanel.hidden) closeEditor();
});

// ---- sharing ---------------------------------------------------------------------------------

const withPasswords = () => $<HTMLInputElement>('share-passwords').checked;

$('share-copy').onclick = async () => {
  if (!editingId) return;
  try {
    const invite = $<HTMLInputElement>('share-invite').value.trim();
    const code = await window.shell.shareCode([editingId], withPasswords(), invite);
    await navigator.clipboard.writeText(code);
    fx.burstAt($('share-copy'), 10);
    const behindLogin = !!servers.find((s) => s.id === editingId)?.basicAuth;
    const what = !behindLogin ? t('copied') : withPasswords() ? t('copied with the proxy password') : t('copied without the proxy password | they need it too');
    hint(shareStatus, invite ? `${what} | ${t('with the invite')}` : what, 'good');
  } catch (err) {
    hint(shareStatus, (err as Error).message, 'bad');
  }
};

const afterImport = async (result: TImported | null) => {
  if (!result) return;
  const { names, missing, needsLogin = [], invited } = result;
  toast(names.length === 1 ? t('imported one server') : t('imported {n} servers', { n: names.length }));
  hint(listStatus, `${t('imported')} | ${names.join(' | ')}`, 'good');
  $<HTMLInputElement>('import-code').value = '';
  $('import-row').hidden = true;
  closeEditor(); // an imported server may have replaced the one being edited
  // an invite link behind a proxy login: the link can't carry the login, so straight to its fields
  if (needsLogin[0]) return void (await askLogin(needsLogin[0]));
  // the code came without the proxy password: straight to the field for it
  if (missing[0]) return void (await askPassword(missing[0], t('the code had no proxy password | ask for it and enter it here')));
  if (invited) hint(listStatus, `${t('imported')} | ${names.join(' | ')} | ${t('open it to create your account with the invite')}`, 'good');
};

/** opens a server's editor at its proxy login (user and password), with why */
const askLogin = async (id: string) => {
  servers = await window.shell.listServers();
  const server = servers.find((s) => s.id === id);
  if (!server) return;
  openEditor(server);
  authBox.checked = true;
  authFields.hidden = false;
  fUser.focus();
  hint(testStatus, t('this server has a proxy login | enter the user and password you were given, then open it'), 'bad');
};

/** opens a server's editor at its proxy password, with why */
const askPassword = async (id: string, why: string) => {
  servers = await window.shell.listServers();
  const server = servers.find((s) => s.id === id);
  if (!server) return;
  openEditor(server);
  authBox.checked = true;
  authFields.hidden = false;
  fPass.placeholder = '';
  fPass.focus();
  hint(testStatus, why, 'bad');
};

const importText = async () => {
  const text = $<HTMLInputElement>('import-code').value.trim();
  if (!text) return hint(listStatus, t('no code'), 'bad');
  try {
    afterImport(await window.shell.importText(text));
  } catch (err) {
    hint(listStatus, (err as Error).message.replace(/^.*Error: /, ''), 'bad');
  }
};

$('import-toggle').onclick = () => {
  const row = $('import-row');
  row.hidden = !row.hidden;
  if (!row.hidden) $<HTMLInputElement>('import-code').focus();
};
$('import-go').onclick = importText;
$<HTMLInputElement>('import-code').addEventListener('keydown', (e) => e.key === 'Enter' && importText());

// ---- app panel -------------------------------------------------------------------------------

const renderBridge = async () => {
  const status = await window.shell.bridgeStatus();
  // only what is not as it should be: no push-to-talk here, or another bridge on the port
  const el = $('bridge-text');
  if (status.ownedByUs && !status.keyUp) hint(el, t('hotkeys ready | no push-to-talk on this system'), '');
  else if (!status.ownedByUs) hint(el, t('hotkeys | port {port} taken, using the sharkord bridge', { port: status.port }), '');
  el.hidden = status.ownedByUs && status.keyUp;
};

const renderSettings = async () => {
  const settings = await window.shell.getSettings();
  const platform = window.shell.platform;

  const audio = await window.shell.screenAudioInfo();
  hint($('screen-audio-text'), audio.text, audio.ok ? 'good' : 'bad');
  $('screen-audio-text').hidden = audio.ok;

  const spell = $<HTMLInputElement>('spellcheck');
  spell.checked = settings.spellcheck;
  spell.onchange = () => {
    window.shell.saveSettings({ spellcheck: spell.checked });
    // the dictionary host is only unblocked on the next start
    toast(spell.checked && !settings.spellcheckAtStart ? t('on after restart') : t('saved'));
  };

  $('diagnostics').onclick = async () => {
    await navigator.clipboard.writeText(await window.shell.diagnostics());
    fx.burstAt($('diagnostics'), 10);
    toast(t('copied'));
  };

  const updates = $<HTMLInputElement>('check-updates');
  $('updates-row').hidden = window.shell.storeUpdates || !['win32', 'linux', 'darwin'].includes(platform);
  if (window.shell.storeUpdates) $('privacy-line').textContent = t('talks to your servers only | updates come from flathub');
  updates.checked = settings.checkUpdates;
  updates.onchange = () => { window.shell.saveSettings({ checkUpdates: updates.checked }); toast('saved'); };

  segment($('on-close'), [{ value: 'minimize', label: t('minimizes') }, { value: 'tray', label: t('hides to tray') }, { value: 'quit', label: t('quits') }], settings.onClose, (v) => {
    window.shell.saveSettings({ onClose: v });
    toast(t('saved'));
  });

  // light or dark for every window: the server page, its bar, the overlay and this one
  segment(
    $('color-mode'),
    [{ value: 'auto' as const, label: t('auto') }, { value: 'dark' as const, label: t('dark') }, { value: 'light' as const, label: t('light') }],
    settings.colorMode,
    (v) => {
      window.shell.saveSettings({ colorMode: v });
      toast(t('saved'));
    }
  );

  // the server page's theme: Sharkord's own, the app's lcd look, the water look, or custom.css next
  // to the settings. the water theme also takes the app's own windows under water
  $('css-row').hidden = settings.theme !== 'custom';
  // a menu: the list grew past what a row of segments holds
  const themeSelect = $<HTMLSelectElement>('theme-kind');
  const themes: { value: TSettings['theme']; label: string }[] = [
    { value: 'none', label: 'Sharkord' },
    { value: 'jollyboat', label: 'Jollyboat' },
    { value: 'water', label: t('Water') },
    { value: 'retro', label: t('Retro') },
    { value: 'pixelsky', label: 'Pixel Sky' },
    { value: 'christmas', label: t('Christmas') },
    { value: 'wanted', label: 'Wanted' },
    { value: 'custom', label: t('Custom') }
  ];
  themeSelect.replaceChildren(...themes.map((o) => new Option(o.label, o.value, false, o.value === settings.theme)));
  // theme tints: a theme with palettes shows them beside the menu, each a 16 px square of four
  // of its colours (retro: title bar, its second colour, the desktop, the night window; water:
  // the water's two colours, the pool by day and by night; christmas: two baubles, the glow by day
  // and by night; wanted: the can's paint from top to bottom, on ink); a click picks it
  const tints = $('theme-tints');
  let palettes = settings.palettes;
  type TTint = { value: TPalette; label: string; colours: [string, string, string, string] };
  const TINTS: { [K in TTintedTheme]: TTint[] } = {
    retro: [
      { value: 'pink', label: t('Pink'), colours: ['#e0358b', '#8a55f0', '#f9c9e4', '#2d1b3d'] },
      { value: 'green', label: t('Green'), colours: ['#12885c', '#3b78e7', '#9fe0c8', '#133130'] },
      { value: 'grey', label: t('Grey'), colours: ['#000080', '#1084d0', '#c0c0c0', '#3a3a3e'] }
    ],
    water: [
      { value: 'blue', label: t('Blue'), colours: ['#5cc0f7', '#0757c2', '#9fd8f6', '#06203c'] },
      { value: 'pink', label: t('Pink'), colours: ['#ff8cc8', '#c2187a', '#f7b6d8', '#2a0820'] },
      { value: 'mono', label: t('Black and white'), colours: ['#ffffff', '#a0a0a0', '#3a3a3a', '#000000'] }
    ],
    christmas: [
      { value: 'classic', label: t('Red and green'), colours: ['#d8231a', '#e2a82c', '#3f9a36', '#05280e'] },
      { value: 'gold', label: t('Gold'), colours: ['#ffe39a', '#e2a82c', '#2f9e3a', '#160d03'] },
      { value: 'snow', label: t('Snow'), colours: ['#ffffff', '#ff8a24', '#7ab8ea', '#0a2266'] }
    ],
    pixelsky: [
      { value: 'blue', label: t('Blue'), colours: ['#fff6d8', '#3e8ee4', '#2a2c73', '#070920'] },
      { value: 'sunset', label: t('Sunset'), colours: ['#ffe6a6', '#f48f84', '#9c336a', '#100a2c'] }
    ],
    wanted: [
      { value: 'rust', label: t('Rust'), colours: ['#f7efd8', '#efdcae', '#c9761f', '#14110a'] },
      { value: 'blood', label: t('Red'), colours: ['#ff9440', '#ff3d0c', '#a81400', '#14110a'] },
      { value: 'toxic', label: t('Green'), colours: ['#f4ffb0', '#b8ff26', '#58c40c', '#14110a'] },
      { value: 'chrome', label: t('Chrome'), colours: ['#ffffff', '#c9ced0', '#6d777b', '#14110a'] }
    ]
  };
  const showTints = (theme: TSettings['theme']) => {
    if (!isTinted(theme)) {
      tints.hidden = true;
      return tints.replaceChildren();
    }
    const list = TINTS[theme];
    tints.hidden = false;
    tints.replaceChildren(
      ...list.map((p) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tint';
        b.title = p.label;
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-label', p.label);
        const on = palettes[theme] === p.value;
        b.setAttribute('aria-checked', String(on));
        b.classList.toggle('on', on);
        b.innerHTML = '<span class="sw"><i></i><i></i><i></i><i></i></span>';
        b.querySelectorAll('i').forEach((i, n) => (i.style.background = p.colours[n]));
        b.onclick = async () => {
          if (palettes[theme] === p.value) return;
          palettes = { ...palettes, [theme]: p.value };
          showTints(theme);
          await window.shell.saveSettings({ palettes });
          toast(t('saved'));
        };
        return b;
      })
    );
  };
  showTints(settings.theme);
  themeSelect.onchange = () => {
    const v = themeSelect.value as TSettings['theme'];
    $('css-row').hidden = v !== 'custom';
    showTints(v);
    window.shell.saveSettings({ theme: v });
    toast(t('saved'));
  };
  $('css-edit').onclick = async () => { await window.shell.editCustomCss(); toast(t('opened in your editor')); };

  // voice overlay: on/off and its transparency; the slider saves as it moves (a little later)
  const overlay = $<HTMLInputElement>('overlay');
  const opacity = $<HTMLInputElement>('overlay-opacity');
  // the slider is the transparency (0 = solid); stored as the background's opacity
  const showOpacity = () => {
    $('overlay-opacity-value').textContent = `${opacity.value}%`;
    opacity.style.setProperty('--fill', `${opacity.value}%`);
  };
  overlay.checked = settings.overlay;
  opacity.value = String(100 - settings.overlayOpacity);
  $('overlay-options').hidden = !overlay.checked;
  if (window.shell.wayland) $('overlay-hint').textContent = t('on top of other windows while you are in a call and Jollyboat is in the background | clicks go through it | on wayland the desktop places it (kde: a window rule keeps it in place and on top)');
  showOpacity();
  overlay.onchange = () => {
    $('overlay-options').hidden = !overlay.checked;
    window.shell.saveSettings({ overlay: overlay.checked });
    toast(t('saved'));
  };
  // placing it: shown and draggable until its done button. wayland lets the desktop place it
  $('overlay-position-row').hidden = window.shell.wayland;
  $('overlay-position').onclick = () => window.shell.positionOverlay();
  let opacityTimer = 0;
  opacity.oninput = () => {
    showOpacity();
    clearTimeout(opacityTimer);
    opacityTimer = window.setTimeout(() => window.shell.saveSettings({ overlayOpacity: 100 - Number(opacity.value) }), 120);
  };

  $('intro-add').onclick = () => $('add-server').click();

  // the app's own language; the sharkord page keeps its own setting. a change reloads this page
  segment(
    $('language'),
    [{ value: 'system' as const, label: t('system') }, { value: 'en' as const, label: 'English' }, { value: 'de' as const, label: 'Deutsch' }, { value: 'pl' as const, label: 'Polski' }],
    settings.language,
    async (v) => {
      await window.shell.saveSettings({ language: v });
      location.reload();
    }
  );

  const notify = $<HTMLInputElement>('notify-tray');
  notify.checked = settings.notifyTray;
  notify.onchange = () => { window.shell.saveSettings({ notifyTray: notify.checked }); toast('saved'); };
  const reopen = $<HTMLInputElement>('reopen-tabs');
  reopen.checked = settings.reopenTabs;
  reopen.onchange = () => { window.shell.saveSettings({ reopenTabs: reopen.checked }); toast(t('saved')); };

  // sharkord:// links (windows, mac): opening here, or in another app (the official one, say)
  const links = $<HTMLInputElement>('links');
  const owned = await window.shell.linksOwned();
  $('links-row').hidden = owned === null;
  links.checked = owned === true;
  links.onchange = async () => {
    links.checked = (await window.shell.setLinksOwned(links.checked)) === true;
    toast(t('saved'));
  };

  const autostart = $<HTMLInputElement>('autostart');
  const auto = await window.shell.getAutoStart();
  $('autostart-row').hidden = !auto.supported;
  autostart.checked = auto.enabled;
  autostart.onchange = async () => {
    autostart.checked = await window.shell.setAutoStart(autostart.checked);
    toast(t('saved'));
  };

  const updateLine = $('update-line');
  const showUpdate = (s: TUpdateStatus) => {
    const text = {
      idle: '',
      checking: t('checking for updates'),
      available: platform === 'win32' ? t('downloading {v}', { v: s.version ?? t('update') }) : t('{v} available | click to open', { v: s.version ?? t('a newer version') }),
      downloaded: t('{v} ready | click to install', { v: s.version ?? t('update') }),
      none: t('up to date'),
      error: `${t('update check failed')} | ${s.message ?? ''}`
    }[s.state];
    const clickable = s.state === 'downloaded' || (platform !== 'win32' && s.state === 'available');
    hint(updateLine, text, clickable ? 'good' : s.state === 'error' ? 'bad' : '');
    updateLine.onclick = !clickable ? null : s.state === 'downloaded' ? () => window.shell.installUpdate() : () => window.shell.openReleasePage();
    updateLine.style.cursor = clickable ? 'pointer' : '';
  };
  if (['win32', 'linux', 'darwin'].includes(platform)) {
    if (!settings.checkUpdates) hint(updateLine, t('update checks off'));
    else showUpdate(await window.shell.updateStatus());
    window.shell.onUpdateStatus(showUpdate);
  }

  $('version').textContent = `Jollyboat ${window.shell.version}`;
  hint($('keyring'), settings.secureStorage ? '' : t('no keyring | passwords stored unencrypted'), 'bad');
};

$('website').onclick = () => window.shell.openWebsite();

// a failure without a known server (a crash, say) has no row to sit on
const failed = query.get('error');
if (failed) {
  toast(t('could not open the server'));
  if (!query.get('server')) hint(listStatus, `${t('could not open the server')} | ${failed}`, 'bad');
}

renderServers().then(() => {
  // opened by a sharkord:// link: the editor with its address (the saved server if there is one;
  // saving then updates it, an invite in the address included)
  const add = query.get('add');
  if (add) {
    let origin = '';
    try {
      origin = new URL(add).origin;
    } catch {
      /* not a url: the field shows what came */
    }
    const saved = servers.find((s) => s.url === origin);
    openEditor(saved);
    if (!saved || /[?&]invite=/.test(add)) fUrl.value = add;
    checkUrl();
    hint(testStatus, saved ? t('already saved | open it, or save to update it') : t('from a sharkord:// link | check it, then save'), 'good');
    if (!saved) fName.focus();
  }

  // back from a server whose proxy refused the stored login: to its password
  const id = query.get('server');
  if (id && failed === t('proxy login refused | check the proxy login')) void askPassword(id, t('the proxy refused this login | check the user and enter the password again'));
});
renderBridge();
renderSettings();
