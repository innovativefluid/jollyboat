// the strip under the title. lcd: the plasma, 3 px cells, 3 rows, bg → fg by 0.55 + (v − .5)·1.1
// plus dither. water: the glass renderer draws it (a tube of water streaming along); only
// without webgl2 (html.no-gl) is it drawn here, as a flat tube. retro: an old progress bar whose
// blocks march along, eight steps a second. sky: the study's starline, mute dots 6 apart with a
// small warm star running along that lifts the dots it passes. christmas: a glossy gel tube with
// candy-cane stripes sliding along it (the palette's two colours, --xm-cane-a / -b). wanted: a rev
// counter of slanted ticks, yellow up to where the engine turns, red at the end.

import { lcdScheme } from './scheme';
import { css, waterTokens } from './water/tokens';

const CELL = 3;
const ROWS = 3;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export const createStrip = (canvas: HTMLCanvasElement) => {
  const ctx = canvas.getContext('2d')!;
  const cells = document.createElement('canvas');
  const cctx = cells.getContext('2d')!;
  let image: ImageData | null = null;
  let cw = 0;
  let look = '';
  let dpr = 1;
  const start = performance.now();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const lookNow = () => {
    const l = document.documentElement.dataset.look;
    return l === 'water' || l === 'retro' || l === 'sky' || l === 'xmas' || l === 'wanted' ? l : 'lcd';
  };
  const resize = () => {
    look = lookNow();
    if (look !== 'lcd') {
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round((canvas.clientWidth || 300) * dpr);
      canvas.height = Math.round((canvas.clientHeight || 9) * dpr);
      return;
    }
    canvas.width = canvas.clientWidth || 300;
    canvas.height = 7;
    cw = Math.ceil(canvas.width / CELL);
    cells.width = cw;
    cells.height = ROWS;
    image = cctx.createImageData(cw, ROWS);
  };

  const cane = (t: number) => {
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    const r = h / 2;
    const st = getComputedStyle(document.documentElement);
    const a = st.getPropertyValue('--xm-cane-a').trim() || '#d8231a';
    const b = st.getPropertyValue('--xm-cane-b').trim() || '#fff6ea';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0.5, 0.5, w - 1, h - 1, r);
    ctx.clip();
    ctx.fillStyle = b;
    ctx.fillRect(0, 0, w, h);
    // the stripes: leaning bands, 14 px apart, sliding right
    ctx.fillStyle = a;
    const off = (t * 18) % 14;
    for (let x = -14 - h; x < w + 14; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x + off, h);
      ctx.lineTo(x + off + 6, h);
      ctx.lineTo(x + off + 6 + h, 0);
      ctx.lineTo(x + off + h, 0);
      ctx.closePath();
      ctx.fill();
    }
    // the gel: shade below, a gloss band in the top half
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(255,255,255,0)');
    shade.addColorStop(0.55, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    const gloss = ctx.createLinearGradient(0, 0, 0, h / 2);
    gloss.addColorStop(0, 'rgba(255,255,255,0.85)');
    gloss.addColorStop(1, 'rgba(255,255,255,0.15)');
    ctx.fillStyle = gloss;
    ctx.beginPath();
    ctx.roundRect(2, 1, w - 4, h * 0.45, h * 0.25);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(0.5, 0.5, w - 1, h - 1, r);
    ctx.stroke();
  };

  // wanted: ticks 6 px wide, 10 apart, leaning; the needle idles low and now and then goes up
  // through three gears
  const revs = (t: number) => {
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const u = t % 9;
    const idle = 0.17 + 0.012 * Math.sin(t * 23) + 0.02 * Math.sin(t * 2.3);
    let v = idle;
    if (u > 5) {
      const gear = Math.min(2, Math.floor((u - 5) / 1.05));
      const k = (u - 5 - gear * 1.05) / 1.05;
      const top = [0.82, 0.92, 1][gear];
      v = k < 0.9 ? 0.34 + (top - 0.34) * (1 - Math.pow(1 - Math.min(1, k / 0.9), 1.8)) : top - (top - 0.34) * ((k - 0.9) / 0.1);
      if (u > 8.15) v = idle + (1 - idle) * Math.pow(1 - Math.min(1, (u - 8.15) / 0.85), 2);
    }
    if (reduce.matches) v = 0.62;
    const n = Math.floor((w - h * 0.32) / 10);
    for (let i = 0; i < n; i++) {
      const s = i / n;
      ctx.fillStyle = s > v ? 'rgba(246, 236, 210, 0.17)' : s > 0.84 ? '#e8370d' : s > 0.45 ? '#ffd84a' : '#f2b511';
      const x = i * 10;
      const lean = h * 0.32;
      ctx.beginPath();
      ctx.moveTo(x + lean, 0);
      ctx.lineTo(x + lean + 6, 0);
      ctx.lineTo(x + 6, h);
      ctx.lineTo(x, h);
      ctx.closePath();
      ctx.fill();
    }
  };

  const tube = (t: number) => {
    const tk = waterTokens();
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    const r = h / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0.5, 0.5, w - 1, h - 1, r);
    ctx.clip();

    const body = ctx.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, css(tk.liqA));
    body.addColorStop(1, css(tk.liqB));
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, w, h);

    // the flow: lighter swirls drifting right at 34 px/s
    for (let i = 0; i < Math.ceil(w / 46) + 2; i++) {
      const x = ((i * 46 + t * 34) % (w + 46)) - 23;
      const g = ctx.createRadialGradient(x, h * 0.55, 0, x, h * 0.55, 18);
      g.addColorStop(0, css(tk.spark, 0.32));
      g.addColorStop(1, css(tk.spark, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - 18, 0, 36, h);
    }
    // fizz riding along
    ctx.fillStyle = css(tk.spark, 0.8);
    for (let i = 0; i < Math.ceil(w / 30); i++) {
      const sp = 38 + ((i * 17) % 23);
      const x = ((i * 53 + t * sp) % (w + 10)) - 5;
      const y = h * (0.65 - 0.25 * (((x / w) * 3 + i * 0.37) % 1));
      ctx.beginPath();
      ctx.arc(x, y, 0.9 + (i % 3) * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    // gloss on the upper half
    const gloss = ctx.createLinearGradient(0, 0, 0, h * 0.6);
    gloss.addColorStop(0, css(tk.spark, 0.75));
    gloss.addColorStop(1, css(tk.spark, 0));
    ctx.fillStyle = gloss;
    ctx.fillRect(r * 0.6, 1, w - r * 1.2, h * 0.5);
    ctx.restore();

    ctx.strokeStyle = css(tk.edge, Math.min(1, tk.edgeA * 1.4));
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(0.5, 0.5, w - 1, h - 1, r);
    ctx.stroke();
  };

  // retro: blocks 6 px wide with 2 px between, a run of ten marching through a sunken field
  const blocks = (t: number) => {
    const css = getComputedStyle(document.documentElement);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = css.getPropertyValue('--r-field').trim() || '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = css.getPropertyValue('--r-sel').trim() || '#ff4fa3';
    const step = 8;
    const count = Math.ceil(w / step);
    const head = Math.floor(t * 8) % (count + 10);
    for (let i = Math.max(0, head - 10); i < Math.min(count, head); i++) ctx.fillRect(2 + i * step, 2, 6, h - 4);
    // the field is sunken: dark top left, light bottom right
    ctx.fillStyle = css.getPropertyValue('--r-shadow').trim() || '#c77aa6';
    ctx.fillRect(0, 0, w, 1);
    ctx.fillRect(0, 0, 1, h);
    ctx.fillStyle = css.getPropertyValue('--r-light').trim() || '#fff';
    ctx.fillRect(0, h - 1, w, 1);
    ctx.fillRect(w - 1, 0, 1, h);
  };

  // sky: one design pixel is 2 css px; dots every 6 of them, the star 22 pixels a second
  const starline = (t: number) => {
    const css = getComputedStyle(document.documentElement);
    const D = 2;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const mute = css.getPropertyValue('--sk-mute').trim() || '#7078bf';
    const ink = css.getPropertyValue('--sk-ink').trim() || '#f4f1ff';
    const focus = css.getPropertyValue('--sk-focus').trim() || '#ffd35c';
    const n = Math.floor(w / D / 6);
    const y = Math.max(D, Math.round(h / D / 2) * D);
    const span = n * 6;
    const head = reduce.matches ? -99 : ((t * 22) % (span + 40)) - 20;
    for (let i = 0; i <= n; i++) {
      const near = Math.abs(i * 6 - head) < 9;
      ctx.fillStyle = near ? ink : mute;
      ctx.fillRect(i * 6 * D, y - (near && !reduce.matches ? D : 0), D, D);
    }
    if (head > 0 && head < span) {
      const x = Math.round(head) * D;
      ctx.fillStyle = focus;
      ctx.fillRect(x - D, y, D * 3, D);
      ctx.fillRect(x, y - D, D, D * 3);
    }
  };

  const frame = () => {
    const now = lookNow();
    if (now !== look) resize();
    const t = ((performance.now() - start) / 1000) * (reduce.matches ? 0 : 1);

    if (look === 'xmas') {
      cane(t);
      window.setTimeout(() => requestAnimationFrame(frame), 33);
      return;
    }

    if (look === 'wanted') {
      revs(t);
      window.setTimeout(() => requestAnimationFrame(frame), reduce.matches ? 500 : 30);
      return;
    }

    if (look === 'sky') {
      starline(t);
      window.setTimeout(() => requestAnimationFrame(frame), 45);
      return;
    }

    if (look === 'retro') {
      blocks(t);
      window.setTimeout(() => requestAnimationFrame(frame), 125);
      return;
    }

    if (look === 'water') {
      if (document.documentElement.classList.contains('gl')) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        window.setTimeout(() => requestAnimationFrame(frame), 500);
        return;
      }
      tube(t);
      requestAnimationFrame(frame);
      return;
    }
    if (!image) return;
    const tp = t * 0.6;
    const { bg, fg } = lcdScheme();
    const d = image.data;

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < cw; x++) {
        const s = Math.sin(x * 0.085 + tp) + Math.sin(y * 0.11 - 0.7 * tp) + Math.sin(x * 0.06 + y * 0.07 + 0.5 * tp) + Math.sin(x * 0.09 - 0.9 * tp);
        const v = s / 8 + 0.5;
        let m = 0.55 + (v - 0.5) * 1.1 + (BAYER[(y & 3) * 4 + (x & 3)] / 15 - 0.5) * 0.08;
        m = m < 0 ? 0 : m > 1 ? 1 : m;
        const o = (y * cw + x) * 4;
        d[o] = bg[0] + (fg[0] - bg[0]) * m;
        d[o + 1] = bg[1] + (fg[1] - bg[1]) * m;
        d[o + 2] = bg[2] + (fg[2] - bg[2]) * m;
        d[o + 3] = 255;
      }
    }

    cctx.putImageData(image, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cells, 0, 0, cw, ROWS, 0, 0, cw * CELL, ROWS * CELL);
    requestAnimationFrame(frame);
  };

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
};
