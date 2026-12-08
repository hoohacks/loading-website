import { rng } from './rng';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A tile of paper grain, used as the background of the page under the poster. */
export function grainURL(n: number, seed: number): string {
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const g = c.getContext('2d');
  if (!g) return 'none';
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(18,8,42,0.07)';
    g.fillRect(r() * 160, r() * 160, 1.2, 1.2);
  }
  // a few paper fibres
  g.strokeStyle = 'rgba(18,8,42,0.06)';
  g.lineWidth = 0.6;
  for (let i = 0; i < 10; i++) {
    const x = r() * 160;
    const y = r() * 160;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + r() * 10, y + r() * 6, x + 4 + r() * 16, y + (r() - 0.5) * 8);
    g.stroke();
  }
  return `url(${c.toDataURL()})`;
}

/** A soft contact shadow: the poster sits on the wall, lifted a little at two corners. */
export function paintShadow(g: CanvasRenderingContext2D, box: Box, mobile: boolean): void {
  const { x, y, w, h } = box;
  const k = mobile ? 0.6 : 1;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 10 * k;
  g.shadowOffsetY = 2 * k;
  g.fillStyle = '#05020c';
  g.fillRect(x, y, w, h);
  // under the lifted corners the shadow spreads a little further
  g.shadowColor = 'rgba(0,0,0,0.7)';
  g.shadowBlur = 16 * k;
  g.shadowOffsetX = -4 * k;
  g.shadowOffsetY = 6 * k;
  const c1 = Math.min(w, h) * 0.16;
  const c2 = Math.min(w, h) * 0.08;
  g.beginPath();
  g.moveTo(x, y + h - c1);
  g.lineTo(x + c1, y + h);
  g.lineTo(x, y + h);
  g.fill();
  g.shadowOffsetY = 1 * k;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + c2, y);
  g.lineTo(x, y + c2);
  g.fill();
  g.restore();
}

const ready = (img: HTMLImageElement): boolean => img.complete && img.naturalWidth > 0;

/**
 * The printed side of the poster, laid out for its size: the wordmark top
 * left and clear of the folded corner, the owl filling what is left, and the
 * dates with a big 2027 along the bottom.
 */
