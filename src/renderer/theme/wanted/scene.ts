// The Wanted theme's backdrop: a concrete wall under an elevated road in low, yellow sun, with wet
// asphalt, a burning drum, leaves and dust, a jolly boat in a puddle, and a word sprayed on it in brush letters. Another
// word whips the view along the wall to the next free spot and sprays it there: on a server page
// the word is the channel's name.
//
// A live 3d scene of all this would be far too much next to a game, so the walls are pictures of
// one (resources/wanted, made once) with what is needed to keep them alive: how paint on them is
// lit, how deep they are, where the fire shines (see shaders.ts). 60 frames a second in front, 30
// behind. A frame is a few hundred small sprites (flames, embers, dust, leaves) in a layer of
// their own and one pass that puts them over the wall and grades both. The wall, the dear part, is
// kept: it is drawn anew for every second frame, which is plenty for the fire's flicker on it, and
// for every one only while the view moves or a word is sprayed. On a gpu that can't keep up: fewer
// pixels. One still picture with reduced motion and without a gpu; nothing at all while it rests
// or nobody sees it.

import { softwareRendering } from '../gpu';
import { createBoat, type TProgram } from './boat';
import { clamp, hash, lerp, paintWord, random, sprayable, type TPaint } from './letters';
import { CAN_FS, CAN_VS, FLAME_FS, FLAME_VS, LEAF_FS, LEAF_VS, MIST_FS, MIST_VS, POINTS_FS, POINTS_VS, POST_FS, SCREEN_VS, WALL_FS } from './shaders';
import { SPOTS, type TSpot, type TSpotName } from './spots';

export type TWantedPicture = TSpotName | `${TSpotName}-light` | `${TSpotName}-paint` | 'cans';
export type TWantedScene = {
  stop: () => void;
  rest: (on: boolean) => void;
  /** the pointer moved (css px): the view leans a little */
  pointer: (x: number, y: number) => void;
  /** goes on to the next spot and sprays this name there; null: down the road, no word */
  go: (name: string | null) => void;
  /** the same word again, somewhere else */
  again: () => void;
  /** the settings changed (another can, light or dark) */
  refresh: () => void;
  /** where the wall is open to the eye (css px): the word stands in the middle of it and is no
   *  wider; null: the whole window */
  open: (x: number, width: number) => void;
  /** for tuning: the script's time per drawn frame (ms), the frames of the last second and how
   *  many of them drew the wall, the share of the pixels */
  cost: () => { ms: number; fps: number; walls: number; quality: number };
};
type TWantedOptions = {
  /** one of the pictures in resources/wanted */
  load: (name: TWantedPicture) => Promise<Blob>;
  paint: () => TPaint;
  dark: () => boolean;
  focused?: () => boolean;
  /** what is sprayed when nothing of a name can be (another script) */
  fallback?: string;
};

const PICTURE = { w: 2688, h: 1280 };
const ART = { w: 1536, h: 640 };
const WALLS: TSpotName[] = ['wall', 'yard', 'pit'];
const CELLS: Record<TPaint, number> = { rust: 0, blood: 1, toxic: 2, chrome: 3 };
const MIST: Record<TPaint, [number, number, number]> = { rust: [0.58, 0.18, 0.014], blood: [0.8, 0.04, 0.004], toxic: [0.27, 0.72, 0.009], chrome: [0.58, 0.62, 0.64] };
const WHIP = 0.62;
const SPRAY = 1.05;
const POINTER = 0.16; // how far the view leans, metres

type TLoaded = { name: TSpotName; spot: TSpot; plate: WebGLTexture; light: WebGLTexture; paint: WebGLTexture | null };
type TPath = { points: [number, number][]; at: number[]; length: number };

