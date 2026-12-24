// The jolly boat of the Wanted theme: a toy with a sail, painted from the can that is in use, that
// floats in a puddle under the wall. A small mesh, drawn a few pixels large with smooth edges into
// a texture of its own, once as it is and once upside down; then both are put into the picture of
// the wall, the second broken by the water and only where there is water.

import type { TSpot } from './spots';
import { BOAT_FS, BOAT_VS, FLOAT_FS, RINGS_FS, RINGS_VS, SCREEN_VS } from './shaders';

export type TProgram = { use: () => void; at: (name: string) => WebGLUniformLocation | null };
type TPoint = [number, number, number];
type TView = { x: number; y: number; w: number; h: number };
export type TBoatFrame = {
  spot: TSpot;
  time: number;
  /** the canvas, px */
  w: number;
  h: number;
  view: TView;
  shift: number[];
  pan: number;
  /** pixels a metre has at a distance of one */
  px: number;
  can: [number, number, number];
  /** where the picture goes, and what tells water from land in it */
  target: WebGLFramebuffer;
  wet: WebGLTexture | null;
  noise: WebGLTexture;
  /** sets the camera for a program */
  camera: (p: TProgram) => void;
  bind: (p: TProgram, name: string, unit: number, t: WebGLTexture) => void;
};

const LENGTH = 0.66; // metres
const ROOM = { side: 0.5, up: 0.8, down: 0.1 }; // round the middle of its waterline, metres
const BONE: TPoint = [0.86, 0.78, 0.6];
const DECK: TPoint = [0.36, 0.2, 0.08];
const WOOD: TPoint = [0.16, 0.085, 0.035];

/** x to the bow, y up from the waterline, z to the side; as long as 1. per corner: place, normal,
 *  colour, kind (1: cloth, lets light through; 2: in the can's colour; 3: both) */
