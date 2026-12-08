/*
 * The wall behind the poster: an LED board running slow interference waves.
 * Every so often a few rows glitch sideways in fuchsia and indigo, the pointer
 * lights the dots under it, and every rip in the poster sends a ripple out.
 */

const LED_COL = {
  off: '#140c27',
  dim: '#2e1f5e',
  deep: '#3b2a7a',
  violet: '#a78bfa',
  hi: '#c4b5fd',
  white: '#efe9ff',
  fuchsia: '#e879f9',
  indigo: '#4f46e5',
} as const;

type Sprites = Record<keyof typeof LED_COL, HTMLCanvasElement>;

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

export interface Pointer {
  x: number;
  y: number;
}

function dotSprite(p: number, dpr: number, col: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(p * dpr);
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = col;
    g.beginPath();
    g.arc(c.width / 2, c.height / 2, c.width * 0.38, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export class LedWaves {
  private p = 7;
  private cols = 0;
  private rows = 0;
  private base: HTMLCanvasElement | null = null;
  private sprites: Sprites | null = null;
  private bands: Band[] = [];
  private ripples: Ripple[] = [];
  private lastGlitch = 0;
  private glitch = 0;

  constructor(private readonly g: CanvasRenderingContext2D) {}

  /** Lays the board out for a new size: one pre-drawn sheet of unlit dots, and a sprite per colour. */
  resize(w: number, h: number, dpr: number, mobile: boolean): void {
    const p = (this.p = mobile ? 6 : 7);
    this.cols = Math.ceil(w / p);
    this.rows = Math.ceil(h / p);
    const base = document.createElement('canvas');
    base.width = w * dpr;
    base.height = h * dpr;
    const bg = base.getContext('2d');
    if (bg) {
      bg.fillStyle = '#04020a';
      bg.fillRect(0, 0, base.width, base.height);
      const off = dotSprite(p, dpr, LED_COL.off);
      for (let y = 0; y < this.rows; y++)
        for (let x = 0; x < this.cols; x++) bg.drawImage(off, x * p * dpr, y * p * dpr);
    }
    this.base = base;
    const s = {} as Sprites;
    for (const k of Object.keys(LED_COL) as (keyof typeof LED_COL)[]) s[k] = dotSprite(p, dpr, LED_COL[k]);
    this.sprites = s;
    this.ripples = [];
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** A rip at this point on the page. */
  hit(x: number, y: number): void {
    if (this.ripples.length < 6) this.ripples.push({ x: x / this.p, y: y / this.p, r: 0 });
    this.glitch = Math.min(1, this.glitch + 0.3);
  }

  frame(t: number, pointer: Pointer | null): void {
    const { g, cols, rows, p, sprites: S, base } = this;
    if (!S || !base) return;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(base, 0, 0);
    g.restore();

    const ts = t * 0.0006;
    if (t - this.lastGlitch > 120) {
      this.lastGlitch = t;
      this.bands = [];
      if (Math.random() < 0.12 + this.glitch) {
        const n = 1 + Math.floor(Math.random() * (1 + this.glitch * 4));
        for (let i = 0; i < n; i++)
          this.bands.push({
            y: Math.floor(Math.random() * rows),
            h: 1 + Math.floor(Math.random() * 4),
            dx: Math.round((Math.random() - 0.5) * (6 + this.glitch * 18)),
          });
      }
      this.glitch *= 0.75;
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].r += 0.9;
      if (this.ripples[i].r > 80) this.ripples.splice(i, 1);
    }

    const cx = pointer ? pointer.x / p : -999;
    const cy = pointer ? pointer.y / p : -999;
    const ox = cols * 0.3;
    const oy = rows * 0.6;
    for (let y = 0; y < rows; y++) {
      let shift = 0;
      for (const b of this.bands) if (y >= b.y && y < b.y + b.h) shift = b.dx;
      for (let x = 0; x < cols; x++) {
        const X = x - shift;
        let v =
          (Math.sin(X * 0.11 + ts * 1.3) +
            Math.sin(y * 0.13 - ts) +
            Math.sin((X + y) * 0.07 + ts * 0.7) +
            Math.sin(Math.hypot(X - ox, y - oy) * 0.09 - ts * 1.6)) /
          4;
        if (pointer) {
          const d = Math.hypot(X - cx, y - cy);
          if (d < 9) v += (1 - d / 9) * 0.9;
        }
        for (const rp of this.ripples) {
          const d = Math.abs(Math.hypot(X - rp.x, y - rp.y) - rp.r);
          if (d < 2) v += (1 - rp.r / 80) * 1.1 * (1 - d / 2);
        }
        if (v < -0.05) continue;
        let sp = v > 1.05 ? S.white : v > 0.72 ? S.hi : v > 0.45 ? S.violet : v > 0.18 ? S.deep : S.dim;
        if (shift && v > 0.45) sp = x % 2 ? S.fuchsia : S.indigo;
        g.drawImage(sp, x * p, y * p, p, p);
      }
    }
  }
}
