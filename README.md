<p align="center"><img src="build/icons/128x128.png" width="96" alt=""></p>

# Jollyboat

A desktop app for [Sharkord](https://sharkord.com) servers, for Windows, Linux and macOS. It loads your servers' own web app and adds what a browser tab can't: screen sharing with sound, global hotkeys and push-to-talk, servers in tabs, a tray, a voice overlay and themes. Not affiliated with Sharkord.

![Jollyboat with three servers in tabs, in a call on one of them: the Jollyboat theme on the left, Sharkord's own look on the right, both dark](docs/jollyboat-theme.png)

<sub>Three servers in tabs: in a call on Harbor, a mention waiting on Workshop, unread messages on Friends. The Jollyboat theme (left) and Sharkord's own look (right).</sub>

## What it adds

**In a call**
- **Screen sharing with sound** — everything you hear except your own call, just one app's sound (Windows 10 2004 and newer, Linux with PipeWire), or none: the share picker asks. On Linux the share is encoded on the GPU when it can be.
- **Global hotkeys and push-to-talk** — mute, deafen and push-to-talk from any window, set in Sharkord's user settings. Push-to-talk works on Windows and on Linux desktops with the shortcuts portal (KDE, GNOME 48+), where the desktop asks once.
- **Voice overlay** (optional) — who is in the call and who is talking, on top of your game or other apps, as see-through as you like. Clicks go through it.
- **Pop-out stream** — a screen share or camera someone sends, in its own small always-on-top window (ctrl+shift+p, or the button in the bar).
- **Careful in calls** — asks before a reload, a closed tab or quitting would drop you out of a call.

**Servers**
- **Tabs** — every server you open stays open in a tab, with its logo, a dot for unread messages (a count when you are mentioned) and a speaker while you are in a call there. Stay in a call on one server while you read another; the tray, the overlay and your hotkeys follow the call. ctrl+1–9 or ctrl+tab to switch, drag to reorder, **+** to open another, × to close. The tabs come back at the next start.
- **Sharkord's desktop mode** — servers on Sharkord 0.0.29 and newer run as in Sharkord's own desktop app: native notifications that open the right server and message, unread and mention counts, hotkeys without pairing. Older servers work as before.
- **Proxy logins** — servers behind a login page of their proxy (basic auth), staying logged in, invite links, and share codes that pass a server on to a friend with its proxy login and an invite.
- **Saving pictures and files** — a save button and a right-click menu; the app saves them itself, so it works behind a proxy login, where another browser couldn't open them.
- **sharkord:// links** — the "Add to desktop app" links under a server's login open Jollyboat's setup window with the server filled in.
- **Links to other apps** — a steam://, spotify: or other app link on a server opens after you say yes; "always" for a server skips the question next time (the server's settings list them to take back).

**Around it**
- **Tray** — in voice, talking, muted, deafened, new messages; its icon matches your theme.
- **Controllers for plugins** — game controllers reach the page (Flatpak too), and plugins like Jollyplay may light up a DualShock 4 or DualSense.
- **Light, dark or auto**, **English, German and Polish**, zoom per server.
- **Private** — talks to your servers, plus GitHub for update checks (one switch to turn off). No telemetry. On Windows, push-to-talk uses a keyboard hook while a hotkey is set: keys are compared with your hotkeys and never stored or sent. See the [privacy policy](PRIVACY.md).

## Jollyboat and Sharkord Desktop

Sharkord has its own desktop app now. Both load your servers' own web app; they differ around it:

| | Sharkord Desktop | Jollyboat |
|---|---|---|
| Made by | the Sharkord developers, in step with Sharkord | an independent project |
| Several servers | a server rail on the side | tabs in the title bar |
| Servers behind a proxy login (basic auth) | — | ✓ |
| Invite links, share codes | — | ✓ |
| Screen sharing with sound | ✓ | ✓, also one app's sound |
| Push-to-talk | Linux on Wayland | Windows, Linux with the shortcuts portal |
| Tray | unread marker | voice state, unread, mute and deafen from the menu |
| Voice overlay, pop-out stream | — | ✓ |
| Themes | — | Jollyboat, Water, Retro, Pixel Sky, Christmas, Wanted, your own CSS |
| Saving files behind a proxy login | — | ✓ |
| Installs | Windows, macOS, Linux AppImage | Windows (also portable, ARM), Linux Flatpak and AppImage (x64, ARM), macOS |
| Languages of the app itself | 8 | 3 |

A new Sharkord release can need a Jollyboat release before its desktop mode works there; until then such a server runs as in a browser, with everything above but the native notifications and counts.

## Themes

Pick one under **servers and settings**; Water, Retro, Pixel Sky, Christmas and Wanted come in a few colours, picked with the little squares beside the theme menu. The app's own windows (the bar, the setup window, the overlay) follow along, and each theme has its own icon for the tray and the taskbar.

- **Sharkord** — Sharkord as it is.
- **Jollyboat** — an lcd look: pixel type for headings, pill buttons, presence you can tell apart at a glance, a few stepped animations.
- **Water** — white and blue water under glass; or pink, or black and white. Live water with caustics, ripples and air bubbles runs behind everything; the sidebars, the chat and the bar are frosted glass floating on it, the buttons glass bubbles whose water leans toward the pointer, the channel you are on a pill of water. Sent messages drop into the water, and whoever talks sends rings across it. 60 frames a second in front, 30 behind, and it rests while a Jollyplay game is open; without hardware graphics a lighter version drawn in CSS.
- **Retro** — a nineties desktop, in pink, in mint and sky blue, or in the classic grey. The sidebars, the chat and the member list are windows with gradient title bars on a pastel desktop; bevelled buttons, sunken fields, old scrollbars, pixel type. Gradients are dithered bands, as a sixteen-colour screen drew them, and everything moves in whole steps: dialogs zoom open through dotted frames over a dithered dark, tooltips and toasts dissolve in, side panels slide in, menus unroll, a title bar glints when the pointer comes into its window, marching ants go round what is under the pointer, new messages print themselves in, and whoever talks gets a blinking frame.
- **Pixel Sky** — a calm sky over rolling hills, drawn on a real pixel grid: stars drift and twinkle, a shooting star crosses now and then, the moon shows tonight's real phase, and by day the sun is out with clouds. In the sunset colours the sun goes down behind the hills under a rose and gold sky, and at dusk the sky runs from indigo to a coral glow, with plum panels. The chat is open sky with every group of messages on its own little panel; the sidebars and fields are pixel panels with stepped corners and dithered shadows, in one ink and the study's own 5 × 7 pixel type. Everything fades by dithering, never by blending. Night with dark mode, day with light. In the setup window Pebble the frog hangs out on the hill; click it.
- **Christmas** — the glossy, glowing Christmas of mid-2000s desktops ("Frutiger Jolly"), in red and green, in black and gold, or in snow. A scene runs behind everything: a deep glow, soft beams, bokeh drifting up, sparkles twinkling, and glass baubles on gold strings that sway and swing when the pointer brushes past them; pine branches with running lights, ribbons of light and spiral trees of sparkles in gold, two snowmen on a snowy hill in snow (by day the sun's rays, at night falling snow and a spiral tree of light). The sidebars, the chat's messages and the fields are tinted glass, the buttons glossy gel, the titles in Mountains of Christmas; in snow the panels wear snow on top.
- **Wanted** — graffiti and street racing. Behind the chat is a concrete wall under an elevated road in low yellow sun, with wet asphalt, a burning drum, leaves drifting past and a small jolly boat in a puddle, and the name of the channel you are in is sprayed on it in brush letters: go to another channel and the view whips along the wall while a can sprays the next name. In front of it everything is black ink with torn, splattered edges, titles in blackletter, buttons as blocks of yellow paint, brackets that snap onto what is chosen; whoever talks gets green ones. Four cans: rust, red, green and chrome. The wall is made of pictures instead of a live 3d scene, so it stays light next to a game; what flies in front of it runs at 60 frames a second (30 while another window has focus), and it all stands still without hardware graphics or with reduced motion.
- **Custom** — your own CSS for the Sharkord page, read again whenever the file changes.

![The Water theme: light on the left, dark on the right](docs/water-theme.png)

<sub>Water, light (left) and dark (right).</sub>

![The Retro theme: pink in light mode on the left, green in dark mode on the right](docs/retro-theme.png)

<sub>Retro in pink, light (left), and in green, dark (right).</sub>

![The Pixel Sky theme: night on the left, day on the right](docs/pixelsky-theme.png)

<sub>Pixel Sky, night (left) and day (right).</sub>

![The Christmas theme: red and green, gold and snow](docs/christmas-theme.png)

<sub>Christmas in red and green (left), gold (middle) and snow (right).</sub>

![The Wanted theme: dark with the rust can on the left, light with the red one on the right](docs/wanted-theme.png)

<sub>Wanted, dark with the rust can (left) and light with the red one (right).</sub>

## Install

From [releases](../../releases):

| | |
|---|---|
| Windows (x64 or ARM) | `Jollyboat-x.y.z-windows-universal-setup.exe`, updates itself; or portable: `Jollyboat-x.y.z-windows-x64-portable.exe` (`arm64`), settings in a `Jollyboat-data` folder next to it, updates itself too |
| Linux (x64 or ARM) | the AppImage, which updates itself: `Jollyboat-x.y.z-linux-x86_64.AppImage` (`arm64`), make it executable and run it once, it adds itself to the app menu; or `flatpak install ./Jollyboat-x.y.z-linux-x64.flatpak` (`arm64`) |
| macOS 13+ (Intel or Apple silicon) | `Jollyboat-x.y.z-mac-universal.dmg`. It is not signed by Apple: open it the first time with **System Settings → Privacy & Security → Open Anyway**. It tells you about new releases instead of updating itself |

Add your server's address; if a proxy asks for a login first, tick **proxy login / basic auth**. Sharkord's own login runs out seven days after you typed your password; tick **remember my sharkord login** for a server and Jollyboat keeps your name and password from your next login there and logs in again by itself. **servers and settings** in the bar (or ctrl+shift+s) opens the settings again, and **+** opens another server in a tab.

![The setup window: servers, app settings and privacy](docs/launcher.png)

**If Jollyboat does not open.** On Windows, look in Task Manager for a `Jollyboat` that is already running (end it and start again). If `%LOCALAPPDATA%\Programs\Jollyboat\Jollyboat.exe` is gone, an update was cut off (up to 0.4.16 updates were installed when the app quit, and Windows shutting down at that moment could interrupt them): run the setup from the latest release again, your servers and settings stay. Anything else: `jollyboat.log` in `%APPDATA%\Jollyboat` (Linux: `~/.config/Jollyboat`) says how far the last start got. Since 0.4.17 an update is installed at the next start instead, before the window opens.

Tip: for GPU-encoded screen shares, pick H264 (or AV1 on newer GPUs) as the screen codec in Sharkord's settings, with simulcast off.

## Build

```bash
npm install
npm run dev
npm run dist:win       # on Windows: the installer and both portable exes
npm run dist:appimage  # the AppImage; the flatpak is built from source:
                       # flatpak-builder --user --install build-dir flatpak/net.innovativefluid.Jollyboat.yml
npm run dist:mac       # on a mac
python3 tools/make-icons.py   # the app and tray icons, from build/pixel/ (needs Pillow)
```

## License

MIT — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
