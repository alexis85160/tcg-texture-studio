// Fonctions de traitement d'image utilisées par l'éditeur : canvas, remplissage,
// sélection, modes de fusion calculés, effets de calque, filtres locaux.

export function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement) {
  return c.getContext("2d", { willReadFrequently: true })!;
}

export function cloneCanvas(src: HTMLCanvasElement) {
  const c = makeCanvas(src.width, src.height);
  ctx2d(c).drawImage(src, 0, 0);
  return c;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

export function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

// ---------- pool de canvas temporaires (évite d'en recréer à chaque image) ----------

const pool: HTMLCanvasElement[] = [];
export function borrow(w: number, h: number) {
  const c = pool.pop() ?? makeCanvas(w, h);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  } else {
    const x = ctx2d(c);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    x.filter = "none";
    x.clearRect(0, 0, w, h);
  }
  return c;
}
export function giveBack(c: HTMLCanvasElement) {
  if (pool.length < 12) pool.push(c);
}

// ---------- modes de fusion ----------

/** Modes que le navigateur ne sait pas faire : on les calcule pixel par pixel. */
export const CUSTOM_BLENDS = ["subtract", "divide", "linear-burn", "linear-light", "vivid-light", "pin-light", "hard-mix"] as const;
export type CustomBlend = (typeof CUSTOM_BLENDS)[number];
export type BlendMode = GlobalCompositeOperation | CustomBlend;

export function isCustomBlend(m: BlendMode): m is CustomBlend {
  return (CUSTOM_BLENDS as readonly string[]).includes(m);
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

function blendChannel(mode: CustomBlend, b: number, s: number) {
  switch (mode) {
    case "subtract":
      return clamp(b - s);
    case "divide":
      return s === 0 ? 255 : clamp((b * 255) / s);
    case "linear-burn":
      return clamp(b + s - 255);
    case "linear-light":
      return clamp(b + 2 * s - 255);
    case "vivid-light":
      if (s < 128) return s === 0 ? 0 : clamp(255 - ((255 - b) * 255) / (2 * s));
      return s === 255 ? 255 : clamp((b * 255) / (2 * (255 - s)));
    case "pin-light":
      return s < 128 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 255);
    case "hard-mix": {
      const v = s < 128 ? (s === 0 ? 0 : 255 - ((255 - b) * 255) / (2 * s)) : s === 255 ? 255 : (b * 255) / (2 * (255 - s));
      return v < 128 ? 0 : 255;
    }
  }
}

/** Fusionne `src` sur `dst` avec un mode calculé et une opacité. */
export function customBlend(dst: HTMLCanvasElement, src: HTMLCanvasElement, mode: CustomBlend, opacity: number) {
  const w = dst.width;
  const h = dst.height;
  const dc = ctx2d(dst);
  const d = dc.getImageData(0, 0, w, h);
  const s = ctx2d(src).getImageData(0, 0, w, h).data;
  const dd = d.data;
  for (let i = 0; i < dd.length; i += 4) {
    const sa = (s[i + 3] / 255) * opacity;
    if (sa === 0) continue;
    const ba = dd[i + 3] / 255;
    for (let c = 0; c < 3; c++) {
      const mixed = ba > 0 ? blendChannel(mode, dd[i + c], s[i + c]) : s[i + c];
      // Formule de composition W3C : le résultat dépend du recouvrement des alphas.
      const outA = sa + ba * (1 - sa);
      const v = (sa * (1 - ba) * s[i + c] + sa * ba * mixed + (1 - sa) * ba * dd[i + c]) / (outA || 1);
      dd[i + c] = v;
    }
    dd[i + 3] = (sa + ba * (1 - sa)) * 255;
  }
  dc.putImageData(d, 0, 0);
}

// ---------- effets de calque ----------

export interface LayerEffects {
  shadow?: { enabled: boolean; color: string; opacity: number; dx: number; dy: number; blur: number };
  stroke?: { enabled: boolean; color: string; size: number; opacity: number };
  glow?: { enabled: boolean; color: string; size: number; opacity: number };
}

export function hasEffects(fx?: LayerEffects) {
  return !!fx && (!!fx.shadow?.enabled || !!fx.stroke?.enabled || !!fx.glow?.enabled);
}

/** Silhouette colorée d'un canvas (même alpha, couleur unie). */
function silhouette(src: HTMLCanvasElement, color: string) {
  const c = borrow(src.width, src.height);
  const x = ctx2d(c);
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = "source-over";
  return c;
}

