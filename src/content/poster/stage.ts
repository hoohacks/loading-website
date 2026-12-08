/*
 * The poster in the hero: a sheet of wheatpasted paper simulated as a grid of
 * points (Verlet), drawn with WebGL. Grab it and it peels off the wall where
 * the paste is weak and rips where the paste holds. Ripping it down shows the
 * page underneath, which holds the sign-up form.
 *
 * Layers, back to front: the LED wall, the poster's contact shadow, the page
 * underneath (DOM), the paper (WebGL), and paper bits thrown off by rips.
 */
import { grainURL, paintShadow, posterArt, type Box } from './art';
import { LedWaves } from './led-waves';
import { rng } from './rng';
import { PaperSound } from './sound';

export interface PosterElements {
  hero: HTMLElement;
  wall: HTMLCanvasElement;
  shadow: HTMLCanvasElement;
  under: HTMLElement;
  year: HTMLElement;
  cloth: HTMLCanvasElement;
  fx: HTMLCanvasElement;
  zone: HTMLElement;
  bubble: HTMLElement;
  hint: HTMLElement;
  email: HTMLInputElement;
}

export interface PosterHandle {
  drop: () => void;
  setMuted: (muted: boolean) => void;
  destroy: () => void;
}

interface Pt {
  x: number;
  y: number;
  px: number;
  py: number;
  rx: number;
  ry: number;
  glue: boolean;
  held: boolean;
  gs: number;
  u: number;
  v: number;
}

interface Link {
  a: number;
  b: number;
  r: number;
  t: number;
  on: boolean;
}

interface Bend {
  a: number;
  c: number;
  l1: Link;
  l2: Link;
  r: number;
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  c: string;
}

interface Grab {
  set: { i: number; ox: number; oy: number }[];
  x: number;
  y: number;
  id: number;
}

const BIT_COL = ['#5b1cff', '#5b1cff', '#efe9ff', '#efe9ff', '#e879f9', '#4f46e5'];
const edgeKey = (a: number, b: number): number => (a < b ? a * 1e6 + b : b * 1e6 + a);

const VS = `attribute vec2 aPos; attribute vec2 aUV; attribute vec2 aShade; uniform vec2 uRes;
  varying vec2 vUV; varying vec2 vShade;
  void main(){ vUV = aUV; vShade = aShade; vec2 p = aPos / uRes * 2.0 - 1.0; gl_Position = vec4(p.x, -p.y, 0.0, 1.0); }`;

// uMode: 0 paper, 1 shadow of lifted paper, 2 white fibre along a tear.
// The printed side is the back face here, because the y axis is flipped.
const FS = `precision highp float; uniform sampler2D uTex; uniform float uMode; uniform float uTime;
  uniform float uGlitch; uniform vec2 uLight;
  varying vec2 vUV; varying vec2 vShade;
  float h(float n){ return fract(sin(n * 91.345) * 47453.21); }
  void main(){
    if (uMode > 1.5) { gl_FragColor = vec4(0.95, 0.93, 1.0, 1.0); return; }
    if (uMode > 0.5) { gl_FragColor = vec4(0.01, 0.0, 0.04, 0.55 * vShade.y); return; }
    vec3 col;
    if (!gl_FrontFacing) {
      float band = floor(vUV.y * 46.0) + floor(uTime * 20.0) * 7.0;
      float on = step(0.7, h(band)) * uGlitch;
      float off = (h(band + 3.1) - 0.5) * 0.07 * on;
      col.r = texture2D(uTex, vUV + vec2(off, 0.0)).r;
      col.g = texture2D(uTex, vUV + vec2(off * 0.3, 0.0)).g;
      col.b = texture2D(uTex, vUV - vec2(off, 0.0)).b;
      vec2 dl = (vUV - uLight) * vec2(1.6, 1.0);
      col += vec3(0.9, 0.88, 1.0) * 0.06 * exp(-dot(dl, dl) * 7.0);
    } else {
      vec3 t = texture2D(uTex, vec2(1.0 - vUV.x, vUV.y)).rgb;
      col = mix(vec3(0.87, 0.84, 0.96), t, 0.1);
    }
    col *= 1.0 - vShade.x * 0.5;
    col += (vShade.y - 0.3) * 0.13;
    gl_FragColor = vec4(col, 1.0);
  }`;

