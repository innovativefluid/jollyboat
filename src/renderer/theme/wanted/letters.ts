// The Wanted theme's brush letters and how a word of them is sprayed on the wall.
// Every letter is a few strokes in a box one unit tall. A stroke is [points, start pressure, end
// pressure]; the nib is a flat edge held at 40 degrees, so falling strokes come out fat and
// rising ones thin. A word climbs a little, its letters jump in size, and it all sits on a burst
// of black: dry-brush swaths, splats and runs.

type TPoint = [number, number];
type TStroke = [TPoint[], number, number];
type TLetter = { strokes: TPoint[][]; parts: TPoint[][] };
type TRandom = () => number;

const RAGE: Record<string, [number, TStroke[]]> = {
  A: [0.8, [[[[0.02, 1.12], [0.2, 0.56], [0.42, -0.06]], 0.15, 0.9], [[[0.34, -0.1], [0.52, 0.46], [0.7, 1.1]], 0.8, 0.3], [[[-0.1, 0.76], [0.3, 0.6], [0.86, 0.5]], 0.3, 0.05]]],
  B: [0.78, [[[[0.2, -0.12], [0.13, 0.5], [0.04, 1.16]], 0.9, 0.15], [[[-0.06, 0.12], [0.46, -0.02], [0.62, 0.2], [0.18, 0.5]], 0.5, 0.4], [[[0.18, 0.48], [0.64, 0.58], [0.58, 0.88], [-0.08, 1.08]], 0.5, 0.05]]],
  C: [0.74, [[[[0.76, 0.2], [0.58, -0.04], [0.2, 0.2], [0.04, 0.62], [0.26, 1.0], [0.84, 0.74]], 0.9, 0.05]]],
  D: [0.8, [[[[0.22, -0.04], [0.14, 0.5], [0.08, 1.02]], 0.9, 0.4], [[[-0.1, 0.14], [0.42, -0.06], [0.76, 0.3], [0.54, 0.82], [-0.12, 1.1]], 0.5, 0.05]]],
  E: [0.72, [[[[0.22, -0.02], [0.06, 0.56], [0.14, 0.96]], 0.8, 0.7], [[[-0.02, 0.14], [0.36, 0.04], [0.82, -0.14]], 0.7, 0.05], [[[0.04, 0.56], [0.32, 0.48], [0.64, 0.34]], 0.7, 0.08], [[[0.08, 0.94], [0.4, 0.98], [0.86, 0.74]], 0.8, 0.05]]],
  F: [0.7, [[[[0.26, -0.02], [0.16, 0.56], [-0.02, 1.28]], 0.9, 0.05], [[[-0.06, 0.16], [0.36, 0.04], [0.86, -0.16]], 0.7, 0.05], [[[0.08, 0.6], [0.36, 0.5], [0.68, 0.34]], 0.7, 0.05]]],
  G: [0.82, [[[[0.76, 0.16], [0.56, -0.04], [0.18, 0.22], [0.04, 0.64], [0.28, 0.98], [0.62, 0.78]], 0.9, 0.4], [[[0.4, 0.6], [0.66, 0.52], [0.92, 0.44]], 0.5, 0.1], [[[0.74, 0.46], [0.66, 0.86], [0.4, 1.3]], 0.8, 0.05]]],
  H: [0.82, [[[[0.22, -0.14], [0.12, 0.5], [0.02, 1.1]], 0.9, 0.2], [[[0.72, -0.18], [0.66, 0.5], [0.56, 1.24]], 0.9, 0.06], [[[-0.08, 0.68], [0.36, 0.52], [0.9, 0.34]], 0.3, 0.05]]],
  I: [0.4, [[[[0.26, -0.12], [0.18, 0.5], [0.06, 1.14]], 0.95, 0.1], [[[-0.04, 0.12], [0.18, 0.02], [0.48, -0.08]], 0.6, 0.1], [[[-0.12, 1.04], [0.1, 0.98], [0.4, 0.84]], 0.6, 0.05]]],
  J: [0.7, [[[[0.08, 0.1], [0.42, 0.0], [0.86, -0.16]], 0.6, 0.05], [[[0.58, -0.08], [0.5, 0.56], [0.24, 1.04], [-0.12, 0.82]], 0.9, 0.08]]],
  K: [0.82, [[[[0.22, -0.14], [0.12, 0.5], [0.0, 1.18]], 0.95, 0.08], [[[0.84, -0.18], [0.46, 0.24], [0.14, 0.58]], 0.15, 0.7], [[[0.2, 0.48], [0.46, 0.7], [0.92, 1.24]], 0.7, 0.06]]],
  L: [0.7, [[[[0.24, -0.16], [0.12, 0.5], [0.1, 0.98]], 0.95, 0.7], [[[0.02, 0.94], [0.38, 1.02], [0.86, 0.7]], 0.8, 0.05]]],
  M: [1.06, [[[[-0.02, 1.16], [0.12, 0.5], [0.22, -0.06]], 0.1, 0.8], [[[0.16, -0.1], [0.32, 0.36], [0.46, 0.74]], 0.9, 0.5], [[[0.42, 0.78], [0.66, 0.3], [0.9, -0.14]], 0.3, 0.5], [[[0.84, -0.1], [0.88, 0.5], [0.98, 1.2]], 0.9, 0.1]]],
  N: [0.84, [[[[-0.02, 1.16], [0.1, 0.5], [0.18, -0.04]], 0.1, 0.8], [[[0.1, -0.12], [0.36, 0.46], [0.62, 1.06]], 0.9, 0.4], [[[0.58, 1.1], [0.7, 0.4], [0.84, -0.28]], 0.3, 0.06]]],
  O: [0.78, [[[[0.44, -0.06], [0.14, 0.2], [0.04, 0.62], [0.24, 0.98], [0.48, 0.96]], 0.5, 0.5], [[[0.24, 0.08], [0.58, 0.0], [0.76, 0.36], [0.6, 0.84], [0.3, 1.1]], 0.5, 0.06]]],
  P: [0.74, [[[[0.24, -0.1], [0.16, 0.5], [-0.02, 1.3]], 0.9, 0.05], [[[-0.08, 0.16], [0.44, -0.06], [0.72, 0.2], [0.46, 0.54], [0.02, 0.7]], 0.5, 0.05]]],
  Q: [0.82, [[[[0.44, -0.06], [0.14, 0.2], [0.04, 0.62], [0.24, 0.98], [0.48, 0.96]], 0.5, 0.5], [[[0.24, 0.08], [0.58, 0.0], [0.76, 0.36], [0.6, 0.84], [0.36, 1.04]], 0.5, 0.2], [[[0.36, 0.66], [0.62, 0.92], [1.02, 1.22]], 0.8, 0.05]]],
  R: [0.8, [[[[0.24, -0.1], [0.15, 0.5], [0.02, 1.14]], 0.9, 0.12], [[[-0.08, 0.16], [0.46, -0.06], [0.7, 0.18], [0.46, 0.48], [0.1, 0.6]], 0.5, 0.3], [[[0.24, 0.5], [0.5, 0.78], [0.98, 1.26]], 0.7, 0.05]]],
  S: [0.74, [[[[0.86, 0.06], [0.58, -0.06], [0.16, 0.18], [0.3, 0.44], [0.62, 0.62], [0.5, 0.92], [-0.14, 1.1]], 0.5, 0.05]]],
  T: [0.76, [[[[-0.12, 0.18], [0.36, 0.06], [0.98, -0.16]], 0.7, 0.05], [[[0.46, 0.0], [0.36, 0.6], [0.18, 1.34]], 0.9, 0.05]]],
  U: [0.82, [[[[0.2, -0.14], [0.08, 0.52], [0.2, 0.98], [0.46, 0.9], [0.64, 0.52]], 0.9, 0.3], [[[0.78, -0.18], [0.68, 0.46], [0.66, 1.16]], 0.9, 0.1]]],
  V: [0.76, [[[[0.02, -0.12], [0.18, 0.5], [0.3, 1.12]], 0.95, 0.4], [[[0.26, 1.18], [0.52, 0.46], [0.92, -0.26]], 0.3, 0.06]]],
  W: [1.1, [[[[0.02, -0.12], [0.12, 0.5], [0.2, 1.06]], 0.95, 0.4], [[[0.17, 1.1], [0.36, 0.62], [0.5, 0.22]], 0.2, 0.6], [[[0.46, 0.18], [0.56, 0.62], [0.64, 1.08]], 0.9, 0.4], [[[0.6, 1.14], [0.86, 0.48], [1.24, -0.28]], 0.3, 0.05]]],
  X: [0.8, [[[[0.0, -0.12], [0.34, 0.44], [0.9, 1.24]], 0.9, 0.06], [[[0.86, -0.18], [0.42, 0.5], [-0.12, 1.18]], 0.4, 0.08]]],
  Y: [0.76, [[[[0.0, -0.12], [0.18, 0.24], [0.4, 0.56]], 0.9, 0.5], [[[0.9, -0.22], [0.46, 0.52], [0.06, 1.34]], 0.5, 0.05]]],
  Z: [0.78, [[[[-0.06, 0.16], [0.34, 0.06], [0.8, -0.02]], 0.7, 0.6], [[[0.78, -0.04], [0.42, 0.48], [-0.02, 1.02]], 0.5, 0.5], [[[-0.08, 1.0], [0.36, 1.0], [0.94, 0.72]], 0.7, 0.05]]],
  0: [0.76, [[[[0.44, -0.06], [0.12, 0.22], [0.06, 0.66], [0.24, 1.0], [0.46, 0.96]], 0.5, 0.5], [[[0.24, 0.08], [0.58, 0.0], [0.72, 0.38], [0.58, 0.84], [0.28, 1.12]], 0.5, 0.06], [[[0.66, 0.1], [0.4, 0.48], [0.14, 0.92]], 0.1, 0.1]]],
  1: [0.46, [[[[-0.06, 0.34], [0.14, 0.16], [0.34, -0.1]], 0.1, 0.7], [[[0.32, -0.1], [0.24, 0.5], [0.1, 1.18]], 0.95, 0.1]]],
  2: [0.76, [[[[0.02, 0.28], [0.3, -0.04], [0.66, 0.1], [0.5, 0.48], [0.0, 1.0]], 0.5, 0.5], [[[-0.08, 1.0], [0.36, 0.98], [0.92, 0.74]], 0.8, 0.05]]],
  3: [0.74, [[[[0.0, 0.12], [0.5, -0.06], [0.62, 0.18], [0.22, 0.48]], 0.6, 0.4], [[[0.22, 0.46], [0.7, 0.58], [0.52, 0.94], [-0.12, 1.1]], 0.5, 0.05]]],
  4: [0.8, [[[[0.52, -0.14], [0.24, 0.34], [-0.04, 0.72]], 0.3, 0.7], [[[-0.08, 0.72], [0.36, 0.66], [0.92, 0.52]], 0.7, 0.06], [[[0.6, 0.2], [0.52, 0.7], [0.38, 1.3]], 0.8, 0.05]]],
  5: [0.74, [[[[0.26, 0.0], [0.18, 0.26], [0.12, 0.46]], 0.8, 0.6], [[[0.14, 0.08], [0.46, 0.04], [0.88, -0.14]], 0.7, 0.05], [[[0.1, 0.46], [0.6, 0.44], [0.62, 0.82], [-0.1, 1.12]], 0.6, 0.05]]],
  6: [0.76, [[[[0.76, -0.12], [0.3, 0.2], [0.06, 0.64], [0.24, 1.0], [0.56, 0.92]], 0.3, 0.5], [[[0.1, 0.66], [0.48, 0.44], [0.68, 0.68], [0.36, 1.08]], 0.4, 0.1]]],
  7: [0.72, [[[[-0.1, 0.16], [0.34, 0.06], [0.78, 0.0]], 0.7, 0.7], [[[0.78, -0.04], [0.44, 0.52], [0.1, 1.3]], 0.6, 0.05]]],
  8: [0.76, [[[[0.66, 0.1], [0.36, -0.06], [0.14, 0.18], [0.46, 0.46], [0.64, 0.74], [0.34, 1.04]], 0.5, 0.5], [[[0.38, 1.02], [0.04, 0.82], [0.34, 0.46], [0.74, 0.0]], 0.5, 0.06]]],
  9: [0.74, [[[[0.62, 0.2], [0.36, -0.04], [0.06, 0.24], [0.24, 0.54], [0.6, 0.4]], 0.5, 0.4], [[[0.68, 0.02], [0.56, 0.6], [0.22, 1.3]], 0.8, 0.05]]]};