/** Dessine `content` avec ses effets dans `out` (vide, même taille). */
export function renderWithEffects(out: HTMLCanvasElement, content: HTMLCanvasElement, fx: LayerEffects) {
  const x = ctx2d(out);
  if (fx.glow?.enabled && fx.glow.size > 0) {
    const sil = silhouette(content, fx.glow.color);
    x.save();
    x.globalAlpha = fx.glow.opacity;
    x.filter = `blur(${fx.glow.size}px)`;
    x.drawImage(sil, 0, 0);
    x.drawImage(sil, 0, 0);
    x.restore();
    giveBack(sil);
  }
  if (fx.shadow?.enabled) {
    const sil = silhouette(content, fx.shadow.color);
    x.save();
    x.globalAlpha = fx.shadow.opacity;
    if (fx.shadow.blur > 0) x.filter = `blur(${fx.shadow.blur}px)`;
    x.drawImage(sil, fx.shadow.dx, fx.shadow.dy);
    x.restore();
    giveBack(sil);
  }
  if (fx.stroke?.enabled && fx.stroke.size > 0) {
    const sil = silhouette(content, fx.stroke.color);
    const ring = borrow(out.width, out.height);
    const r = ctx2d(ring);
    const steps = Math.max(12, Math.ceil(fx.stroke.size * 3));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      r.drawImage(sil, Math.cos(a) * fx.stroke.size, Math.sin(a) * fx.stroke.size);
    }
    r.drawImage(sil, 0, 0);
    x.save();
    x.globalAlpha = fx.stroke.opacity;
    x.drawImage(ring, 0, 0);
    x.restore();
    giveBack(ring);
    giveBack(sil);
  }
  x.drawImage(content, 0, 0);
}

// ---------- sélection ----------

/** Contour "fourmis" d'un masque de sélection : pixels de bord en noir et blanc alternés. */
export function selectionEdges(mask: HTMLCanvasElement): HTMLCanvasElement {
  const w = mask.width;
  const h = mask.height;
  const a = ctx2d(mask).getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const oc = ctx2d(out);
  const img = oc.createImageData(w, h);
  const o = img.data;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && a[(y * w + x) * 4 + 3] >= 128;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1)) continue;
      const i = (y * w + x) * 4;
      const v = ((x + y) >> 2) & 1 ? 255 : 0;
      o[i] = o[i + 1] = o[i + 2] = v;
      o[i + 3] = 255;
    }
  }
  oc.putImageData(img, 0, 0);
  return out;
}

export function isMaskEmpty(mask: HTMLCanvasElement) {
  const a = ctx2d(mask).getImageData(0, 0, mask.width, mask.height).data;
  for (let i = 3; i < a.length; i += 4) if (a[i] > 0) return false;
  return true;
}

/** Remplissage par diffusion : renvoie un masque des pixels proches de la couleur de départ. */
export function floodMask(
  source: ImageData,
  sx: number,
  sy: number,
  tolerance: number,
  contiguous: boolean,
): HTMLCanvasElement {
  const { width: w, height: h, data: d } = source;
  const out = makeCanvas(w, h);
  const oc = ctx2d(out);
  const img = oc.createImageData(w, h);
  const o = img.data;
  const start = (sy * w + sx) * 4;
  const t = [d[start], d[start + 1], d[start + 2], d[start + 3]];
  const tol = tolerance * 4;
  const matches = (i: number) =>
    Math.abs(d[i] - t[0]) + Math.abs(d[i + 1] - t[1]) + Math.abs(d[i + 2] - t[2]) + Math.abs(d[i + 3] - t[3]) <= tol;

  if (!contiguous) {
    for (let p = 0; p < w * h; p++) if (matches(p * 4)) o[p * 4 + 3] = 255;
  } else {
    const seen = new Uint8Array(w * h);
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop()!;
      const x = stack.pop()!;
      let lx = x;
      while (lx >= 0 && !seen[y * w + lx] && matches((y * w + lx) * 4)) lx--;
      lx++;
      let rx = x;
      while (rx < w && !seen[y * w + rx] && matches((y * w + rx) * 4)) rx++;
      for (let px = lx; px < rx; px++) {
        const p = y * w + px;
        seen[p] = 1;
        o[p * 4 + 3] = 255;
        if (y > 0 && !seen[p - w] && matches((p - w) * 4)) stack.push(px, y - 1);
        if (y < h - 1 && !seen[p + w] && matches((p + w) * 4)) stack.push(px, y + 1);
      }
    }
  }
  for (let i = 0; i < o.length; i += 4) if (o[i + 3]) o[i] = o[i + 1] = o[i + 2] = 255;
  oc.putImageData(img, 0, 0);
  return out;
}

// ---------- filtres locaux (flou, netteté, densité) ----------

/** Netteté : convolution 3×3 sur une zone. */
export function sharpenRegion(img: ImageData, amount: number) {
  const { width: w, height: h, data: d } = img;
  const src = new Uint8ClampedArray(d);
  const k = amount;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v =
          src[i + c] * (1 + 4 * k) -
          k * (src[i - 4 + c] + src[i + 4 + c] + src[i - w * 4 + c] + src[i + w * 4 + c]);
        d[i + c] = v;
      }
    }
  }
}