const mesh = () => {
  const out: number[] = [];
  const tri = (a: TPoint, b: TPoint, c: TPoint, colour: TPoint, kind = 0) => {
    const [u, v] = [b.map((n, i) => n - a[i]), c.map((n, i) => n - a[i])];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    for (const p of [a, b, c]) out.push(...p, n[0] / l, n[1] / l, n[2] / l, ...colour, kind);
  };
  const quad = (a: TPoint, b: TPoint, c: TPoint, d: TPoint, colour: TPoint, kind = 0) => {
    tri(a, b, c, colour, kind);
    tri(a, c, d, colour, kind);
  };

  // the hull: cuts from the stern to the bow, each from the keel over the bilge to the rail
  const cuts = 12;
  const cut = (i: number): TPoint[] => {
    const s = i / cuts;
    const x = -0.5 + s;
    const beam = 0.17 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, s - 0.3) / 0.7, 2.2)), 0.8) * (0.78 + 0.22 * Math.min(1, s / 0.3));
    const rail = 0.115 + 0.07 * Math.pow(Math.abs(s - 0.38) / 0.62, 2);
    // the bow leans forward, the stern a little back
    const lean = (y: number) => x + (s > 0.6 ? (s - 0.6) * 0.32 * (y - 0.1) * 2.4 : s < 0.1 ? -0.05 * (y - 0.1) : 0);
    return [[lean(-0.09), -0.09, 0], [lean(-0.03), -0.03, beam * 0.72], [lean(rail * 0.62), rail * 0.62, beam * 0.96], [lean(rail), rail, beam]];
  };
  const port = (p: TPoint): TPoint => [p[0], p[1], -p[2]];
  for (let i = 0; i < cuts; i++) {
    const [a, b] = [cut(i), cut(i + 1)];
    for (let k = 0; k < 3; k++) {
      const [colour, kind] = k === 2 ? [BONE, 0] : [BONE, 2];
      quad(a[k], b[k], b[k + 1], a[k + 1], colour, kind);
      quad(port(a[k + 1]), port(b[k + 1]), port(b[k]), port(a[k]), colour, kind);
    }
    const low = (p: TPoint): TPoint => [p[0], p[1] - 0.018, p[2] * 0.9];
    quad(low(a[3]), low(b[3]), port(low(b[3])), port(low(a[3])), DECK);
  }
  const stern = cut(0);
  for (let k = 0; k < 3; k++) quad(stern[k + 1], port(stern[k + 1]), port(stern[k]), stern[k], BONE, k === 2 ? 0 : 2);

  // the mast and the boom
  const pole = (a: TPoint, b: TPoint, r: number) => {
    const along = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
    const round = (p: TPoint, k: number): TPoint => {
      const [c, s] = [Math.cos(k * 1.0472) * r, Math.sin(k * 1.0472) * r];
      return along ? [p[0] + c, p[1], p[2] + s] : [p[0], p[1] + c, p[2] + s];
    };
    for (let k = 0; k < 6; k++) quad(round(a, k), round(a, k + 1), round(b, k + 1), round(b, k), WOOD);
  };
  pole([0.06, 0.08, 0], [0.06, 1.06, 0], 0.013);
  pole([0.05, 0.235, 0], [-0.42, 0.25, 0.1], 0.01);

  // the sails: triangles with a belly, a band across the big one
  const sail = (tack: TPoint, clew: TPoint, head: TPoint, belly: number, band: number) => {
    const [n, m] = [9, 5];
    const at = (u: number, v: number): TPoint => {
      const foot = tack.map((t, i) => t + (clew[i] - t) * u);
      const p = foot.map((f, i) => f + (head[i] - f) * v) as TPoint;
      p[2] += belly * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.02)) * Math.sin(Math.PI * Math.min(1, v * 0.8 + 0.2)) * (1 - v);
      return p;
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i < m; i++)
        quad(at(i / m, j / n), at((i + 1) / m, j / n), at((i + 1) / m, (j + 1) / n), at(i / m, (j + 1) / n), BONE, j === band ? 3 : 1);
  };
  sail([0.045, 0.26, 0], [-0.42, 0.275, 0.1], [0.05, 1.02, 0], 0.11, 2);
  sail([0.47, 0.2, 0], [0.11, 0.23, 0.05], [0.07, 0.86, 0], 0.08, -1);
  // a pennant
  tri([0.06, 1.06, 0], [0.06, 1.0, 0], [-0.1, 1.035, 0.035], BONE, 3);
  return new Float32Array(out);
};

