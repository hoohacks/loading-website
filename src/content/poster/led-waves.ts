/*
 * The wall behind the poster: an LED board running slow interference waves.
 * Every so often a few rows glitch sideways in fuchsia and indigo, the pointer
 * lights the dots under it, and every rip in the poster sends a ripple out.
 *
 * Every dot is worked out in a fragment shader, so the board costs one draw
 * call a frame however many dots fit on the screen.
 */

export interface Pointer {
  x: number;
  y: number;
}

interface Band {
  y: number;
  h: number;
  dx: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
}

const MAX = 6;

const VS = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uSize;      // canvas size in device pixels
uniform float uDpr;
uniform float uP;        // dot pitch in css pixels
uniform float uT;
uniform vec2 uPtr;       // pointer, in dots; far away when there is none
uniform vec2 uOrigin;    // centre of the circular wave, in dots
uniform vec3 uRip[${MAX}];  // x, y, radius in dots; radius < 0 is unused
uniform vec3 uBand[${MAX}]; // first row, rows, sideways shift; rows 0 is unused

const vec3 OFF = vec3(0.078, 0.047, 0.153);
const vec3 DIM = vec3(0.180, 0.122, 0.369);
const vec3 DEEP = vec3(0.231, 0.165, 0.478);
const vec3 VIOLET = vec3(0.655, 0.545, 0.980);
const vec3 HI = vec3(0.769, 0.710, 0.992);
const vec3 WHITE = vec3(0.937, 0.914, 1.0);
const vec3 FUCHSIA = vec3(0.910, 0.475, 0.976);
const vec3 INDIGO = vec3(0.310, 0.275, 0.898);
const vec3 GROUND = vec3(0.016, 0.008, 0.039);

void main(){
  vec2 css = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uDpr;
  vec2 cell = floor(css / uP);
  vec2 local = fract(css / uP) - 0.5;
  float dotMask = 1.0 - smoothstep(0.34, 0.40, length(local));

  float shift = 0.0;
  for (int i = 0; i < ${MAX}; i++) {
    vec3 b = uBand[i];
    if (b.y > 0.0 && cell.y >= b.x && cell.y < b.x + b.y) shift = b.z;
  }
  float X = cell.x - shift;
  float y = cell.y;
  float v = (sin(X * 0.11 + uT * 1.3) + sin(y * 0.13 - uT) + sin((X + y) * 0.07 + uT * 0.7)
    + sin(length(vec2(X, y) - uOrigin) * 0.09 - uT * 1.6)) / 4.0;
  float dp = length(vec2(X, y) - uPtr);
  if (dp < 9.0) v += (1.0 - dp / 9.0) * 0.9;
  for (int i = 0; i < ${MAX}; i++) {
    vec3 r = uRip[i];
    if (r.z < 0.0) continue;
    float d = abs(length(vec2(X, y) - r.xy) - r.z);
    if (d < 2.0) v += (1.0 - r.z / 80.0) * 1.1 * (1.0 - d / 2.0);
  }

  vec3 col = OFF;
  if (v >= -0.05) col = v > 1.05 ? WHITE : v > 0.72 ? HI : v > 0.45 ? VIOLET : v > 0.18 ? DEEP : DIM;
  if (shift != 0.0 && v > 0.45) col = mod(cell.x, 2.0) > 0.5 ? FUCHSIA : INDIGO;
  gl_FragColor = vec4(mix(GROUND, col, dotMask), 1.0);
}`;

export class LedWaves {
  private gl: WebGLRenderingContext | null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private p = 7;
  private cols = 0;
  private rows = 0;
  private dpr = 1;
  private bands: Band[] = [];
  private ripples: Ripple[] = [];
  private lastGlitch = 0;
  private glitch = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.gl = this.init(canvas.getContext('webgl', { antialias: false, alpha: false }));
  }

  private init(gl: WebGLRenderingContext | null): WebGLRenderingContext | null {
    if (!gl) return null;
    const sh = (type: number, src: string): WebGLShader | null => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = sh(gl.VERTEX_SHADER, VS);
    const fs = sh(gl.FRAGMENT_SHADER, FS);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uSize', 'uDpr', 'uP', 'uT', 'uPtr', 'uOrigin', 'uRip', 'uBand'])
      this.loc[n] = gl.getUniformLocation(prog, n);
    return gl;
  }

  /** Lays the board out for a new size. The canvas itself is sized by the caller. */
  resize(w: number, h: number, dpr: number, mobile: boolean): void {
    this.p = mobile ? 6 : 7;
    this.cols = Math.ceil(w / this.p);
    this.rows = Math.ceil(h / this.p);
    this.dpr = dpr;
    this.ripples = [];
    const { gl, loc } = this;
    if (!gl) {
      // no WebGL: a plain dark wall
      const g = this.canvas.getContext('2d');
      if (g) {
        g.fillStyle = '#04020a';
        g.fillRect(0, 0, this.canvas.width, this.canvas.height);
      }
      return;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(loc.uSize, this.canvas.width, this.canvas.height);
    gl.uniform1f(loc.uDpr, dpr);
    gl.uniform1f(loc.uP, this.p);
    gl.uniform2f(loc.uOrigin, this.cols * 0.3, this.rows * 0.6);
  }

  /** A rip at this point on the page. */
  hit(x: number, y: number): void {
    if (this.ripples.length < MAX) this.ripples.push({ x: x / this.p, y: y / this.p, r: 0 });
    this.glitch = Math.min(1, this.glitch + 0.3);
  }

  frame(t: number, pointer: Pointer | null): void {
    const { gl, loc } = this;
    if (!gl) return;
    if (t - this.lastGlitch > 120) {
      this.lastGlitch = t;
      this.bands = [];
      if (Math.random() < 0.12 + this.glitch) {
        const n = Math.min(MAX, 1 + Math.floor(Math.random() * (1 + this.glitch * 4)));
        for (let i = 0; i < n; i++)
          this.bands.push({
            y: Math.floor(Math.random() * this.rows),
            h: 1 + Math.floor(Math.random() * 4),
            dx: Math.round((Math.random() - 0.5) * (6 + this.glitch * 18)) || 1,
          });
      }
      this.glitch *= 0.75;
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].r += 0.9;
      if (this.ripples[i].r > 80) this.ripples.splice(i, 1);
    }

    const rip = new Float32Array(MAX * 3);
    const band = new Float32Array(MAX * 3);
    for (let i = 0; i < MAX; i++) {
      const r = this.ripples[i];
      rip.set(r ? [r.x, r.y, r.r] : [0, 0, -1], i * 3);
      const b = this.bands[i];
      band.set(b ? [b.y, b.h, b.dx] : [0, 0, 0], i * 3);
    }
    gl.uniform1f(loc.uT, t * 0.0006);
    gl.uniform2f(loc.uPtr, pointer ? pointer.x / this.p : -999, pointer ? pointer.y / this.p : -999);
    gl.uniform3fv(loc.uRip, rip);
    gl.uniform3fv(loc.uBand, band);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