export const createWantedScene = (canvas: HTMLCanvasElement, options: TWantedOptions): TWantedScene | null => {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const slow = softwareRendering();
  const still = () => slow || calm.matches;

  // ---- gl ----------------------------------------------------------------------------------

  const program = (vs: string, fs: string): TProgram => {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    const places = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(p),
      at: (name) => {
        let l = places.get(name);
        if (l === undefined) places.set(name, (l = gl.getUniformLocation(p, name)));
        return l;
      }
    };
  };
  let wall: TProgram, post: TProgram, flame: TProgram, points: TProgram, leaf: TProgram, can: TProgram, mist: TProgram;
  let noise: WebGLTexture, artA: WebGLTexture, artB: WebGLTexture, rev: WebGLTexture, cans: WebGLTexture | null;
  // the wall as last drawn, and what flies in front of it
  let frame: WebGLTexture, frameBuffer: WebGLFramebuffer, parts: WebGLTexture, partsBuffer: WebGLFramebuffer;
  let boat: ReturnType<typeof createBoat>;
  let hdr = false;

  const texture = (linear = true, wrap: number = gl.CLAMP_TO_EDGE) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };
  const pictureTexture = async (name: TWantedPicture) => {
    const bitmap = await createImageBitmap(await options.load(name), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (dead || gl.isContextLost()) {
      bitmap.close();
      throw new Error('stopped');
    }
    const t = texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    // a wall is mostly shown a bit smaller than it is, its light and paint (half as large) are not
    if (!/-/.test(name)) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    bitmap.close();
    return t;
  };
  const clearArt = (t: WebGLTexture) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  };

  /** two channels of soft noise that repeats: flames, rough edges of the paint, ripples */
  const makeNoise = () => {
    const n = 128;
    const data = new Uint8Array(n * n * 4);
    const R = random(77);
    for (let ch = 0; ch < 2; ch++) {
      const sum = new Float32Array(n * n);
      for (const [c, a] of [[4, 0.5], [8, 0.27], [16, 0.15], [32, 0.08]]) {
        const g = Float32Array.from({ length: c * c }, R);
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++) {
            const [u, v] = [(x * c) / n, (y * c) / n];
            const [i, j] = [u | 0, v | 0];
            const [fx, fy] = [(u - i) * (u - i) * (3 - 2 * (u - i)), (v - j) * (v - j) * (3 - 2 * (v - j))];
            const [i1, j1] = [(i + 1) % c, (j + 1) % c];
            sum[y * n + x] += a * lerp(lerp(g[j * c + i], g[j * c + i1], fx), lerp(g[j1 * c + i], g[j1 * c + i1], fx), fy);
          }
      }
      // spread over the whole range
      for (let q = 0; q < n * n; q++) data[q * 4 + ch] = clamp((sum[q] - 0.5) * 1.5 + 0.5, 0, 1) * 255;
    }
    const t = texture(true, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return t;
  };

  const setUp = () => {
    wall = program(SCREEN_VS, WALL_FS);
    post = program(SCREEN_VS, POST_FS);
    flame = program(FLAME_VS, FLAME_FS);
    points = program(POINTS_VS, POINTS_FS);
    leaf = program(LEAF_VS, LEAF_FS);
    can = program(CAN_VS, CAN_FS);
    mist = program(MIST_VS, MIST_FS);
    hdr = !!gl.getExtension('EXT_color_buffer_float');
    noise = makeNoise();
    artA = texture();
    artB = texture();
    rev = texture();
    clearArt(artA);
    clearArt(artB);
    clearArt(rev);
    cans = null;
    frame = texture();
    frameBuffer = gl.createFramebuffer();
    parts = texture(false);
    partsBuffer = gl.createFramebuffer();
    const plain = gl.createVertexArray();
    gl.bindVertexArray(plain);
    boat = createBoat(gl, program, plain);
  };

  // ---- size --------------------------------------------------------------------------------

  let [cssW, cssH, w, h] = [0, 0, 0, 0];
  let quality = 1; // the share of the pixels a slow gpu is asked for (see pace)
  let gap: { x: number; width: number } | null = null;
  // the part of the picture that is seen: covers the window, the wall's middle in the open part
  const view = { x: 0, y: 0, w: 1, h: 1 };
  const frameView = () => {
    const aspect = cssW / Math.max(1, cssH);
    const picture = PICTURE.w / PICTURE.h;
    const zoom = 1.045; // room for leaning
    view.h = Math.min(1, picture / aspect) / zoom;
    view.w = Math.min(1, aspect / picture) / zoom;
    view.y = (1 - view.h) / 2;
    view.x = clamp(0.5 - (gap ? clamp((gap.x + gap.width / 2) / Math.max(1, cssW), 0, 1) : 0.5) * view.w, 0.012, Math.max(0.012, 0.988 - view.w));
  };
  const resize = () => {
    [cssW, cssH] = [window.innerWidth, window.innerHeight];
    // soft light and rough concrete: more than 1.25 pixels per css pixel shows no more, and more
    // than the picture has makes no sense either
    const k = slow ? 0.6 : Math.min(window.devicePixelRatio || 1, 1.25, (PICTURE.h * 1.1) / Math.max(1, cssH)) * quality;
    w = Math.max(2, Math.round(cssW * k));
    h = Math.max(2, Math.round(cssH * k));
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    for (const [t, buffer, alpha] of [[frame, frameBuffer, false], [parts, partsBuffer, true]] as const) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (!hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      else if (alpha) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R11F_G11F_B10F, w, h, 0, gl.RGB, gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    }
    frameView();
    refit();
    kick();
  };

  // ---- the word ----------------------------------------------------------------------------

  let artCanvas: CanvasRenderingContext2D | null = null;
  let layerCanvas: CanvasRenderingContext2D | null = null;
  // (drawn by the cpu: thousands of small paths, which is quicker there, and never a surprise)
  const canvasOf = (cw: number, ch: number) => {
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    return c.getContext('2d', { willReadFrequently: true })!;
  };
  // the can's way over the word: down and up in slanting passes, left to right
  let path: TPath = { points: [[0, 0]], at: [0], length: 1 };
  const makePath = (x0: number, y0: number, x1: number, y1: number, width: number): TPath => {
    const n = Math.max(2, Math.ceil((x1 - x0) / (width * 0.62)));
    const corners: [number, number][] = [];
    for (let i = 0; i <= n; i++) corners.push([lerp(x0, x1, i / n) + (i % 2 ? 1 : -1) * (y1 - y0) * 0.175, i % 2 ? y0 : y1]);
    const out: TPath = { points: [corners[0]], at: [0], length: 0 };
    for (let i = 1; i < corners.length; i++) {
      const [a, b] = [corners[i - 1], corners[i]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(l / (width * 0.4)));
      for (let k = 1; k <= steps; k++) {
        out.points.push([lerp(a[0], b[0], k / steps), lerp(a[1], b[1], k / steps)]);
        out.at.push(out.length + (l * k) / steps);
      }
      out.length += l;
    }
    return out;
  };
  const headAt = (u: number): [number, number] => {
    const s = clamp(u, 0, 1) * path.length;
    let [lo, hi] = [0, path.at.length - 1];
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (path.at[m] <= s) lo = m;
      else hi = m - 1;
    }
    return path.points[lo];
  };
  /** the room for the word, as shares of the artwork's width: what is seen of the wall through its
   *  open part */
  const room = () => {
    const m = here?.spot.wall;
    if (!m || !gap) return { middle: 0.495, width: 0.74 };
    const at = (s: number) => {
      const [u, v] = [view.x + s * view.w, 0.45];
      return clamp(((m[0] * u + m[1] * v + m[2]) / (m[6] * u + m[7] * v + m[8]) - 0.02) / 0.96, 0.03, 0.97);
    };
    const [a, b] = [at(gap.x / Math.max(1, cssW)), at((gap.x + gap.width) / Math.max(1, cssW))];
    if (b - a < 0.25) return { middle: 0.495, width: 0.74 };
    return { middle: (a + b) / 2, width: Math.min(0.74, (b - a) * 0.84) };
  };
  /** paints the word into the texture that is sprayed next, and when each part of it lands; in
   *  steps, a frame each */
  const prepare = function* (lines: string[], paint: TPaint): Generator<undefined, void> {
    artCanvas ??= canvasOf(ART.w, ART.h);
    layerCanvas ??= canvasOf(ART.w, ART.h);
    const c = artCanvas;
    c.clearRect(0, 0, ART.w, ART.h);
    const two = lines.length > 1;
    const place = room();
    sprayedFor = place;
    const box = { x: ART.w * (place.middle - place.width / 2), y: ART.h * (two ? 0.13 : 0.2), w: ART.w * place.width, h: ART.h * (two ? 0.7 : 0.58) };
    const done = yield* paintWord(c, layerCanvas, lines, paint, box);
    gl.bindTexture(gl.TEXTURE_2D, artB);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (still()) return;

    const S = done.size;
    path = makePath(done.x0 - S * 0.55, done.y0 - S * 0.44, done.x1 + S * 0.72, done.y1 + S * 0.6, S * 0.7);
    const k = 0.5;
    const m = canvasOf(ART.w * k, ART.h * k);
    m.fillStyle = '#ffffff';
    m.fillRect(0, 0, ART.w, ART.h);
    m.lineCap = 'round';
    m.lineWidth = S * 0.7 * 1.1 * k;
    for (let i = path.points.length - 1; i > 0; i--) {
      const g = Math.min(250, Math.round((path.at[i - 1] / path.length) * 250));
      m.strokeStyle = `rgb(${g}, ${g}, ${g})`;
      m.beginPath();
      m.moveTo(path.points[i - 1][0] * k, path.points[i - 1][1] * k);
      m.lineTo(path.points[i][0] * k, path.points[i][1] * k);
      m.stroke();
    }
    gl.bindTexture(gl.TEXTURE_2D, rev);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.canvas);
  };
  /** a point of the artwork on the wall, in metres */
  const onWall = (x: number, [px, py]: [number, number]): [number, number, number] => {
    const [u, v] = [0.02 + (px / ART.w) * 0.96, 0.2 + (py / ART.h) * 0.8];
    return [x + (u - 0.5) * 12, (1 - v) * 6, -5];
  };

  // ---- where the view is ---------------------------------------------------------------------

  let here: TLoaded | null = null;
  let there: TLoaded | null = null; // the next spot, once it is loaded
  let going: { name: TSpotName; t: number; dir: number; lines: string[]; swapped: boolean } | null = null;
  let queued: { name: string | null; force: boolean } | null = null;
  let word: string | null | undefined; // the name last asked for
  let lines: string[] = [];
  let sprayed: TPaint | null = null;
  let sprayedFor = { middle: 0, width: 1 }; // the room it was painted for
  let spraying = -1; // seconds since the spray began; below 0: not spraying
  let fade = 0;
  let canAt: [number, number, number] | null = null;
  let canGone = 1;

  const free = (l: TLoaded | null) => {
    if (!l) return;
    gl.deleteTexture(l.plate);
    gl.deleteTexture(l.light);
    if (l.paint) gl.deleteTexture(l.paint);
  };
  const load = async (name: TSpotName): Promise<TLoaded> => {
    const spot = SPOTS[name];
    const [plate, light, paint] = await Promise.all([pictureTexture(name), pictureTexture(`${name}-light`), spot.wall ? pictureTexture(`${name}-paint`) : null]);
    return { name, spot, plate, light, paint };
  };
  const swapArt = () => {
    [artA, artB] = [artB, artA];
  };
  const finish = (work: Generator<undefined, void>) => {
    while (!work.next().done);
  };
  // the word being painted, a step per frame
  let painting: Generator<undefined, void> | null = null;
  const startSpray = () => {
    painting = null;
    if (!here?.spot.wall || lines.length === 0) return;
    // still at the last one: that is up now
    if (spraying >= 0) swapArt();
    spraying = -1;
    sprayed = options.paint();
    const work = prepare(lines, sprayed);
    if (still()) {
      finish(work);
      swapArt();
    } else painting = work;
    kick();
  };
  /** the next step; with the last one the can starts */
  const paintOn = () => {
    if (!painting?.next().done) return;
    painting = null;
    spraying = 0;
    canAt = null;
    canGone = 0;
  };
  /** the open part of the wall became much wider or narrower: the word again, at once */
  let refitting = 0;
  const refit = () => {
    clearTimeout(refitting);
    refitting = window.setTimeout(() => {
      if (dead || !here?.spot.wall || going || painting || spraying >= 0 || lines.length === 0 || !sprayed || !gap) return;
      const now = room();
      if (Math.abs(now.width - sprayedFor.width) < 0.06 && Math.abs(now.middle - sprayedFor.middle) < 0.05) return;
      finish(prepare(lines, sprayed));
      swapArt();
      kick();
    }, 350);
  };
  const linesOf = (name: string | null) => {
    if (name === null) return [];
    const l = sprayable(name);
    return l.length > 0 ? l : sprayable(options.fallback ?? '');
  };
  /** another wall than this one: the name's own when it is not this */
  const spotOf = (l: string[]): TSpotName => {
    if (l.length === 0) return 'lane';
    const i = hash(l.join(' ')) % WALLS.length;
    const now = going?.name ?? here?.name;
    return WALLS[i] === now ? WALLS[(i + 1) % WALLS.length] : WALLS[i];
  };

  const go = (name: string | null, force = false) => {
    if (dead) return;
    if (!force && name === word) return;
    word = name;
    // on the way already: this one next
    if (going || !here) {
      queued = { name, force };
      if (!here) begin();
      return;
    }
    const next = linesOf(name);
    if (!force && next.join() === lines.join()) return;
    const spot = spotOf(next);
    if (spot === here.name) return;
    const order = [...WALLS, 'lane'];
    painting = null;
    going = { name: spot, t: 0, dir: order.indexOf(spot) > order.indexOf(here.name) ? 1 : -1, lines: next, swapped: false };
    spraying = -1;
    canGone = 1;
    const trip = going;
    load(spot)
      .then((l) => {
        if (dead || going !== trip) return free(l);
        there = l;
        if (still()) arrive();
        kick();
      })
      .catch(() => {
        // not loaded: stay
        if (going === trip) going = null;
        kick();
      });
    kick();
  };
  /** the view is at its fastest: the next spot takes over */
  const arrive = () => {
    if (!there || !going) return;
    free(here);
    here = there;
    there = null;
    lines = going.lines;
    clearArt(artA);
    going.swapped = true;
    if (still()) {
      going = null;
      startSpray();
      after();
    }
  };
  const after = () => {
    if (!queued) return;
    const q = queued;
    queued = null;
    word = undefined;
    go(q.name, q.force);
  };
  let beginning = false;
  /** the first picture */
  const begin = () => {
    if (beginning) return;
    beginning = true;
    lines = linesOf(queued?.name ?? null);
    const asked = queued?.name;
    queued = null;
    load(spotOf(lines))
      .then((l) => {
        beginning = false;
        if (dead) return;
        here = l;
        fade = still() ? 1 : 0;
        if (!still())
          pictureTexture('cans')
            .then((t) => (cans = t))
            .catch(() => undefined);
        startSpray();
        if (queued && queued.name === asked) queued = null;
        after();
        kick();
      })
      .catch(() => (beginning = false));
  };

  // ---- a frame -------------------------------------------------------------------------------

  const lean = { x: 0, y: 0, toX: 0, toY: 0 };
  let time = 40;
  let look = { exp: 0.6, murk: 0.5 };
  const LOOKS = { dark: { exp: 0.5, murk: 0.72 }, light: { exp: 0.86, murk: 0.24 } };

  const camera = (p: TProgram, spot: TSpot, shift: number[], pan: number) => {
    p.use();
    gl.uniformMatrix4fv(p.at('uCam'), false, spot.camera);
    gl.uniform4f(p.at('uView'), view.x, view.y, view.w, view.h);
    gl.uniform3fv(p.at('uEye'), spot.eye);
    gl.uniform3fv(p.at('uShift'), shift);
    gl.uniform1f(p.at('uPan'), pan);
    gl.uniform1f(p.at('uT'), time);
    gl.uniform1f(p.at('uHdr'), hdr ? 1 : 0);
  };
  const bind = (p: TProgram, name: string, unit: number, t: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(p.at(name), unit);
  };

  const draw = (dt: number) => {
    if (!here) return;
    const { spot } = here;
    // the whip: out to one side, in from the other
    let [pan, blur] = [0, 0];
    if (going) {
      going.t += dt;
      const u = going.t / WHIP;
      if (!going.swapped) {
        const e = clamp(u * 2, 0, 1);
        pan = going.dir * Math.pow(e, 2.6) * 0.95;
        blur = Math.pow(e, 2) * 0.3;
        if (e >= 1) {
          if (there) {
            arrive();
            going.t = WHIP / 2;
          } else pan = going.dir * (0.95 + (going.t - WHIP / 2) * 2.5); // still loading: on along the wall
        }
      } else {
        const e = clamp(1 - (u - 0.5) * 2, 0, 1);
        pan = -going.dir * Math.pow(e, 2.6) * 0.95;
        blur = Math.pow(e, 2) * 0.3;
        if (u >= 1) {
          going = null;
          pan = blur = 0;
          startSpray();
          after();
        }
      }
    }
    if (here.spot !== spot) return draw(0); // it just changed: draw the new one
    paintOn();
    let progress = 0;
    if (spraying >= 0) {
      spraying += dt;
      progress = clamp(spraying / SPRAY, 0.0001, 1);
      if (progress >= 1) {
        swapArt();
        spraying = -1;
        progress = 0;
      }
    }
    fade = Math.min(1, fade + dt / 0.5);

    const ease = 1 - Math.exp(-dt * 5);
    lean.x += (lean.toX - lean.x) * ease;
    lean.y += (lean.toY - lean.y) * ease;
    const alive = still() ? 0 : 1;
    const shift = [lean.x + alive * Math.sin(time * 0.23) * 0.035, lean.y + alive * Math.sin(time * 0.31 + 2) * 0.012, 0.5 / Math.tan((spot.fov * Math.PI) / 360)];
    const want = options.dark() ? LOOKS.dark : LOOKS.light;
    const mix = still() ? 1 : 1 - Math.exp(-dt * 4);
    look = { exp: lerp(look.exp, want.exp, mix), murk: lerp(look.murk, want.murk, mix) };
    const show = going ? 0 : alive;
    const px = (shift[2] * h) / view.h; // pixels a metre has at a distance of one

    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    // (its nearest parts move by a third of a pixel at most before it is drawn again)
    const moved = (Math.abs(shift[0] - wallAt.x) + Math.abs(shift[1] - wallAt.y)) * px > 1;
    if (stale || !show || progress > 0 || moved || ++wallAge > 1) {
      drawWall(here, shift, pan, progress, alive);
      stale = false;
      wallAge = 0;
      wallAt = { x: shift[0], y: shift[1] };
      walls++;
    }

    if (show) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, partsBuffer);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      camera(leaf, spot, shift, pan);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 26);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (const x of spot.drums) {
        camera(flame, spot, shift, pan);
        bind(flame, 'uNoise', 6, noise);
        gl.uniform3f(flame.at('uAt'), x, 1.5, -3.7);
        gl.uniform1f(flame.at('uSeed'), (((x * 0.137) % 1) + 1) % 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      camera(points, spot, shift, pan);
      gl.uniform1f(points.at('uPx'), px);
      gl.uniform1f(points.at('uKind'), 0);
      for (const x of spot.drums) {
        gl.uniform3f(points.at('uAt'), x, 1.5, -3.7);
        gl.drawArrays(gl.POINTS, 0, 34);
      }
      gl.uniform1f(points.at('uKind'), 1);
      gl.drawArrays(gl.POINTS, 0, 260);
      drawCan(spot, shift, pan, dt);
      gl.disable(gl.BLEND);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    post.use();
    bind(post, 'uFrame', 0, frame);
    bind(post, 'uParts', 1, parts);
    gl.uniform1f(post.at('uShow'), show);
    // (the grain changes 30 times a second, like the wall)
    gl.uniform1f(post.at('uT'), alive ? Math.floor(time * 30) / 30 : 0);
    gl.uniform1f(post.at('uHdr'), hdr ? 1 : 0);
    gl.uniform1f(post.at('uExp'), look.exp);
    gl.uniform1f(post.at('uMurk'), look.murk);
    gl.uniform1f(post.at('uYel'), 0.75);
    gl.uniform1f(post.at('uBlur'), blur);
    gl.uniform1f(post.at('uFade'), fade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // when the wall was drawn last: how many frames ago, and from where
  let stale = true;
  let wallAge = 0;
  let wallAt = { x: 0, y: 0 };
  let walls = 0;
  const drawWall = (at: TLoaded, shift: number[], pan: number, progress: number, alive: number) => {
    const { spot } = at;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frameBuffer);
    wall.use();
    bind(wall, 'uPlate', 0, at.plate);
    bind(wall, 'uLight', 1, at.light);
    bind(wall, 'uPaint', 2, at.paint ?? at.light);
    bind(wall, 'uArtA', 3, artA);
    bind(wall, 'uArtB', 4, artB);
    bind(wall, 'uRev', 5, rev);
    bind(wall, 'uNoise', 6, noise);
    gl.uniform1f(wall.at('uT'), time);
    gl.uniform1f(wall.at('uHdr'), hdr ? 1 : 0);
    gl.uniform4f(wall.at('uView'), view.x, view.y, view.w, view.h);
    gl.uniform3fv(wall.at('uShift'), shift);
    gl.uniform1f(wall.at('uPan'), pan);
    gl.uniform1f(wall.at('uProg'), progress);
    gl.uniform1f(wall.at('uHasWall'), spot.wall ? 1 : 0);
    if (spot.wall) gl.uniformMatrix3fv(wall.at('uWall'), true, spot.wall);
    gl.uniform1f(wall.at('uFire'), alive * (0.14 * Math.sin(time * 13) + 0.12 * Math.sin(time * 21.7)));
    // the tube stutters now and then
    const beat = Math.floor(time * 11);
    const stutter = alive && Math.sin(time * 0.37) > 0.93 && ((Math.sin(beat) * 437.5) % 1 + 1) % 1 < 0.35;
    gl.uniform1f(wall.at('uTube'), stutter ? 0.45 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    boat.draw({
      spot, time, w, h, view, shift, pan, noise, bind,
      px: (shift[2] * h) / view.h,
      can: MIST[options.paint()],
      target: frameBuffer,
      wet: at.paint,
      camera: (p) => camera(p, spot, shift, pan)
    });
  };

  /** the can follows where the paint lands, then drops out of sight */
  const drawCan = (spot: TSpot, shift: number[], pan: number, dt: number) => {
    if (!cans || spot.x === undefined) return;
    const paint = options.paint();
    const on = spraying >= 0;
    if (on) {
      const head = onWall(spot.x, headAt(spraying / SPRAY));
      const to: [number, number, number] = [head[0] + 0.3, head[1] - 0.98, head[2] + 1.25];
      canAt ??= [to[0] + 0.3, to[1] - 1.4, to[2] + 0.6];
      const k = 1 - Math.exp(-dt * 16);
      canAt = [lerp(canAt[0], to[0], k), lerp(canAt[1], to[1], k), lerp(canAt[2], to[2], k)];
      canGone = 0;
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      camera(mist, spot, shift, pan);
      gl.uniform3f(mist.at('uFrom'), canAt[0] + 0.194, canAt[1] + 0.99, canAt[2]);
      gl.uniform3fv(mist.at('uTo'), head);
      gl.uniform3fv(mist.at('uColor'), MIST[paint]);
      gl.uniform1f(mist.at('uShow'), 0.8);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      if (!canAt || canGone >= 1) return;
      canGone += dt / 0.55;
      canAt = [canAt[0], canAt[1] - dt * (1 + canGone * 6), canAt[2] + dt * 1.5];
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    camera(can, spot, shift, pan);
    bind(can, 'uCans', 0, cans);
    gl.uniform3fv(can.at('uAt'), canAt);
    gl.uniform1f(can.at('uCell'), CELLS[paint]);
    gl.uniform1f(can.at('uAngle'), Math.sin(time * 9) * 0.03);
    gl.uniform1f(can.at('uShow'), 1 - clamp(canGone * 1.6 - 0.6, 0, 1));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // ---- the loop --------------------------------------------------------------------------------

  let dead = false;
  let resting = false;
  let raf = 0;
  let last = 0;
  let before = 0;
  let budget = 0;
  let ms = 0;
  let count = { since: 0, frames: 0, fps: 0, walls: 0 };
  const busy = () => !!going || !!painting || spraying >= 0 || fade < 1 || (canAt !== null && canGone < 1);

  // a gpu that does not get to 60: fewer pixels, a step at a time, as long as that helps. where it
  // doesn't (a screen with 30 hz, a page that is busy itself) they come back, for good
  const slowness = { frames: 0, time: 0, was: 0, done: false };
  const pace = (gap: number) => {
    // (not while the page is still loading; and one long pause says nothing about the gpu)
    if (slowness.done || time < 48 || busy() || !(options.focused?.() ?? true)) return;
    slowness.time += Math.min(gap, 250);
    if (++slowness.frames < 150) return;
    const now = slowness.time / slowness.frames;
    slowness.frames = slowness.time = 0;
    const helped = !slowness.was || now < slowness.was * 0.9;
    if (helped && now < 22) return; // more than 45 a second
    if (!helped) quality = Math.min(1, quality / 0.8);
    slowness.done = !helped || quality < 0.55;
    slowness.was = now;
    if (helped && !slowness.done) quality *= 0.8;
    if (!helped || !slowness.done) resize();
  };

  const tick = (now: number) => {
    raf = 0;
    if (dead || gl.isContextLost()) return;
    const on = !resting && !document.hidden && !still();
    if (on) {
      raf = requestAnimationFrame(tick);
      // frames are budgeted like the water's, not skipped by a fixed gap: on a 144 hz screen 60 a
      // second stay 60, and a 60 hz screen's jitter drops none. the whip and the spray take every one
      const interval = 1000 / ((options.focused?.() ?? true) ? 60 : 30);
      budget = Math.min(budget + (before ? now - before : interval), interval * 2);
      before = now;
      if (budget < interval - 1.5 && !busy()) return;
      budget = Math.max(0, budget - interval);
      if (last) pace(now - last);
    }
    const dt = on && last ? clamp((now - last) / 1000, 0, 0.1) : 0;
    last = on ? now : 0;
    if (!still()) time += dt;
    const t0 = performance.now();
    draw(still() ? 1 : dt);
    ms += (performance.now() - t0 - ms) * 0.1;
    count.frames++;
    if (now - count.since >= 1000) {
      const s = (now - count.since) / 1000;
      count = { since: now, frames: 0, fps: Math.round(count.frames / s), walls: Math.round(walls / s) };
      walls = 0;
    }
  };
  /** something changed: the wall anew with the next frame, also while no frames run */
  const kick = () => {
    stale = true;
    if (!dead && !raf && !document.hidden) raf = requestAnimationFrame(tick);
  };

  const visible = () => {
    last = before = 0;
    kick();
  };
  const calmChanged = () => {
    spraying = -1;
    going = null;
    if (here) startSpray();
    kick();
  };
  const lost = (e: Event) => e.preventDefault();
  const restored = () => {
    // everything of the old context is gone: from the start, with the word already up
    here = there = null;
    going = null;
    beginning = false;
    queued = { name: word ?? null, force: true };
    setUp();
    resize();
    begin();
  };

  setUp();
  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', visible);
  calm.addEventListener('change', calmChanged);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);

  return {
    stop: () => {
      dead = true;
      clearTimeout(refitting);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visible);
      calm.removeEventListener('change', calmChanged);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
    rest: (on) => {
      if (resting === on) return;
      resting = on;
      last = 0;
      kick();
    },
    pointer: (x, y) => {
      if (still()) return;
      lean.toX = (x / Math.max(1, cssW) - 0.5) * 2 * POINTER;
      lean.toY = (0.5 - y / Math.max(1, cssH)) * POINTER * 0.6;
    },
    go: (name) => go(name),
    again: () => go(word ?? null, true),
    refresh: () => {
      if (here && !going && sprayed !== options.paint()) startSpray();
      kick();
    },
    open: (x, width) => {
      if (gap && Math.abs(gap.x - x) < 2 && Math.abs(gap.width - width) < 2) return;
      gap = { x, width };
      frameView();
      refit();
      kick();
    },
    cost: () => ({ ms: Math.round(ms * 100) / 100, fps: count.fps, walls: count.walls, quality: Math.round(quality * 100) / 100 })
  };
};