export type TPaint = 'rust' | 'blood' | 'toxic' | 'chrome';
/** the cans: the letters' fade from top to bottom, and the slashes' colour beside them */
const PAINTS: Record<TPaint, { fill: string[]; pop: string }> = {
  rust: { fill: ['#f7efd8', '#efdcae', '#c9761f', '#6b2306'], pop: '#e8370d' },
  blood: { fill: ['#ff9440', '#ff3d0c', '#a81400'], pop: '#ffd21f' },
  toxic: { fill: ['#f4ffb0', '#b8ff26', '#58c40c', '#156b1c'], pop: '#ff5a1f' },
  chrome: { fill: ['#ffffff', '#c9ced0', '#6d777b', '#e8e2cf'], pop: '#ffd21f' }
};
const INK = '#0a0705';

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** the same numbers for the same seed: a word always looks the same */
export const random = (seed: number): TRandom => {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** what of a name can be sprayed: one or two lines of capitals and digits (umlauts written out,
 *  accents dropped); empty when nothing is left of it */
export const sprayable = (name: string): string[] => {
  const words = name
    .toUpperCase()
    .replace(/Ä/g, 'AE')
    .replace(/Ö/g, 'OE')
    .replace(/Ü/g, 'UE')
    .replace(/ẞ/g, 'SS')
    .replace(/Ł/g, 'L')
    .replace(/Ø/g, 'O')
    .replace(/Æ/g, 'AE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  // short names stay on one line; longer ones break where the lines come out most even
  const whole = words.join(' ');
  if (whole.length <= 9 || words.length === 1) return [whole.slice(0, 12).trim()];
  let best = [whole];
  let size = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const longest = Math.max(lines[0].length, lines[1].length);
    if (longest < size) [best, size] = [lines, longest];
  }
  return best.map((l) => l.slice(0, 12).trim());
};

/** a line's corners cut off, k times over: it turns round */
const smooth = (p: TPoint[], k: number): TPoint[] => {
  for (; k > 0; k--) {
    const q: TPoint[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
};

const hull = (points: TPoint[]): TPoint[] => {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: TPoint, a: TPoint, b: TPoint) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: TPoint[]) => {
    const h: TPoint[] = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
};

/** the nib swept along a stroke: convex pieces that together form it */
const nib = ([points, start, end]: TStroke): TPoint[][] => {
  const [W, T, angle] = [0.275, 0.1, -0.7];
  const p = points.length > 2 ? smooth(points, 2) : points;
  const at = [0];
  for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const length = at[at.length - 1];
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const edge = (i: number): TPoint[] => {
    const u = at[i] / length;
    const k = Math.min(1, lerp(start, 1, clamp(u / 0.22, 0, 1)), lerp(end, 1, Math.pow(clamp((1 - u) / 0.46, 0, 1), 0.8)));
    const [a, b] = [(W * k) / 2, (T * (0.35 + 0.65 * k)) / 2];
    return ([[a, b], [a, -b], [-a, -b], [-a, b]] as TPoint[]).map(([x, y]) => [p[i][0] + x * c - y * s, p[i][1] + x * s + y * c]);
  };
  const out: TPoint[][] = [];
  let prev = edge(0);
  for (let i = 1; i < p.length; i++) {
    const next = edge(i);
    out.push(hull([...prev, ...next]));
    prev = next;
  }
  return out;
};

type TBox = { x: number; y: number; w: number; h: number };
type TLayout = { letters: TLetter[]; size: number; x0: number; x1: number; y0: number; y1: number };

const layOut = (word: string, box: TBox): TLayout => {
  const R = random(hash(word) + 3);
  const letters: { x: number; s: number; rot: number; dy: number; strokes: TStroke[] }[] = [];
  let x = 0.12;
  [...word].forEach((ch, i) => {
    const glyph = RAGE[ch];
    if (!glyph) {
      x += 0.34;
      return;
    }
    const big = i === 0 || i === word.length - 1 ? 1.16 : i % 2 ? 0.9 : 1.02;
    const s = big * lerp(0.96, 1.05, R());
    letters.push({ x, s, rot: (R() - 0.5) * 0.07, dy: (i % 2 ? -0.03 : 0.03) + (R() - 0.5) * 0.04, strokes: glyph[1] });
    x += (glyph[0] + 0.055) * s;
  });
  const W = x + 0.12;
  const size = Math.min(box.w / W, box.h / 1.5);
  const ox = box.x + box.w / 2 - (W * size) / 2;
  const oy = box.y + box.h / 2 - size * 0.54;
  const placed = letters.map((l): TLetter => {
    const [c, n] = [Math.cos(l.rot), Math.sin(l.rot)];
    const F = (q: TPoint): TPoint => {
      const [a, b] = [q[0] * l.s, (q[1] - 0.5) * l.s];
      const X = l.x + a * c - b * n - b * 0.1;
      return [ox + X * size, oy + (b * c + a * n + l.dy + 0.5 - (X / W - 0.5) * 0.15 * Math.min(1, W / 4)) * size];
    };
    return { strokes: l.strokes.map((s) => smooth(s[0], 2).map(F)), parts: l.strokes.flatMap((s) => nib(s).map((part) => part.map(F))) };
  });
  return { letters: placed, size, x0: ox, x1: ox + W * size, y0: oy - size * 0.16, y1: oy + size * 1.2 };
};

const outline = (c: CanvasRenderingContext2D, list: TPoint[][], dx = 0, dy = 0) => {
  c.beginPath();
  for (const p of list) {
    c.moveTo(p[0][0] + dx, p[0][1] + dy);
    for (let i = 1; i < p.length; i++) c.lineTo(p[i][0] + dx, p[i][1] + dy);
    c.closePath();
  }
};
/** a scratch: thin, pointed at both ends */
const gash = (c: CanvasRenderingContext2D, x: number, y: number, angle: number, l: number, w: number) => {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + dx * l * 0.4 - dy * w, y + dy * l * 0.4 + dx * w, x + dx * l, y + dy * l);
  c.quadraticCurveTo(x + dx * l * 0.5 + dy * w, y + dy * l * 0.5 - dx * w, x, y);
  c.closePath();
  c.fill();
};
const splat = (c: CanvasRenderingContext2D, x: number, y: number, r: number, R: TRandom, n = 22) => {
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 6.283;
    const q = r * (i % 2 ? lerp(0.62, 0.84, R()) : lerp(0.8, R() < 0.22 ? 1.75 : 1.08, R()));
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
  c.fill();
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283;
    const q = r * lerp(1, 2.7, R());
    const [px, py, pr] = [x + Math.cos(a) * q, y + Math.sin(a) * q, r * lerp(0.02, 0.13, R() * R())];
    c.moveTo(px + pr, py);
    c.arc(px, py, pr, 0, 7);
  }
  c.fill();
};
const runs = (c: CanvasRenderingContext2D, points: TPoint[], color: string, size: number, R: TRandom, k: number) => {
  c.strokeStyle = c.fillStyle = color;
  c.lineCap = 'round';
  for (const [x, y] of points) {
    const l = size * lerp(0.06, 0.42, R() * R()) * k;
    const w = size * lerp(0.012, 0.024, R());
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, y + l);
    c.stroke();
    c.beginPath();
    c.arc(x, y + l, w * 0.72, 0, 7);
    c.fill();
  }
};