export function mountPoster(
  els: PosterElements,
  assets: { logo: HTMLImageElement; owl: HTMLImageElement },
): PosterHandle {
  const { hero, under, cloth, zone, bubble, hint } = els;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = cloth.getContext('webgl', { antialias: true, premultipliedAlpha: false });
  const fx = els.fx.getContext('2d');
  const shadowG = els.shadow.getContext('2d');
  const wall = new LedWaves(els.wall);
  const sound = new PaperSound();

  under.style.backgroundImage = grainURL(1400, 7);

  /* ----------------------------------------------------------- layout */
  let W = 0;
  let H = 0;
  let dpr = 1;
  let mobile = false;
  let box: Box = { x: 0, y: 0, w: 0, h: 0 };

  function measure(): void {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = hero.clientWidth;
    H = hero.clientHeight;
    mobile = W < 600;
    // the nav bar floats over the top of the hero; the hint and mute button sit along the bottom
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const top = 4 * rem + 10;
    const bottom = mobile ? 64 : 76;
    const side = mobile ? 24 : Math.max(48, W * 0.1);
    const aw = Math.min(W - side * 2, 1100);
    const ah = Math.max(120, H - top - bottom);
    // a poster keeps a poster's proportions: no wider than 3:2, no taller than 2:3
    let w = aw;
    let h = ah;
    if (w / h > 1.5) w = h * 1.5;
    if (w / h < 0.66) h = w / 0.66;
    box = {
      x: Math.round((W - w) / 2),
      y: Math.round(top + (ah - h) / 2),
      w: Math.round(w),
      h: Math.round(h),
    };
    for (const el of [under, zone]) {
      Object.assign(el.style, {
        left: `${box.x}px`,
        top: `${box.y}px`,
        width: `${box.w}px`,
        height: `${box.h}px`,
      });
    }
    for (const c of [cloth, els.wall, els.fx, els.shadow]) {
      c.width = W * dpr;
      c.height = H * dpr;
    }
    fitYear();
    if (shadowG) {
      shadowG.setTransform(dpr, 0, 0, dpr, 0, 0);
      shadowG.clearRect(0, 0, W, H);
      if (pts) paintShadow(shadowG, box, mobile);
    }
    const f = Math.min(box.w, box.h) * 0.13;
    Object.assign(bubble.style, {
      right: `${Math.round(W - box.x - box.w + f * 0.55)}px`,
      top: `${Math.round(box.y + f + 22)}px`,
    });
    wall.resize(W, H, dpr, mobile);
    if (reduce) wall.frame(4000, null);
  }

  // the big 2027 fills the width of the page under the poster, then gives back only as much height as the copy below needs
  function fitYear(): void {
    const y = els.year;
    y.style.fontSize = '100px';
    const range = document.createRange();
    range.selectNodeContents(y);
    const tw = range.getBoundingClientRect().width;
    const cs = getComputedStyle(under);
    const cw = under.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let px = tw > 0 ? (100 * cw * 0.98) / tw : 100;
    for (let i = 0; i < 5; i++) {
      y.style.fontSize = `${px}px`;
      const over = under.scrollHeight - under.clientHeight;
      if (over <= 0 || px <= 40) break;
      // the year's box is 0.74em tall once its margins are counted
      px = Math.max(40, px - over / 0.74 - 1);
    }
  }
  const onFonts = (): void => {
    if (alive) fitYear();
  };

  /* -------------------------------------------------------- paper sim */
  let COLS = 0;
  let ROWS = 0;
  let sp = 15;
  let pts: Pt[] | null = null;
  let links: Link[] = [];
  let bends: Bend[] = [];
  let deg = new Uint8Array(0);
  let foldN = -1;
  let shade = new Float32Array(0);
  let shadowPos = new Float32Array(0);
  let posArr = new Float32Array(0);
  let acc = new Float32Array(0);
  let cnt = new Uint8Array(0);
  let rimArr = new Float32Array(0);
  let rimEdges = new Uint32Array(0);
  let rimW = new Float32Array(0);
  let idx = new Uint32Array(0);
  let flatCount = 0;
  let triCount = 0;
  let dirty = true;
  let grab: Grab | null = null;

  function build(): void {
    sp = mobile ? 13 : 15;
    COLS = Math.round(box.w / sp);
    ROWS = Math.round(box.h / sp);
    const sx = box.w / COLS;
    const sy = box.h / ROWS;
    const r = rng(11);
    // patches where the paste went on thick: there the paper rips before it lets go
    const patches: { x: number; y: number; rad: number }[] = [];
    const nP = Math.max(3, Math.round((box.w * box.h) / 80000));
    for (let k = 0; k < nP; k++)
      patches.push({ x: box.x + r() * box.w, y: box.y + r() * box.h, rad: sp * (1.2 + r() * 2) });
    const next: Pt[] = [];
    for (let j = 0; j <= ROWS; j++)
      for (let i = 0; i <= COLS; i++) {
        const x = box.x + i * sx;
        const y = box.y + j * sy;
        let gs = 1;
        for (const p of patches) if (Math.hypot(x - p.x, y - p.y) < p.rad) gs = 3;
        next.push({ x, y, px: x, py: y, rx: x, ry: y, glue: true, held: false, gs, u: i / COLS, v: j / ROWS });
      }
    const id = (i: number, j: number): number => j * (COLS + 1) + i;
    links = [];
    const HL: Link[] = [];
    const VL: Link[] = [];
    for (let j = 0; j <= ROWS; j++)
      for (let i = 0; i <= COLS; i++) {
        if (i < COLS) {
          const l = { a: id(i, j), b: id(i + 1, j), r: sx, t: sx * (2.9 + r()), on: true };
          links.push(l);
          HL[id(i, j)] = l;
        }
        if (j < ROWS) {
          const l = { a: id(i, j), b: id(i, j + 1), r: sy, t: sy * (2.9 + r()), on: true };
          links.push(l);
          VL[id(i, j)] = l;
        }
      }
    // paper resists folding more than cloth: weak links across two cells push back when squeezed
    bends = [];
    for (let j = 0; j <= ROWS; j++)
      for (let i = 0; i <= COLS; i++) {
        if (i < COLS - 1)
          bends.push({ a: id(i, j), c: id(i + 2, j), l1: HL[id(i, j)], l2: HL[id(i + 1, j)], r: sx * 2 });
        if (j < ROWS - 1)
          bends.push({ a: id(i, j), c: id(i, j + 2), l1: VL[id(i, j)], l2: VL[id(i, j + 1)], r: sy * 2 });
      }
    // the top right corner has come loose and folded forward, showing the back of the paper.
    // Folding in grid steps keeps every link at its rest length, so the fold is clean.
    const n = (foldN = Math.max(2, Math.round(Math.min(COLS, ROWS) * 0.13)));
    const right = box.x + box.w;
    for (let j = 0; j <= ROWS; j++)
      for (let i = 0; i <= COLS; i++) {
        const xi = COLS - i;
        if (xi + j >= n) continue;
        const p = next[id(i, j)];
        p.x = p.px = right - (n - j) * sx + 0.3;
        p.y = p.py = box.y + (n - xi) * sy + 0.3;
        p.glue = false;
      }
    pts = next;
    deg = new Uint8Array(next.length);
    shade = new Float32Array(next.length * 2);
    shadowPos = new Float32Array(next.length * 2);
    posArr = new Float32Array(next.length * 2);
    acc = new Float32Array(next.length);
    cnt = new Uint8Array(next.length);
    dirty = true;
  }

  function rebuildIndex(): void {
    if (!pts) return;
    const P = pts;
    const on = new Set<number>();
    deg.fill(0);
    for (const l of links)
      if (l.on) {
        on.add(edgeKey(l.a, l.b));
        deg[l.a]++;
        deg[l.b]++;
      }
    // flat paper first, then anything lifted, so a fold or a peeled flap lies on top
    const out: number[] = [];
    const loose: number[] = [];
    const uses = new Map<number, number>();
    const id = (i: number, j: number): number => j * (COLS + 1) + i;
    const tri = (a: number, b: number, c: number): void => {
      (P[a].glue && P[b].glue && P[c].glue ? out : loose).push(a, b, c);
    };
    const use = (a: number, b: number): void => {
      const k = edgeKey(a, b);
      uses.set(k, (uses.get(k) ?? 0) + 1);
    };
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        const a = id(i, j);
        const b = id(i + 1, j);
        const c = id(i, j + 1);
        const d = id(i + 1, j + 1);
        if (COLS - i + j === foldN) {
          // cells on the fold line split along the fold, so the crease is straight
          if (on.has(edgeKey(a, b)) && on.has(edgeKey(b, d))) {
            tri(a, b, d);
            use(a, b);
            use(b, d);
            use(d, a);
          }
          if (on.has(edgeKey(a, c)) && on.has(edgeKey(c, d))) {
            tri(a, d, c);
            use(a, d);
            use(d, c);
            use(c, a);
          }
          continue;
        }
        if (on.has(edgeKey(a, b)) && on.has(edgeKey(a, c))) {
          tri(a, b, c);
          use(a, b);
          use(b, c);
          use(c, a);
        }
        if (on.has(edgeKey(b, d)) && on.has(edgeKey(c, d))) {
          tri(b, d, c);
          use(b, d);
          use(d, c);
          use(c, b);
        }
      }
    flatCount = out.length;
    for (const v of loose) out.push(v);
    idx = new Uint32Array(out);
    triCount = out.length;
    // torn edges: used by one triangle and not part of the poster's own border
    const N = COLS + 1;
    const edges: number[] = [];
    const widths: number[] = [];
    for (const [k, n] of uses) {
      if (n !== 1) continue;
      const a = Math.floor(k / 1e6);
      const b = k % 1e6;
      const ai = a % N;
      const aj = Math.floor(a / N);
      const bi = b % N;
      const bj = Math.floor(b / N);
      if ((ai === 0 && bi === 0) || (ai === COLS && bi === COLS) || (aj === 0 && bj === 0) || (aj === ROWS && bj === ROWS))
        continue;
      edges.push(a, b);
      widths.push(1.3 + (((a * 7919 + b * 104729) % 1000) / 1000) * 2.4);
    }
    rimEdges = new Uint32Array(edges);
    rimW = new Float32Array(widths);
    if (rimArr.length < widths.length * 12) rimArr = new Float32Array(widths.length * 12 + 1200);
    dirty = false;
  }

  // the air the pointer pushes around; x is -999 while the pointer is away
  const air = { x: -999, y: -999, vx: 0, vy: 0 };
  const pointerOn = (): boolean => air.x > -900;
  const breaks: number[] = [];
  let peels = 0;

  function step(t: number): void {
    if (!pts) return;
    const P = pts;
    const G = 0.22;
    const wind = Math.sin(t * 0.0009) * 0.035 + Math.sin(t * 0.0023 + 1) * 0.018;
    for (const p of P) {
      if (p.glue || p.held) continue;
      const vx = (p.x - p.px) * 0.985;
      const vy = (p.y - p.py) * 0.985;
      p.px = p.x;
      p.py = p.y;
      let ax = wind * (0.6 + Math.sin(p.v * 7 + t * 0.003) * 0.4);
      let ay = G;
      const dx = p.x - air.x;
      const dy = p.y - air.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 25600) {
        const f = (1 - Math.sqrt(d2) / 160) * 0.06;
        ax += air.vx * f;
        ay += air.vy * f;
      }
      p.x += vx + ax;
      p.y += vy + ay;
    }
    air.vx *= 0.8;
    air.vy *= 0.8;
    // the hand holds a small patch, not a single thread, and moves it a little at a time
    if (grab)
      for (const h of grab.set) {
        const p = P[h.i];
        p.glue = false;
        const tx = grab.x + h.ox;
        const ty = grab.y + h.oy;
        const dx = tx - p.x;
        const dy = ty - p.y;
        const d = Math.hypot(dx, dy);
        const ox = p.x;
        const oy = p.y;
        if (d > sp) {
          p.x += (dx / d) * sp;
          p.y += (dy / d) * sp;
        } else {
          p.x = tx;
          p.y = ty;
        }
        // keeps the hand's speed, so a released scrap flies
        p.px = ox;
        p.py = oy;
      }
    const peel = sp * 0.18;
    for (let it = 0; it < 8; it++) {
      for (const l of links) {
        if (!l.on) continue;
        const A = P[l.a];
        const B = P[l.b];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        if (d > l.t) {
          l.on = false;
          dirty = true;
          if (breaks.length < 60) breaks.push((A.x + B.x) / 2, (A.y + B.y) / 2);
          continue;
        }
        const stretch = d - l.r;
        if (stretch > peel) {
          if (A.glue && !B.glue && stretch > peel * A.gs) {
            A.glue = false;
            A.px = A.x;
            A.py = A.y;
            peels++;
          } else if (B.glue && !A.glue && stretch > peel * B.gs) {
            B.glue = false;
            B.px = B.x;
            B.py = B.y;
            peels++;
          }
        }
        const wa = A.glue || A.held ? 0 : 1;
        const wb = B.glue || B.held ? 0 : 1;
        if (!wa && !wb) continue;
        const k = stretch / d / (wa + wb);
        A.x += dx * k * wa;
        A.y += dy * k * wa;
        B.x -= dx * k * wb;
        B.y -= dy * k * wb;
      }
      if (it % 2) continue;
      for (const b of bends) {
        if (!b.l1.on || !b.l2.on) continue;
        const A = P[b.a];
        const C = P[b.c];
        const wa = A.glue || A.held ? 0 : 1;
        const wc = C.glue || C.held ? 0 : 1;
        if (!wa && !wc) continue;
        const dx = C.x - A.x;
        const dy = C.y - A.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        if (d >= b.r) continue;
        const k = ((d - b.r) / d / (wa + wc)) * 0.15;
        A.x += dx * k * wa;
        A.y += dy * k * wa;
        C.x -= dx * k * wc;
        C.y -= dy * k * wc;
      }
    }
  }

  // creases darken where the paper is squeezed; lifted paper catches more light and throws a shadow
  function computeShade(): number {
    if (!pts) return 0;
    const P = pts;
    acc.fill(0);
    cnt.fill(0);
    for (const l of links) {
      if (!l.on) continue;
      const A = P[l.a];
      const B = P[l.b];
      const q = Math.hypot(B.x - A.x, B.y - A.y) / l.r;
      acc[l.a] += q;
      acc[l.b] += q;
      cnt[l.a]++;
      cnt[l.b]++;
    }
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      let crease = 0;
      let lift = 0;
      if (!p.glue) {
        const q = cnt[i] ? acc[i] / cnt[i] : 1;
        crease = Math.max(0, Math.min(1, (1 - q) * 5));
        lift = Math.min(1, 0.3 + Math.hypot(p.x - p.rx, p.y - p.ry) / (sp * 3));
      }
      shade[i * 2] = crease;
      shade[i * 2 + 1] = lift;
      posArr[i * 2] = p.x;
      posArr[i * 2 + 1] = p.y;
      shadowPos[i * 2] = p.x + lift * 9;
      shadowPos[i * 2 + 1] = p.y + lift * 15;
    }
    let n = 0;
    for (let e = 0; e < rimW.length; e++) {
      const A = P[rimEdges[e * 2]];
      const B = P[rimEdges[e * 2 + 1]];
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const len = Math.hypot(dx, dy) || 1;
      const w = rimW[e];
      const nx = (-dy / len) * w;
      const ny = (dx / len) * w;
      rimArr.set(
        [A.x + nx, A.y + ny, A.x - nx, A.y - ny, B.x + nx, B.y + ny, A.x - nx, A.y - ny, B.x - nx, B.y - ny, B.x + nx, B.y + ny],
        n,
      );
      n += 12;
    }
    return n / 2;
  }

  /* --------------------------------------------------------------- GL */
  interface GLState {
    loc: Record<string, WebGLUniformLocation | number | null>;
    buf: Record<'pos' | 'uv' | 'shade' | 'shadow' | 'rim' | 'idx', WebGLBuffer | null>;
    tex: WebGLTexture | null;
  }
  let G: GLState | null = null;
  let glitch = 0;
  const sheen = { x: 0.5, y: 0.35 };

  function initGL(g: WebGLRenderingContext): GLState | null {
    const sh = (type: number, src: string): WebGLShader | null => {
      const o = g.createShader(type);
      if (!o) return null;
      g.shaderSource(o, src);
      g.compileShader(o);
      return g.getShaderParameter(o, g.COMPILE_STATUS) ? o : null;
    };
    const vs = sh(g.VERTEX_SHADER, VS);
    const fs = sh(g.FRAGMENT_SHADER, FS);
    const prog = g.createProgram();
    if (!vs || !fs || !prog || !g.getExtension('OES_element_index_uint')) return null;
    g.attachShader(prog, vs);
    g.attachShader(prog, fs);
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) return null;
    g.useProgram(prog);
    const loc: GLState['loc'] = {};
    for (const n of ['aPos', 'aUV', 'aShade']) loc[n] = g.getAttribLocation(prog, n);
    for (const n of ['uRes', 'uTex', 'uMode', 'uTime', 'uGlitch', 'uLight']) loc[n] = g.getUniformLocation(prog, n);
    g.enable(g.BLEND);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    return {
      loc,
      buf: {
        pos: g.createBuffer(),
        uv: g.createBuffer(),
        shade: g.createBuffer(),
        shadow: g.createBuffer(),
        rim: g.createBuffer(),
        idx: g.createBuffer(),
      },
      tex: g.createTexture(),
    };
  }

  function upload(): void {
    if (!gl || !G || !pts) return;
    gl.bindTexture(gl.TEXTURE_2D, G.tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      posterArt(box.w, box.h, Math.min(2, dpr), assets.logo, assets.owl),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const uv = new Float32Array(pts.length * 2);
    pts.forEach((p, i) => {
      uv[i * 2] = p.u;
      uv[i * 2 + 1] = p.v;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, G.buf.uv);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
  }

  function draw(t: number): void {
    if (!gl || !G || !pts) return;
    const { loc, buf } = G;
    const attr = (name: string, b: WebGLBuffer | null, data?: Float32Array): void => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      const l = loc[name] as number;
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    };
    const u = (name: string): WebGLUniformLocation | null => loc[name] as WebGLUniformLocation | null;
    if (dirty) {
      rebuildIndex();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.DYNAMIC_DRAW);
    }
    const rimVerts = computeShade();
    gl.viewport(0, 0, cloth.width, cloth.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u('uRes'), W, H);
    gl.uniform1f(u('uTime'), t / 1000);
    gl.uniform1f(u('uGlitch'), glitch);
    // a soft sheen drifts across the print on its own and eases toward the pointer
    const tx = pointerOn() ? (air.x - box.x) / box.w : 0.5 + 0.35 * Math.sin(t * 0.00023);
    const ty = pointerOn() ? (air.y - box.y) / box.h : 0.35 + 0.25 * Math.sin(t * 0.00017 + 1);
    sheen.x += (tx - sheen.x) * 0.06;
    sheen.y += (ty - sheen.y) * 0.06;
    gl.uniform2f(u('uLight'), sheen.x, sheen.y);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx);
    const looseCount = triCount - flatCount;
    // 1. paper still pasted flat
    attr('aPos', buf.pos, posArr);
    attr('aUV', buf.uv);
    attr('aShade', buf.shade, shade);
    gl.uniform1f(u('uMode'), 0);
    gl.drawElements(gl.TRIANGLES, flatCount, gl.UNSIGNED_INT, 0);
    // 2. shadow of lifted paper, on the wall and on the flat paper
    if (looseCount) {
      attr('aPos', buf.shadow, shadowPos);
      gl.uniform1f(u('uMode'), 1);
      gl.drawElements(gl.TRIANGLES, looseCount, gl.UNSIGNED_INT, flatCount * 4);
    }
    // 3. white fibre along torn edges
    if (rimVerts) {
      attr('aPos', buf.rim, rimArr.subarray(0, rimVerts * 2));
      gl.disableVertexAttribArray(loc.aUV as number);
      gl.disableVertexAttribArray(loc.aShade as number);
      gl.vertexAttrib2f(loc.aUV as number, 0, 0);
      gl.vertexAttrib2f(loc.aShade as number, 0, 0);
      gl.uniform1f(u('uMode'), 2);
      gl.drawArrays(gl.TRIANGLES, 0, rimVerts);
    }
    // 4. lifted paper on top
    if (looseCount) {
      attr('aPos', buf.pos);
      attr('aUV', buf.uv);
      attr('aShade', buf.shade);
      gl.uniform1f(u('uMode'), 0);
      gl.drawElements(gl.TRIANGLES, looseCount, gl.UNSIGNED_INT, flatCount * 4);
    }
  }

  /* -------------------------------------------------------- paper bits */
  const bits: Bit[] = [];
  let fxClear = true;
  function spawnBits(x: number, y: number, n: number): void {
    for (let k = 0; k < n && bits.length < 420; k++)
      bits.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 3.2,
        vy: -Math.random() * 2.6 - 0.4,
        life: 1,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.4,
        w: 1.5 + Math.random() * 3.5,
        h: 1 + Math.random() * 2,
        c: BIT_COL[Math.floor(Math.random() * BIT_COL.length)],
      });
  }
  function drawBits(): void {
    if (!fx) return;
    const c = els.fx;
    if (!bits.length) {
      if (!fxClear) {
        fx.setTransform(1, 0, 0, 1, 0, 0);
        fx.clearRect(0, 0, c.width, c.height);
        fxClear = true;
      }
      return;
    }
    fx.setTransform(1, 0, 0, 1, 0, 0);
    fx.clearRect(0, 0, c.width, c.height);
    fxClear = false;
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.vy += 0.12;
      b.vx *= 0.97;
      b.vy *= 0.985;
      b.x += b.vx + Math.sin(b.life * 14 + b.rot) * 0.35;
      b.y += b.vy;
      b.rot += b.vr;
      b.life -= 0.011;
      if (b.life <= 0 || b.y > H + 20) {
        bits.splice(i, 1);
        continue;
      }
      // the flip term squashes each bit as it tumbles
      const co = Math.cos(b.rot);
      const si = Math.sin(b.rot);
      const flip = Math.abs(Math.cos(b.life * 9));
      fx.setTransform(dpr * co, dpr * si, -dpr * si * flip, dpr * co * flip, b.x * dpr, b.y * dpr);
      fx.globalAlpha = Math.min(1, b.life * 1.6);
      fx.fillStyle = b.c;
      fx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    }
    fx.globalAlpha = 1;
  }

  /* ----------------------------------------------------------- pointer */
  function heroPoint(e: PointerEvent | MouseEvent): { x: number; y: number } {
    const r = hero.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function nearest(x: number, y: number, reach: number): number {
    if (!pts) return -1;
    let best = -1;
    let bd = reach;
    for (let i = 0; i < pts.length; i++) {
      if (!deg[i]) continue;
      const d = Math.hypot(pts[i].x - x, pts[i].y - y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  const quiet = (): void => {
    hint.classList.add('is-gone');
    bubble.classList.add('is-gone');
  };

  function onDown(e: PointerEvent): void {
    if (!pts || grab || (e.target as Element).closest('a, button, input, label')) return;
    const { x, y } = heroPoint(e);
    const i = nearest(x, y, sp * 1.1);
    if (i < 0) return;
    e.preventDefault();
    sound.wake();
    const set: Grab['set'] = [];
    const c = pts[i];
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k];
      if (deg[k] && Math.hypot(p.x - c.x, p.y - c.y) < sp * 1.6) {
        p.held = true;
        set.push({ i: k, ox: p.x - x, oy: p.y - y });
      }
    }
    grab = { set, x, y, id: e.pointerId };
    try {
      hero.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer may already be gone */
    }
    hero.classList.add('is-grabbing');
    quiet();
  }

  let hoverQueued = false;
  let lastMove: { x: number; y: number; t: number } | null = null;
  function onMove(e: PointerEvent): void {
    const p = heroPoint(e);
    const now = performance.now();
    if (lastMove) {
      const dt = Math.max(8, now - lastMove.t);
      air.vx = ((p.x - lastMove.x) / dt) * 16;
      air.vy = ((p.y - lastMove.y) / dt) * 16;
    }
    air.x = p.x;
    air.y = p.y;
    lastMove = { x: p.x, y: p.y, t: now };
    if (grab) {
      if (e.pointerId === grab.id) {
        grab.x = p.x;
        grab.y = p.y;
      }
      return;
    }
    if (e.pointerType === 'mouse' && pts && !hoverQueued) {
      hoverQueued = true;
      requestAnimationFrame(() => {
        hoverQueued = false;
        hero.classList.toggle('can-grab', nearest(p.x, p.y, sp) >= 0);
      });
    }
  }
  function onUp(e: PointerEvent): void {
    if (!grab || !pts || e.pointerId !== grab.id) return;
    for (const h of grab.set) pts[h.i].held = false;
    grab = null;
    hero.classList.remove('is-grabbing');
  }
  function onLeave(): void {
    air.x = air.y = -999;
  }
  // The grab zone stops touch scrolling over the poster. Where it covers the
  // page underneath, a tap that misses the paper passes through to what is below.
  function onZoneClick(e: MouseEvent): void {
    const { x, y } = heroPoint(e);
    if (nearest(x, y, sp * 1.1) >= 0) return;
    zone.style.pointerEvents = 'none';
    const below = document.elementFromPoint(e.clientX, e.clientY);
    zone.style.pointerEvents = '';
    if (below instanceof HTMLElement && below !== zone) {
      below.focus();
      if (below.matches('button, a')) below.click();
    }
  }

  /** Lets go of all the paste at once, so the whole poster drops, then puts the cursor in the email field. */
  function drop(): void {
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    sound.wake();
    quiet();
    if (pts && !reduce) {
      for (const p of pts)
        if (p.glue) {
          p.glue = false;
          p.px = p.x + (Math.random() - 0.5) * 2;
          p.py = p.y + 1;
        }
      glitch = 1;
      for (let k = 0; k < 14; k++) sound.grain(500 + Math.random() * 1400, 0.12, 0.08, k * 0.03);
    } else {
      pts = null;
      gl?.clear(gl.COLOR_BUFFER_BIT);
      settle();
    }
    window.setTimeout(() => els.email.focus({ preventScroll: true }), reduce ? 0 : 650);
  }

  /* -------------------------------------------------------------- loop */
  // once the poster has fallen away, the hero behaves like an ordinary page again
  function settle(): void {
    hero.classList.remove('is-live');
    zone.style.display = 'none';
    shadowG?.clearRect(0, 0, W, H);
  }
  function settleState(): void {
    if (!pts) return;
    let visible = 0;
    for (const p of pts) if (p.y < H + 40) visible++;
    if (visible < pts.length * 0.15) settle();
  }

  let raf = 0;
  let onScreen = true;
  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
  });
  seen.observe(hero);
  let frameN = 0;
  let lastBuzz = 0;
  let reorder = false;
  let simT = 0;
  let acc60 = 0;
  let lastT = 0;
  function loop(t: number): void {
    // nothing runs while the hero is scrolled out of view
    if (!onScreen) {
      lastT = 0;
      raf = requestAnimationFrame(loop);
      return;
    }
    if (W && !reduce) wall.frame(t, pointerOn() ? air : null);
    if (pts) {
      breaks.length = 0;
      peels = 0;
      // fixed 60 steps a second, so a 120 Hz screen does not run the paper at double speed
      acc60 = Math.min(acc60 + (lastT ? t - lastT : 16.7), 50);
      lastT = t;
      while (acc60 >= 16.6) {
        if (!reduce) step(simT);
        simT += 16.7;
        acc60 -= 16.7;
      }
      const nb = breaks.length / 2;
      if (nb) {
        glitch = Math.min(1, glitch + nb * 0.06);
        wall.hit(breaks[0], breaks[1]);
        for (let k = 0; k < breaks.length && k < 16; k += 2)
          spawnBits(breaks[k], breaks[k + 1], Math.random() < 0.5 ? 2 : 1);
        if (frameN % 2 === 0)
          sound.grain(1600 + Math.random() * 2800, Math.min(0.4, 0.06 + nb * 0.035), 0.05 + Math.random() * 0.07);
        if (nb > 2 && t - lastBuzz > 70 && 'vibrate' in navigator) {
          navigator.vibrate(6);
          lastBuzz = t;
        }
      }
      if (peels) reorder = true;
      if (reorder && frameN % 4 === 0) {
        dirty = true;
        reorder = false;
      }
      if (peels && frameN % 3 === 0)
        sound.grain(500 + Math.random() * 700, Math.min(0.14, 0.03 + peels * 0.012), 0.05);
      glitch *= 0.9;
      draw(t);
      drawBits();
      if (++frameN % 30 === 0) settleState();
    }
    raf = requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------- start */
  let alive = true;
  let resizeTimer = 0;
  let lastW = innerWidth;
  function onResize(): void {
    if (innerWidth === lastW) return; // ignore phone toolbar height changes
    lastW = innerWidth;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const keep = pts?.some((p) => p.glue) ?? false;
      if (!keep) pts = null;
      measure();
      if (keep) {
        build();
        measure();
        upload();
      } else settle();
    }, 150);
  }

  // with reduced motion, or without WebGL, there is no poster: just the page it would have covered
  G = gl && !reduce ? initGL(gl) : null;
  if (!G) {
    // hidden rather than removed: React owns these nodes
    for (const el of [cloth, hint, bubble]) el.style.display = 'none';
    settle();
  }
  const decode = (img: HTMLImageElement): Promise<void> => img.decode().catch(() => undefined);
  // fonts.ready can settle before the Anybody file is even requested, so ask for it by name
  const anybody = document.fonts.load("900 100px 'Anybody'", '2027').catch(() => undefined);
  document.fonts.addEventListener('loadingdone', onFonts);
  // a slow font never holds the page up: it refits when the font lands
  const fonts = Promise.race([Promise.all([anybody, document.fonts.ready]), new Promise((r) => setTimeout(r, 2500))]);
  void Promise.all([fonts, decode(assets.logo), decode(assets.owl)]).then(() => {
    if (!alive) return;
    measure();
    if (G) {
      build();
      measure(); // again, now that there is a poster to cast the shadow
      upload();
      hero.classList.add('is-live');
    }
    raf = requestAnimationFrame(loop);
  });

  hero.addEventListener('pointerdown', onDown);
  hero.addEventListener('pointermove', onMove);
  hero.addEventListener('pointerup', onUp);
  hero.addEventListener('pointercancel', onUp);
  hero.addEventListener('pointerleave', onLeave);
  zone.addEventListener('click', onZoneClick);
  window.addEventListener('resize', onResize);

  return {
    drop,
    setMuted: (m) => {
      sound.muted = m;
    },
    destroy: () => {
      alive = false;
      cancelAnimationFrame(raf);
      seen.disconnect();
      window.clearTimeout(resizeTimer);
      hero.removeEventListener('pointerdown', onDown);
      hero.removeEventListener('pointermove', onMove);
      hero.removeEventListener('pointerup', onUp);
      hero.removeEventListener('pointercancel', onUp);
      hero.removeEventListener('pointerleave', onLeave);
      zone.removeEventListener('click', onZoneClick);
      window.removeEventListener('resize', onResize);
      document.fonts.removeEventListener('loadingdone', onFonts);
      sound.close();
    },
  };
}