export function posterArt(
  w: number,
  h: number,
  s: number,
  logo: HTMLImageElement,
  owl: HTMLImageElement,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const g = c.getContext('2d');
  if (!g) return c;
  g.scale(s, s);
  const r = rng(3);
  g.fillStyle = '#5b1cff';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 45; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    g.fillRect(r() * w, r() * h, 1.4, 1.4);
  }

  const m = Math.min(w, h);
  const pad = Math.max(14, m * 0.06);
  const fold = m * 0.16;
  const fs = Math.max(12, Math.min(22, w * 0.034, h * 0.045));
  const ys = Math.min(w * 0.26, h * 0.16);
  // the dates sit beside the 2027 when there is room, otherwise above it
  g.font = `600 ${fs}px "IBM Plex Sans"`;
  const dw = g.measureText('University of Virginia').width;
  g.font = `800 ${ys}px "Anybody"`;
  const yw = g.measureText('2027').width;
  const stack = dw + yw + fs * 1.5 > w - pad * 2;
  const footTop = h - pad - (stack ? ys * 0.78 + fs * 3.4 : Math.max(fs * 2.6, ys * 0.78));

  let logoBottom = pad;
  if (ready(logo)) {
    const ar = logo.naturalHeight / logo.naturalWidth;
    let lw = Math.min(w - pad - fold - 6, w * 0.8);
    if (lw * ar > h * 0.14) lw = (h * 0.14) / ar;
    g.imageSmoothingEnabled = false;
    g.drawImage(logo, pad, pad, lw, lw * ar);
    logoBottom = pad + lw * ar;
  }
  if (ready(owl)) {
    const ar = owl.naturalHeight / owl.naturalWidth;
    const top = logoBottom + m * 0.04;
    const bot = footTop - fs * 1.2;
    let ow = w - pad * 2;
    let oh = ow * ar;
    if (oh > bot - top) {
      oh = Math.max(0, bot - top);
      ow = oh / ar;
    }
    g.save();
    g.globalCompositeOperation = 'screen';
    g.imageSmoothingEnabled = false;
    g.drawImage(owl, (w - ow) / 2, top + (bot - top - oh) / 2, ow, oh);
    g.restore();
  }

  g.fillStyle = '#efe9ff';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = `600 ${fs}px "IBM Plex Sans"`;
  const up = stack ? ys * 0.78 + fs * 0.9 : 0;
  g.fillText('March 20 to 21, 2027', pad, h - pad - fs * 1.35 - up);
  g.fillText('University of Virginia', pad, h - pad - up);
  g.textAlign = stack ? 'left' : 'right';
  g.font = `800 ${ys}px "Anybody"`;
  g.fillText('2027', stack ? pad - ys * 0.03 : w - pad, h - pad + ys * 0.04);

  // wheatpaste dries in faint wrinkles and bubbles under the paper
  g.lineCap = 'round';
  for (let k = 0; k < 5; k++) {
    let x = r() * w;
    let y = r() * h;
    const a = (r() - 0.5) * 1.2 + (r() < 0.5 ? 0 : Math.PI / 2);
    const len = 60 + r() * 220;
    const path = new Path2D();
    path.moveTo(x, y);
    for (let t = 0; t < len; t += 12) {
      x += Math.cos(a) * 12 + (r() - 0.5) * 4;
      y += Math.sin(a) * 12 + (r() - 0.5) * 4;
      path.lineTo(x, y);
    }
    g.strokeStyle = 'rgba(0,0,0,0.07)';
    g.lineWidth = 2;
    g.stroke(path);
    g.translate(-1, -1);
    g.strokeStyle = 'rgba(255,255,255,0.05)';
    g.lineWidth = 1;
    g.stroke(path);
    g.translate(1, 1);
  }
  for (let k = 0; k < 7; k++) {
    const x = r() * w;
    const y = r() * h;
    const rr = 6 + r() * 16;
    g.beginPath();
    g.ellipse(x, y, rr, rr * 0.7, r() * 3, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.03)';
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.08)';
    g.lineWidth = 1;
    g.stroke();
  }

  // a clean cut: a hairline of white paper core along the edge
  const hair = w < 300 ? 0.75 : 1;
  g.fillStyle = 'rgba(239,233,255,0.32)';
  g.fillRect(0, 0, w, hair);
  g.fillRect(0, h - hair, w, hair);
  g.fillRect(0, 0, hair, h);
  g.fillRect(w - hair, 0, hair, h);
  // two corners where the paste missed lift a little and catch the light
  const lift = (cx: number, cy: number, rad: number): void => {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    gr.addColorStop(0, 'rgba(239,233,255,0.2)');
    gr.addColorStop(1, 'rgba(239,233,255,0)');
    g.fillStyle = gr;
    g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  };
  lift(0, h, m * 0.16);
  lift(0, 0, m * 0.08);
  return c;
}

/** A tile of cinder blocks for the wall below the poster, darkened so the paper sheets stand out. */
export function blockTileURL(): string {
  const w = 300;
  const h = 150;
  const bw = 150;
  const bh = 75;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return 'none';
  const r = rng(9);
  g.fillStyle = '#07040f';
  g.fillRect(0, 0, w, h);
  for (let row = 0, y = -bh * 0.4; y < h; row++, y += bh) {
    for (let x = ((row % 2) * -bw) / 2 - bw * 0.3; x < w; x += bw) {
      g.fillStyle = `hsl(262, 30%, ${8.5 + r() * 2.6}%)`;
      g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      for (let k = 0; k < (bw * bh) / 70; k++) {
        g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.25)';
        g.fillRect(x + 2 + r() * (bw - 4), y + 2 + r() * (bh - 4), 1.3, 1.3);
      }
    }
  }
  g.fillStyle = 'rgba(16,8,34,0.45)';
  g.fillRect(0, 0, w, h);
  return `url(${c.toDataURL()})`;
}