const paintBurst = (c: CanvasRenderingContext2D, lo: TLayout, pop: string, R: TRandom) => {
  const { size: S, x0, x1, y0, y1 } = lo;
  c.fillStyle = INK;
  const my = (y0 + y1) / 2;
  const slope = ((-0.15 * S) / Math.max(1, x1 - x0)) * 2;
  for (let i = 0; i < 26; i++) {
    const y = lerp(y0 + S * 0.06, y1 - S * 0.1, (i + R()) / 26);
    const angle = slope + (R() - 0.5) * 0.05;
    const e = S * lerp(0.02, 0.62, R() * R());
    const f = S * lerp(0.02, 0.7, R() * R());
    const h = S * lerp(0.05, 0.12, R());
    const l = x1 - x0 + e + f;
    c.globalAlpha = lerp(0.86, 1, R());
    c.save();
    c.translate((x0 + x1) / 2, y);
    c.rotate(angle);
    const left = -l / 2 - (e - f) / 2;
    c.beginPath();
    c.moveTo(left, 0);
    for (let k = 0; k <= 14; k++) c.lineTo(left + (l * k) / 14, -h * (k === 0 || k === 14 ? 0.2 : lerp(0.55, 1, R())));
    for (let k = 14; k >= 0; k--) c.lineTo(left + (l * k) / 14, h * (k === 0 || k === 14 ? 0.2 : lerp(0.55, 1, R())));
    c.closePath();
    c.fill();
    c.restore();
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 9; i++) splat(c, lerp(x0 - S * 0.1, x1 + S * 0.1, R()), (R() < 0.5 ? y0 : y1) + (R() - 0.5) * S * 0.22, S * lerp(0.05, 0.17, R()), R);
  splat(c, x0 - S * 0.12, my + S * 0.3, S * 0.2, R, 30);
  splat(c, x1 + S * 0.1, my - S * 0.3, S * 0.22, R, 30);
  runs(c, Array.from({ length: 13 }, (): TPoint => [lerp(x0, x1, R()), y1 - S * lerp(0.08, 0.22, R())]), INK, S * 1.25, R, 1.2);
  // three quick slashes of the second colour
  c.fillStyle = pop;
  c.globalAlpha = 0.95;
  for (let i = 0; i < 3; i++) gash(c, x1 - S * (0.42 - i * 0.2), y1 + S * (0.3 - i * 0.05), -1.0, S * lerp(1.75, 2.1, R()), S * 0.036);
  c.globalAlpha = 1;
};

