// The changes a saved server's page gets in its own world: getDisplayMedia (the sound of a screen
// share) and Notification. `patchPage` is handed over as a function (contextBridge
// .executeInMainWorld) and runs before any of the page's scripts. It has to stand on its own:
// nothing outside it exists over there. What it needs from the app comes in as `app`, which stays
// in its closure: page scripts have no way to these calls (they used to go through
// window.postMessage, where every listener on the page could read along).

export type TPageApp = {
  audio: { pipewire: boolean; virtualMic: string; dropRestrict: boolean } | null;
  /** the steps of a share's sound, see server:screen-audio */
  screenAudio: (step: 'start' | 'unmute' | 'stop') => Promise<unknown>;
  /** one app's sound (windows): 48 khz stereo s16 chunks, until the returned function is called */
  onPcm: (cb: (chunk: Uint8Array) => void) => () => void;
  notified: () => void;
  clicked: () => void;
  log: (text: string) => void;
};

export const patchPage = (app: TPageApp) => {
  // (chromium's track generator and the newer capture constraints are not in the dom's types)
  type TAny = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const w = window as TAny;
  const md = navigator.mediaDevices as TAny;
  const cfg = app.audio;
  const warn = (text: string, err?: TAny) => {
    console.warn(`[jollyboat] ${text}`, err || '');
    app.log(text + (err ? ` | ${err.name || ''} ${err.message || ''}` : ''));
  };
  const stopSound = () => void app.screenAudio('stop');

  // sharkord stops shares with track.stop(), which fires no 'ended'; catch both ways
  const onStop = (stream: MediaStream, end: () => void) => {
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      end();
    };
    for (const t of stream.getTracks()) {
      const stop = t.stop.bind(t);
      t.stop = () => {
        stop();
        once();
      };
      t.addEventListener('ended', once, { once: true });
    }
  };

  // one app's sound (windows): main sends its pcm and a track is made of it
  const attachPcm = (stream: MediaStream) => {
    if (typeof w.MediaStreamTrackGenerator !== 'function' || typeof w.AudioData !== 'function') {
      stopSound();
      warn('no MediaStreamTrackGenerator: the app sound cannot be shared');
      return;
    }
    const track = new w.MediaStreamTrackGenerator({ kind: 'audio' });
    const writer = track.writable.getWriter();
    let at = 0;
    const off = app.onPcm((chunk) => {
      const frames = (chunk.byteLength / 4) | 0;
      if (!frames) return;
      const timestamp = at;
      at += Math.round((frames * 1e6) / 48000);
      // nothing reads the track yet (or it lags): dropped, not piled up
      if (writer.desiredSize !== null && writer.desiredSize <= 0) return;
      try {
        writer.write(new w.AudioData({ format: 's16', sampleRate: 48000, numberOfFrames: frames, numberOfChannels: 2, timestamp, data: chunk })).catch(() => undefined);
      } catch (err) {
        warn('app sound frame', err);
      }
    });
    stream.addTrack(track);
    onStop(stream, () => {
      off();
      writer.close().catch(() => undefined);
      track.stop();
      stopSound();
    });
  };

  // pipewire: the page gets a video-only capture plus the virtual mic that carries every app's
  // sound except ours; the link is undone when the share stops
  const attachPipeWire = async (stream: MediaStream) => {
    let device: MediaDeviceInfo | undefined;
    for (let i = 0; i < 25 && !device; i++) {
      device = (await md.enumerateDevices()).find((d: MediaDeviceInfo) => d.kind === 'audioinput' && d.label.toLowerCase().includes(cfg!.virtualMic));
      if (!device) await new Promise((r) => setTimeout(r, 100));
    }
    if (!device) {
      stopSound();
      warn('the pipewire share source did not appear');
      return;
    }
    const audio: MediaStream = await md.getUserMedia({
      audio: { deviceId: { exact: device.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2, sampleRate: 48000 }
    });
    const track = audio.getAudioTracks()[0];
    if (!track) return stopSound();
    stream.addTrack(track);
    void app.screenAudio('unmute');
    onStop(stream, () => {
      track.stop();
      stopSound();
    });
  };

  // a capture that came back without the sound that was asked for: main says where it comes from
  const attachSound = async (stream: MediaStream) => {
    if (stream.getAudioTracks().length) return stream;
    try {
      const how = await app.screenAudio('start');
      if (how === 'pcm') attachPcm(stream);
      else if (how) await attachPipeWire(stream);
    } catch (err) {
      stopSound();
      warn('share sound failed', err);
    }
    return stream;
  };

  if (md && !md.__jollyboatPatched) {
    md.__jollyboatPatched = true;
    const original = md.getDisplayMedia.bind(md) as (c: TAny) => Promise<MediaStream>;
    const withoutExclusion = (audio: TAny) => {
      const { restrictOwnAudio: _r, suppressLocalAudioPlayback: _s, ...rest } = audio;
      return rest;
    };

    md.getDisplayMedia = async (constraints: TAny) => {
      const c = { ...(constraints || {}) };
      const wantsAudio = !!c.audio;

      // windows before 22H2 cannot open the own-audio-excluding loopback
      if (cfg?.dropRestrict && c.audio && typeof c.audio === 'object') c.audio = withoutExclusion(c.audio);

      // pipewire: the request still says it wants sound (the picker then offers its sound menu);
      // the capture comes back video-only and the sound is attached from the virtual mic
      if (cfg?.pipewire && wantsAudio) return attachSound(await original(c));

      try {
        const stream = await original(c);
        // (a sound picked in the picker that chromium does not capture itself: one app's)
        return wantsAudio ? await attachSound(stream) : stream;
      } catch (first) {
        let err = first as TAny;
        // a loopback device that cannot open must not cost the whole share: first without the
        // own-audio exclusion (some systems cannot do it), then without audio at all
        if (!wantsAudio || !err || err.name === 'NotAllowedError' || err.name === 'AbortError') throw err;
        if (c.audio && typeof c.audio === 'object' && 'restrictOwnAudio' in c.audio) {
          const rest = withoutExclusion(c.audio);
          try {
            warn('share audio without own-audio exclusion', err);
            return await original({ ...c, audio: Object.keys(rest).length ? rest : true });
          } catch (again) {
            err = again;
          }
        }
        warn('share with audio failed, sharing without audio', err);
        return original({ ...c, audio: false });
      }
    };
  }

  // notifications: tell the app about each one (tray marker) and bring the window up on a click
  // (a real one: a page can make up events on its own notifications)
  const Orig = w.Notification;
  if (Orig && !Orig.__jollyboatPatched) {
    const Wrapped: TAny = function (title: string, options?: NotificationOptions) {
      const n = new Orig(title, options);
      app.notified();
      n.addEventListener('click', (e: Event) => e.isTrusted && app.clicked());
      return n;
    };
    Wrapped.prototype = Orig.prototype;
    Wrapped.__jollyboatPatched = true;
    Object.defineProperty(Wrapped, 'permission', { get: () => Orig.permission });
    Object.defineProperty(Wrapped, 'maxActions', { get: () => Orig.maxActions });
    Wrapped.requestPermission = (...args: unknown[]) => Orig.requestPermission(...args);
    w.Notification = Wrapped;
  }
};