export const createBoat = (gl: WebGL2RenderingContext, program: (vs: string, fs: string) => TProgram, plain: WebGLVertexArrayObject) => {
  const hull = program(BOAT_VS, BOAT_FS);
  const rings = program(RINGS_VS, RINGS_FS);
  const float = program(SCREEN_VS, FLOAT_FS);
  const data = mesh();
  const corners = data.length / 10;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (const [i, size, from] of [[0, 3, 0], [1, 3, 3], [2, 4, 6]]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 40, from * 4);
  }
  gl.bindVertexArray(plain);

  // two cells side by side: the boat, and the boat upside down
  const smooth = gl.createFramebuffer();
  const [colour, depth] = [gl.createRenderbuffer(), gl.createRenderbuffer()];
  const flat = gl.createFramebuffer();
  const picture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, picture);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  let [cellW, cellH] = [0, 0];
  const room = (cw: number, ch: number) => {
    if (cw === cellW && ch === cellH) return;
    [cellW, cellH] = [cw, ch];
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cw * 2, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, flat);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
    gl.bindFramebuffer(gl.FRAMEBUFFER, smooth);
    for (const [buffer, format, place] of [[colour, gl.RGBA8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, cw * 2, ch);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer);
    }
  };

  /** into the wall's picture (`target`) */
  const draw = ({ spot, time: t, w, h, view, shift, pan, px, can, target, wet, noise, camera, bind }: TBoatFrame) => {
    // it drifts to and fro, turns with it and rocks
    const [x0, z0, yaw0] = spot.boat;
    const at: TPoint = [x0 + (spot.x === undefined ? 0.05 : 0.27) * Math.sin(t * 0.09), 0.012 + 0.006 * Math.sin(t * 1.6), z0 + 0.05 * Math.sin(t * 0.13 + 1)];
    const yaw = yaw0 + 0.3 * Math.sin(t * 0.07 + 0.5) + 0.07 * Math.sin(t * 0.31);
    const roll = 0.07 * Math.sin(t * 1.1) + 0.03 * Math.sin(t * 1.9 + 1);
    const pitch = 0.035 * Math.sin(t * 1.45 + 0.7);
    const [cy, sy, cr, sr, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch)];
    // yaw * pitch * roll, by columns
    const turn = [cy * cp, sp, -sy * cp, sy * sr - cy * sp * cr, cp * cr, cy * sr + sy * sp * cr, sy * cr + cy * sp * sr, -cp * sr, cy * cr - sy * sp * sr].map((n) => n * LENGTH);

    // where its waterline is on screen (as in the shaders' place()), px from the bottom left
    const m = spot.camera;
    const [X, Y, W] = [0, 1, 3].map((r) => m[r] * at[0] + m[8 + r] * at[2] + m[12 + r]);
    const near = shift[2] * 2 * (1 / W - 1 / 10.4);
    const sx = X / W - (shift[0] * near) / 2.1 - pan * view.w * 2;
    const middle = [((sx * 0.5 + 0.5 - view.x) / view.w) * w, (1 - (0.5 - (Y / W - shift[1] * near) * 0.5 - view.y) / view.h) * h].map(Math.round);
    // (its cells by the middle of its puddle: they keep their size while it drifts)
    const metre = px / (m[3] * x0 + m[11] * z0 + m[15]);
    const [side, up, down] = [ROOM.side, ROOM.up, ROOM.down].map((n) => Math.ceil(n * metre));
    if (middle[0] < -side || middle[0] > w + side || middle[1] < -up || middle[1] > h + up) return;
    room(side * 2, up + down);

    gl.bindFramebuffer(gl.FRAMEBUFFER, smooth);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, cellW * 2, cellH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(vao);
    camera(hull);
    gl.uniform3fv(hull.at('uAt'), at);
    gl.uniformMatrix3fv(hull.at('uTurn'), false, turn);
    gl.uniform3fv(hull.at('uCan'), can);
    gl.uniform1f(hull.at('uFar'), W);
    for (const i of [0, 1]) {
      gl.scissor(i * cellW, 0, cellW, cellH);
      gl.viewport(i * cellW - (middle[0] - side), -(middle[1] - (i ? up : down)), w, h);
      gl.uniform1f(hull.at('uUp'), i ? -1 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, corners);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(plain);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, smooth);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat);
    gl.blitFramebuffer(0, 0, cellW * 2, cellH, 0, 0, cellW * 2, cellH, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // the rings it makes
    const water = (p: TProgram) => {
      if (wet) bind(p, 'uPaint', 0, wet);
      gl.uniform1f(p.at('uHasWall'), wet ? 1 : 0);
      gl.uniform4f(p.at('uView'), view.x + pan * view.w, view.y, view.w, view.h);
      gl.uniform2f(p.at('uSize'), w, h);
    };
    gl.viewport(0, 0, w, h);
    camera(rings);
    water(rings);
    gl.uniform4f(rings.at('uView'), view.x, view.y, view.w, view.h);
    gl.uniform3f(rings.at('uAt'), at[0], 0, at[2]);
    gl.uniform2f(rings.at('uYaw'), cy, sy);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // and it, over its reflection
    gl.viewport(middle[0] - side, middle[1] - up, cellW, up * 2);
    camera(float);
    water(float);
    bind(float, 'uBoat', 1, picture);
    bind(float, 'uNoise', 6, noise);
    gl.uniform4f(float.at('uCell'), cellW, cellH, middle[0] - side, middle[1]);
    gl.uniform2f(float.at('uRoom'), up, down);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, w, h);
  };
  return { draw };
};