function* paintLetters(c: CanvasRenderingContext2D, layer: CanvasRenderingContext2D, lo: TLayout, fill: string[], R: TRandom): Generator<undefined, void> {
  const { size: S, letters, x0, x1, y0, y1 } = lo;
  const parts = letters.flatMap((l) => l.parts);
  c.lineJoin = 'round';
  c.strokeStyle = c.fillStyle = INK;
  c.lineWidth = S * 0.17;
  outline(c, parts);
  c.stroke();
  c.lineWidth = S * 0.075;
  outline(c, parts, S * 0.05, S * 0.06);
  c.stroke();
  c.fill();
  yield;
  // the paint: a fade, scratched, chipped, with thin light along the strokes' starts
  const x = layer;
  x.globalCompositeOperation = 'source-over';
  x.globalAlpha = 1;
  x.clearRect(0, 0, x.canvas.width, x.canvas.height);
  const fade = x.createLinearGradient(0, y0 + S * 0.1, 0, y1 - S * 0.12);
  fill.forEach((k, i) => fade.addColorStop(i / (fill.length - 1), k));
  x.fillStyle = fade;
  outline(x, parts);
  x.fill();
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = 'rgba(8, 5, 3, 0.62)';
  for (let i = 0; i < 210; i++) {
    x.globalAlpha = lerp(0.25, 0.9, R());
    gash(x, lerp(x0, x1, R()), lerp(y0, y1, R()), -0.7 + (R() - 0.5) * 0.3, S * lerp(0.05, 0.5, R() * R()), S * lerp(0.002, 0.008, R()));
  }
  yield;
  for (let i = 0; i < 70; i++) {
    x.globalAlpha = lerp(0.3, 0.85, R());
    splat(x, lerp(x0, x1, R()), lerp(y0, y1, R()), S * lerp(0.004, 0.022, R() * R()), R, 9);
  }
  x.globalAlpha = 1;
  x.fillStyle = 'rgba(255, 255, 255, 0.55)';
  for (const l of letters)
    for (const s of l.strokes) {
      const [a, b] = [s[0], s[Math.min(s.length - 1, 4)]];
      gash(x, a[0] - S * 0.03, a[1] + S * 0.03, Math.atan2(b[1] - a[1], b[0] - a[0]), Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5, S * 0.012);
    }
  yield;
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 46; i++) gash(x, lerp(x0, x1, R()), lerp(y0, y1, R()), -0.7 + (R() - 0.5) * 0.24, S * lerp(0.15, 0.8, R()), S * lerp(0.002, 0.009, R()));
  x.globalCompositeOperation = 'source-over';
  c.drawImage(x.canvas, 0, 0);
  const ends = letters.flatMap((l) => l.strokes.map((s) => s[Math.max(0, s.length - 3)])).filter((p) => p[1] > y1 - S * 0.55 && R() < 0.5);
  runs(c, ends, fill[fill.length - 1], S, R, 0.9);
}

export type TPainted = { size: number; x0: number; x1: number; y0: number; y1: number };
/** paints a word (one or two lines) into the box, in steps of a few milliseconds; `layer` is a
 *  second canvas of the same size to work on. returns the painted area */
export function* paintWord(c: CanvasRenderingContext2D, layer: CanvasRenderingContext2D, lines: string[], paint: TPaint, box: TBox): Generator<undefined, TPainted> {
  const { fill, pop } = PAINTS[paint];
  const h = box.h / lines.length;
  const rows = lines.map((l, i) => layOut(l, { ...box, y: box.y + h * i * 0.92, h: lines.length > 1 ? h * 1.14 : h }));
  for (const [i, lo] of rows.entries()) {
    paintBurst(c, lo, pop, random(hash(lines[i]) + 99));
    yield;
  }
  for (const [i, lo] of rows.entries()) {
    yield* paintLetters(c, layer, lo, fill, random(hash(lines[i]) + 199));
    yield;
  }
  const S = Math.max(...rows.map((r) => r.size));
  return {
    size: S,
    x0: Math.min(...rows.map((r) => r.x0)),
    x1: Math.max(...rows.map((r) => r.x1)),
    y0: Math.min(...rows.map((r) => r.y0)),
    y1: Math.max(...rows.map((r) => r.y1))
  };
}
