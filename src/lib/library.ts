// Bibliothèque d'assets intégrés, dessinés par l'app à la résolution du document
// (aucune perte de qualité, aucun fichier à télécharger).

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Brain,
  Crown,
  Droplet,
  Flame,
  Gem,
  Heart,
  Leaf,
  Moon,
  Mountain,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Swords,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";

export const LIBRARY_CATEGORIES = ["Logos", "Stickers", "Effets", "Holographiques", "Textures", "Icônes", "Cadres"] as const;

export type Placement = "fill" | "center";

export interface BuiltinAsset {
  id: string;
  name: string;
  category: string;
  /** fill : couvre tout le document · center : posé au centre (≈ 45 % du document). */
  placement: Placement;
  /** Largeur / hauteur pour les assets centrés. */
  aspect?: number;
  blend?: string;
  opacity?: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void | Promise<void>;
}

// ---------- utilitaires de dessin ----------

const TAU = Math.PI * 2;
const FONT = `"Inter", "Segoe UI", system-ui, sans-serif`;

/** Générateur pseudo-aléatoire déterministe (même rendu à chaque fois). */
function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outer: number, inner: number, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = rot + (i * Math.PI) / spikes;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}

function rainbow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, reps = 1, alpha = 1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  const hues = [0, 45, 90, 160, 200, 260, 310, 360];
  for (let r = 0; r < reps; r++)
    hues.forEach((h, i) => g.addColorStop(Math.min(1, (r + i / (hues.length - 1)) / reps), `hsla(${h}, 100%, 65%, ${alpha})`));
  return g;
}

function metalGradient(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, kind: "gold" | "silver") {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  const stops =
    kind === "gold"
      ? ["#7a5410", "#f7d774", "#b8860b", "#fff1b0", "#8a6512", "#e6c25a"]
      : ["#5d6470", "#f2f4f7", "#9aa1ab", "#ffffff", "#6b727d", "#d5d9df"];
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number, seed = 7, mono = true) {
  const img = ctx.getImageData(0, 0, w, h);
  const r = rng(seed);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    const m = mono ? n : 0;
    d[i] += mono ? m : (r() - 0.5) * amount;
    d[i + 1] += mono ? m : (r() - 0.5) * amount;
    d[i + 2] += mono ? m : (r() - 0.5) * amount;
  }
  ctx.putImageData(img, 0, 0);
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, fill: string | CanvasGradient, stroke?: string, weight = 900) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (stroke) {
    ctx.lineJoin = "round";
    ctx.lineWidth = size * 0.16;
    ctx.strokeStyle = stroke;
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(s, x, y);
}

/** Texte qui tient dans une largeur donnée. */
function fitText(ctx: CanvasRenderingContext2D, s: string, maxW: number, size: number, weight = 900) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const m = ctx.measureText(s).width;
  return m > maxW ? (size * maxW) / m : size;
}

function lighten(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k));
  return `rgb(${c.join(",")})`;
}

const svgCache = new Map<string, HTMLImageElement>();
async function iconImage(icon: LucideIcon, color: string, stroke = 2) {
  const key = `${icon.displayName}|${color}|${stroke}`;
  const hit = svgCache.get(key);
  if (hit) return hit;
  const markup = renderToStaticMarkup(createElement(icon, { size: 256, color, strokeWidth: stroke }));
  const svg = markup.includes("xmlns") ? markup : markup.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  svgCache.set(key, img);
  return img;
}

// ---------- cadres ----------

function frame(ctx: CanvasRenderingContext2D, w: number, h: number, style: CanvasGradient | string, thick: number, radius: number) {
  ctx.save();
  ctx.fillStyle = style;
  roundRect(ctx, 0, 0, w, h, radius);
  ctx.roundRect(thick, thick, w - thick * 2, h - thick * 2, Math.max(0, radius - thick * 0.6));
  ctx.fill("evenodd");
  ctx.restore();
}

const cadres: BuiltinAsset[] = [
  {
    id: "frame-simple",
    name: "Cadre simple",
    category: "Cadres",
    placement: "fill",
    draw: (ctx, w, h) => {
      const t = Math.min(w, h) * 0.035;
      frame(ctx, w, h, "#15161c", t, t * 1.2);
    },
  },
  {
    id: "frame-gold",
    name: "Cadre doré",
    category: "Cadres",
    placement: "fill",
    draw: (ctx, w, h) => {
      const m = Math.min(w, h);
      const t = m * 0.045;
      frame(ctx, w, h, metalGradient(ctx, 0, 0, w, h, "gold"), t, t * 1.3);
      ctx.strokeStyle = "rgba(90,60,10,0.8)";
      ctx.lineWidth = Math.max(1, m * 0.004);
      roundRect(ctx, t * 1.25, t * 1.25, w - t * 2.5, h - t * 2.5, t * 0.6);
      ctx.stroke();
    },
  },
  {
    id: "frame-silver",
    name: "Cadre argent",
    category: "Cadres",
    placement: "fill",
    draw: (ctx, w, h) => {
      const t = Math.min(w, h) * 0.045;
      frame(ctx, w, h, metalGradient(ctx, 0, 0, w, h, "silver"), t, t * 1.3);
    },
  },
  {
    id: "frame-holo",
    name: "Cadre holographique",
    category: "Cadres",
    placement: "fill",
    draw: (ctx, w, h) => {
      const t = Math.min(w, h) * 0.04;
      frame(ctx, w, h, rainbow(ctx, 0, 0, w, h, 3), t, t * 1.3);
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      const r = rng(3);
      for (let i = 0; i < 160; i++) {
        starPath(ctx, r() * w, r() * h, 4, t * 0.35, t * 0.08);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    },
  },
  {
    id: "frame-double",
    name: "Double filet",
    category: "Cadres",
    placement: "fill",
    draw: (ctx, w, h) => {
      const m = Math.min(w, h);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = m * 0.012;
      roundRect(ctx, m * 0.03, m * 0.03, w - m * 0.06, h - m * 0.06, m * 0.03);
      ctx.stroke();
      ctx.lineWidth = m * 0.005;
      roundRect(ctx, m * 0.055, m * 0.055, w - m * 0.11, h - m * 0.11, m * 0.02);
      ctx.stroke();
    },
  },
  {
    id: "frame-corners",
    name: "Coins ornés",
    category: "Cadres",
    placement: "fill",
    draw: (ctx, w, h) => {
      const m = Math.min(w, h);
      const s = m * 0.16;
      ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "gold");
      const corner = (x: number, y: number, sx: number, sy: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(sx, sy);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s, 0);
        ctx.quadraticCurveTo(s * 0.45, s * 0.12, s * 0.3, s * 0.3);
        ctx.quadraticCurveTo(s * 0.12, s * 0.45, 0, s);
        ctx.closePath();
        ctx.fill();
        starPath(ctx, s * 0.22, s * 0.22, 4, s * 0.12, s * 0.035, 0);
        ctx.fill();
        ctx.restore();
      };
      const p = m * 0.02;
      corner(p, p, 1, 1);
      corner(w - p, p, -1, 1);
      corner(p, h - p, 1, -1);
      corner(w - p, h - p, -1, -1);
    },
  },
  {
    id: "frame-card",
    name: "Gabarit de carte TCG",
    category: "Cadres",
    placement: "fill",
    draw: (ctx, w, h) => {
      const m = Math.min(w, h);
      const t = m * 0.04;
      frame(ctx, w, h, metalGradient(ctx, 0, 0, w, h, "gold"), t, t * 1.2);
      const ix = t * 1.4;
      // bandeau du nom
      ctx.fillStyle = "rgba(20,20,28,0.85)";
      roundRect(ctx, ix, ix, w - ix * 2, h * 0.085, t * 0.5);
      ctx.fill();
      text(ctx, "NOM DE LA CARTE", w / 2, ix + h * 0.0425, fitText(ctx, "NOM DE LA CARTE", w * 0.6, h * 0.045, 800), "#fff", undefined, 800);
      // fenêtre de l'illustration
      ctx.strokeStyle = metalGradient(ctx, 0, 0, w, 0, "silver");
      ctx.lineWidth = t * 0.35;
      ctx.strokeRect(ix + t * 0.3, ix + h * 0.1, w - (ix + t * 0.3) * 2, h * 0.46);
      // zone de texte
      ctx.fillStyle = "rgba(245,240,225,0.92)";
      roundRect(ctx, ix, h * 0.6, w - ix * 2, h * 0.32, t * 0.5);
      ctx.fill();
      ctx.fillStyle = "rgba(40,40,50,0.35)";
      for (let i = 0; i < 4; i++) ctx.fillRect(ix + t, h * (0.64 + i * 0.06), (w - ix * 2 - t * 2) * (i === 3 ? 0.6 : 1), h * 0.012);
    },
  },
];

// ---------- holographiques ----------

const holo: BuiltinAsset[] = [
  {
    id: "holo-rainbow",
    name: "Arc-en-ciel diagonal",
    category: "Holographiques",
    placement: "fill",
    blend: "color-dodge",
    opacity: 0.55,
    draw: (ctx, w, h) => {
      ctx.fillStyle = rainbow(ctx, 0, 0, w, h, 3);
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "holo-stripes",
    name: "Bandes holo",
    category: "Holographiques",
    placement: "fill",
    blend: "overlay",
    opacity: 0.7,
    draw: (ctx, w, h) => {
      const n = 26;
      const bw = w / n;
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = `hsl(${(i * 47) % 360}, 90%, ${i % 2 ? 70 : 45}%)`;
        ctx.fillRect(i * bw, 0, bw + 1, h);
      }
      ctx.fillStyle = rainbow(ctx, 0, h, w, 0, 2, 0.5);
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "holo-prism",
    name: "Foil prisme",
    category: "Holographiques",
    placement: "fill",
    blend: "color-dodge",
    opacity: 0.5,
    draw: (ctx, w, h) => {
      const cell = Math.max(24, Math.min(w, h) / 8);
      for (let y = 0; y < h + cell; y += cell)
        for (let x = 0; x < w + cell; x += cell) {
          const g = ctx.createConicGradient(((x + y) / cell) * 0.7, x + cell / 2, y + cell / 2);
          [0, 60, 120, 180, 240, 300, 360].forEach((hh, i) => g.addColorStop(i / 6, `hsl(${hh}, 100%, 62%)`));
          ctx.fillStyle = g;
          ctx.fillRect(x, y, cell, cell);
        }
    },
  },
  {
    id: "holo-stars",
    name: "Holo étoiles",
    category: "Holographiques",
    placement: "fill",
    blend: "screen",
    opacity: 0.85,
    draw: (ctx, w, h) => {
      const r = rng(11);
      const m = Math.min(w, h);
      for (let i = 0; i < 220; i++) {
        const s = m * (0.008 + r() * 0.03);
        ctx.fillStyle = `hsla(${r() * 360}, 100%, 70%, ${0.5 + r() * 0.5})`;
        starPath(ctx, r() * w, r() * h, 5, s, s * 0.45, r() * TAU);
        ctx.fill();
      }
    },
  },
  {
    id: "holo-cosmos",
    name: "Holo cosmos",
    category: "Holographiques",
    placement: "fill",
    blend: "screen",
    opacity: 0.8,
    draw: (ctx, w, h) => {
      const r = rng(23);
      const m = Math.min(w, h);
      for (let i = 0; i < 380; i++) {
        const rad = m * (0.004 + r() ** 3 * 0.05);
        const x = r() * w;
        const y = r() * h;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, `hsla(${r() * 360}, 100%, 75%, 0.95)`);
        g.addColorStop(1, "hsla(0,0%,0%,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, TAU);
        ctx.fill();
      }
    },
  },
  {
    id: "holo-ice",
    name: "Glace brisée",
    category: "Holographiques",
    placement: "fill",
    blend: "overlay",
    opacity: 0.75,
    draw: (ctx, w, h) => {
      const r = rng(5);
      const m = Math.min(w, h);
      for (let i = 0; i < 260; i++) {
        const x = r() * w;
        const y = r() * h;
        const s = m * (0.03 + r() * 0.09);
        ctx.fillStyle = `hsla(${r() * 360}, 95%, ${50 + r() * 30}%, 0.75)`;
        ctx.beginPath();
        const k = 3 + Math.floor(r() * 3);
        for (let j = 0; j < k; j++) {
          const a = (j / k) * TAU + r();
          ctx.lineTo(x + Math.cos(a) * s * (0.5 + r()), y + Math.sin(a) * s * (0.5 + r()));
        }
        ctx.closePath();
        ctx.fill();
      }
    },
  },
  {
    id: "holo-waves",
    name: "Holo vagues",
    category: "Holographiques",
    placement: "fill",
    blend: "color-dodge",
    opacity: 0.5,
    draw: (ctx, w, h) => {
      const bands = 18;
      for (let i = 0; i < bands; i++) {
        ctx.beginPath();
        const y0 = (i / bands) * h * 1.2 - h * 0.1;
        ctx.moveTo(0, y0);
        for (let x = 0; x <= w; x += w / 40) ctx.lineTo(x, y0 + Math.sin((x / w) * TAU * 1.5 + i) * h * 0.04);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fillStyle = `hsla(${(i * 37) % 360}, 100%, 60%, 0.35)`;
        ctx.fill();
      }
    },
  },
];

// ---------- effets ----------

const effets: BuiltinAsset[] = [
  {
    id: "fx-sparkles",
    name: "Étincelles",
    category: "Effets",
    placement: "fill",
    blend: "screen",
    draw: (ctx, w, h) => {
      const r = rng(17);
      const m = Math.min(w, h);
      for (let i = 0; i < 70; i++) {
        const x = r() * w;
        const y = r() * h;
        const s = m * (0.01 + r() ** 2 * 0.05);
        const g = ctx.createRadialGradient(x, y, 0, x, y, s * 1.6);
        g.addColorStop(0, "rgba(255,255,255,0.9)");
        g.addColorStop(1, "rgba(255,240,200,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - s * 2, y - s * 2, s * 4, s * 4);
        ctx.fillStyle = "#fff";
        starPath(ctx, x, y, 4, s, s * 0.14, 0);
        ctx.fill();
      }
    },
  },
  {
    id: "fx-rays",
    name: "Rayons de lumière",
    category: "Effets",
    placement: "fill",
    blend: "screen",
    opacity: 0.8,
    draw: (ctx, w, h) => {
      const cx = w / 2;
      const cy = h * 0.35;
      const R = Math.hypot(w, h);
      const n = 28;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.7);
        g.addColorStop(0, "rgba(255,245,210,0.55)");
        g.addColorStop(1, "rgba(255,245,210,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, R, a, a + (TAU / n) * 0.45);
        ctx.closePath();
        ctx.fill();
      }
    },
  },
  {
    id: "fx-glow",
    name: "Halo central",
    category: "Effets",
    placement: "fill",
    blend: "screen",
    draw: (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.55);
      g.addColorStop(0, "rgba(255,230,160,0.9)");
      g.addColorStop(0.4, "rgba(255,170,60,0.35)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "fx-vignette",
    name: "Vignette",
    category: "Effets",
    placement: "fill",
    blend: "multiply",
    draw: (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.55);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.75)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "fx-bokeh",
    name: "Bokeh",
    category: "Effets",
    placement: "fill",
    blend: "screen",
    opacity: 0.8,
    draw: (ctx, w, h) => {
      const r = rng(29);
      const m = Math.min(w, h);
      for (let i = 0; i < 45; i++) {
        const x = r() * w;
        const y = r() * h;
        const s = m * (0.03 + r() * 0.09);
        ctx.fillStyle = `hsla(${30 + r() * 40}, 100%, 70%, ${0.12 + r() * 0.25})`;
        ctx.beginPath();
        ctx.arc(x, y, s, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.15)";
        ctx.lineWidth = s * 0.06;
        ctx.stroke();
      }
    },
  },
  {
    id: "fx-gloss",
    name: "Reflet brillant",
    category: "Effets",
    placement: "fill",
    blend: "screen",
    draw: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0.25, "rgba(255,255,255,0)");
      g.addColorStop(0.42, "rgba(255,255,255,0.55)");
      g.addColorStop(0.47, "rgba(255,255,255,0.1)");
      g.addColorStop(0.52, "rgba(255,255,255,0.35)");
      g.addColorStop(0.65, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "fx-shadow",
    name: "Ombre du bas",
    category: "Effets",
    placement: "fill",
    blend: "multiply",
    draw: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h * 0.5, 0, h);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.7)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "fx-grain",
    name: "Grain",
    category: "Effets",
    placement: "fill",
    blend: "overlay",
    opacity: 0.5,
    draw: (ctx, w, h) => {
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, 120, 41);
    },
  },
];

// ---------- textures ----------

const textures: BuiltinAsset[] = [
  {
    id: "tex-cardboard",
    name: "Carton",
    category: "Textures",
    placement: "fill",
    draw: (ctx, w, h) => {
      ctx.fillStyle = "#b08a5a";
      ctx.fillRect(0, 0, w, h);
      const r = rng(2);
      ctx.strokeStyle = "rgba(80,55,25,0.18)";
      for (let i = 0; i < (w * h) / 600; i++) {
        const x = r() * w;
        const y = r() * h;
        ctx.lineWidth = 0.5 + r();
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (r() - 0.5) * 18, y + (r() - 0.5) * 6);
        ctx.stroke();
      }
      noise(ctx, w, h, 28, 3);
    },
  },
  {
    id: "tex-kraft",
    name: "Kraft",
    category: "Textures",
    placement: "fill",
    draw: (ctx, w, h) => {
      ctx.fillStyle = "#c29a6b";
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, 40, 8);
    },
  },
  {
    id: "tex-paper",
    name: "Papier",
    category: "Textures",
    placement: "fill",
    draw: (ctx, w, h) => {
      ctx.fillStyle = "#f3efe6";
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, 14, 9);
    },
  },
  {
    id: "tex-brushed",
    name: "Métal brossé",
    category: "Textures",
    placement: "fill",
    draw: (ctx, w, h) => {
      ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "silver");
      ctx.fillRect(0, 0, w, h);
      const r = rng(4);
      for (let y = 0; y < h; y += 1) {
        ctx.fillStyle = `rgba(${r() > 0.5 ? "255,255,255" : "0,0,0"},${r() * 0.08})`;
        ctx.fillRect(0, y, w, 1);
      }
    },
  },
  {
    id: "tex-gold",
    name: "Or",
    category: "Textures",
    placement: "fill",
    draw: (ctx, w, h) => {
      ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "gold");
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, 16, 12);
    },
  },
  {
    id: "tex-silver",
    name: "Argent",
    category: "Textures",
    placement: "fill",
    draw: (ctx, w, h) => {
      ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "silver");
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, 12, 13);
    },
  },
  {
    id: "tex-carbon",
    name: "Fibre de carbone",
    category: "Textures",
    placement: "fill",
    draw: (ctx, w, h) => {
      const c = Math.max(8, Math.round(Math.min(w, h) / 48));
      for (let y = 0; y < h; y += c)
        for (let x = 0; x < w; x += c) {
          const odd = ((x + y) / c) % 2 === 0;
          const g = odd ? ctx.createLinearGradient(x, y, x + c, y) : ctx.createLinearGradient(x, y, x, y + c);
          g.addColorStop(0, "#1a1c20");
          g.addColorStop(0.5, "#3a3e46");
          g.addColorStop(1, "#15171a");
          ctx.fillStyle = g;
          ctx.fillRect(x, y, c, c);
        }
    },
  },
  {
    id: "tex-plastic",
    name: "Plastique brillant",
    category: "Textures",
    placement: "fill",
    draw: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#e8ecf4");
      g.addColorStop(0.5, "#c3cad6");
      g.addColorStop(1, "#9aa3b3");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const s = ctx.createLinearGradient(0, 0, w, h);
      s.addColorStop(0.2, "rgba(255,255,255,0)");
      s.addColorStop(0.35, "rgba(255,255,255,0.7)");
      s.addColorStop(0.5, "rgba(255,255,255,0)");
      ctx.fillStyle = s;
      ctx.fillRect(0, 0, w, h);
    },
  },
];

// ---------- stickers ----------

function sticker(id: string, name: string, draw: BuiltinAsset["draw"], aspect = 1): BuiltinAsset {
  return { id, name, category: "Stickers", placement: "center", aspect, draw };
}

const stickers: BuiltinAsset[] = [
  sticker("st-new", "NEW !", (ctx, w, h) => {
    const s = Math.min(w, h) / 2;
    starPath(ctx, w / 2, h / 2, 16, s * 0.98, s * 0.78);
    ctx.fillStyle = "#fff";
    ctx.fill();
    starPath(ctx, w / 2, h / 2, 16, s * 0.9, s * 0.72);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, s);
    g.addColorStop(0, "#ffde3b");
    g.addColorStop(1, "#ff8a00");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.2);
    text(ctx, "NEW !", 0, 0, s * 0.42, "#e3122c", "#fff");
    ctx.restore();
  }),
  sticker("st-promo", "PROMO", (ctx, w, h) => {
    const p = h * 0.08;
    ctx.fillStyle = "#fff";
    roundRect(ctx, 0, 0, w, h, h * 0.25);
    ctx.fill();
    ctx.fillStyle = "#e3122c";
    roundRect(ctx, p, p, w - p * 2, h - p * 2, h * 0.2);
    ctx.fill();
    text(ctx, "PROMO", w / 2, h / 2, fitText(ctx, "PROMO", w * 0.8, h * 0.55), "#fff");
  }, 2.4),
  sticker("st-sale", "-50 %", (ctx, w, h) => {
    const r = Math.min(w, h) / 2;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r * 0.9, 0, TAU);
    ctx.fill();
    text(ctx, "-50%", w / 2, h / 2, r * 0.6, "#ffd400");
  }),
  sticker("st-rare", "RARE", (ctx, w, h) => {
    ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "gold");
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#3b1d6e";
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2 - h * 0.08, h / 2 - h * 0.08, 0, 0, TAU);
    ctx.fill();
    text(ctx, "★ RARE ★", w / 2, h / 2, fitText(ctx, "★ RARE ★", w * 0.75, h * 0.42), metalGradient(ctx, 0, 0, w, h, "gold"));
  }, 2),
  sticker("st-first", "1ère édition", (ctx, w, h) => {
    const r = Math.min(w, h) / 2;
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r * 0.82, 0, TAU);
    ctx.stroke();
    text(ctx, "1", w / 2, h / 2 - r * 0.12, r * 0.8, "#fff");
    text(ctx, "ÉDITION", w / 2, h / 2 + r * 0.45, r * 0.22, "#fff", undefined, 800);
  }),
  sticker("st-limited", "Édition limitée", (ctx, w, h) => {
    const notch = h * 0.5;
    ctx.fillStyle = "#6b21a8";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w - notch * 0.5, h / 2);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.lineTo(notch * 0.5, h / 2);
    ctx.closePath();
    ctx.fill();
    text(ctx, "ÉDITION LIMITÉE", w / 2, h / 2, fitText(ctx, "ÉDITION LIMITÉE", w * 0.7, h * 0.45), "#ffd86b");
  }, 4),
  sticker("st-hot", "HOT", (ctx, w, h) => {
    const s = Math.min(w, h) / 2;
    starPath(ctx, w / 2, h / 2, 12, s, s * 0.7);
    ctx.fillStyle = "#ff3d00";
    ctx.fill();
    text(ctx, "HOT", w / 2, h / 2, s * 0.55, "#fff", "#8a1500");
  }),
  sticker("st-heart", "Cœur", (ctx, w, h) => {
    const s = Math.min(w, h);
    const heart = (k: number) => {
      ctx.save();
      ctx.translate(w / 2, h / 2 + s * 0.05);
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.35);
      ctx.bezierCurveTo(-s * 0.55, 0, -s * 0.35, -s * 0.45, 0, -s * 0.2);
      ctx.bezierCurveTo(s * 0.35, -s * 0.45, s * 0.55, 0, 0, s * 0.35);
      ctx.restore();
    };
    heart(1);
    ctx.fillStyle = "#fff";
    ctx.fill();
    heart(0.85);
    ctx.fillStyle = "#ff2d6f";
    ctx.fill();
  }),
  sticker("st-star", "Étoile", (ctx, w, h) => {
    const s = Math.min(w, h) / 2;
    starPath(ctx, w / 2, h / 2 + s * 0.05, 5, s, s * 0.45);
    ctx.fillStyle = "#fff";
    ctx.fill();
    starPath(ctx, w / 2, h / 2 + s * 0.05, 5, s * 0.84, s * 0.38);
    ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "gold");
    ctx.fill();
  }),
];

// ---------- logos ----------

function logo(id: string, name: string, draw: BuiltinAsset["draw"], aspect = 1): BuiltinAsset {
  return { id, name, category: "Logos", placement: "center", aspect, draw };
}

const logos: BuiltinAsset[] = [
  logo("logo-shield", "Écusson TCG", (ctx, w, h) => {
    const shield = (k: number) => {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.moveTo(-w * 0.45, -h * 0.45);
      ctx.lineTo(w * 0.45, -h * 0.45);
      ctx.lineTo(w * 0.45, h * 0.05);
      ctx.quadraticCurveTo(w * 0.4, h * 0.35, 0, h * 0.5);
      ctx.quadraticCurveTo(-w * 0.4, h * 0.35, -w * 0.45, h * 0.05);
      ctx.closePath();
      ctx.restore();
    };
    shield(1);
    ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "gold");
    ctx.fill();
    shield(0.86);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#5b2bd6");
    g.addColorStop(1, "#24104f");
    ctx.fillStyle = g;
    ctx.fill();
    text(ctx, "TCG", w / 2, h * 0.45, h * 0.3, metalGradient(ctx, 0, h * 0.3, 0, h * 0.6, "gold"), "#1a0b3a");
  }, 0.85),
  logo("logo-medal", "Médaillon étoile", (ctx, w, h) => {
    const r = Math.min(w, h) / 2;
    ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "gold");
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#7a1020";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r * 0.84, 0, TAU);
    ctx.fill();
    starPath(ctx, w / 2, h / 2, 5, r * 0.62, r * 0.27);
    ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "gold");
    ctx.fill();
  }),
  logo("logo-banner", "Ruban CARD SHOP", (ctx, w, h) => {
    const tail = w * 0.08;
    ctx.fillStyle = "#8a0f1d";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      const x = s < 0 ? 0 : w;
      ctx.moveTo(x, h * 0.3);
      ctx.lineTo(x - s * tail * 1.6, h * 0.3);
      ctx.lineTo(x - s * tail * 1.6, h * 0.95);
      ctx.lineTo(x, h * 0.95);
      ctx.lineTo(x - s * tail * 0.6, h * 0.62);
      ctx.closePath();
      ctx.fill();
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#ff3b4e");
    g.addColorStop(1, "#c3122a");
    ctx.fillStyle = g;
    roundRect(ctx, tail, h * 0.1, w - tail * 2, h * 0.7, h * 0.08);
    ctx.fill();
    text(ctx, "CARD SHOP", w / 2, h * 0.45, fitText(ctx, "CARD SHOP", w * 0.7, h * 0.4), "#fff", "#7a0a17");
  }, 3.2),
  logo("logo-booster", "Logo BOOSTER", (ctx, w, h) => {
    ctx.fillStyle = "#101018";
    roundRect(ctx, 0, 0, w, h, h * 0.3);
    ctx.fill();
    ctx.strokeStyle = rainbow(ctx, 0, 0, w, 0, 1);
    ctx.lineWidth = h * 0.08;
    roundRect(ctx, h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12, h * 0.25);
    ctx.stroke();
    text(ctx, "BOOSTER", w / 2, h / 2, fitText(ctx, "BOOSTER", w * 0.75, h * 0.5), rainbow(ctx, 0, 0, w, 0, 1));
  }, 3),
  logo("logo-crown", "Couronne", (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(w * 0.05, h * 0.85);
    ctx.lineTo(w * 0.05, h * 0.3);
    ctx.lineTo(w * 0.3, h * 0.55);
    ctx.lineTo(w * 0.5, h * 0.12);
    ctx.lineTo(w * 0.7, h * 0.55);
    ctx.lineTo(w * 0.95, h * 0.3);
    ctx.lineTo(w * 0.95, h * 0.85);
    ctx.closePath();
    ctx.fillStyle = metalGradient(ctx, 0, 0, w, h, "gold");
    ctx.fill();
    ctx.lineWidth = Math.min(w, h) * 0.03;
    ctx.strokeStyle = "#6b4a08";
    ctx.stroke();
    for (const [x, c] of [[0.3, "#e3122c"], [0.5, "#2563eb"], [0.7, "#16a34a"]] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(w * x, h * 0.72, Math.min(w, h) * 0.06, 0, TAU);
      ctx.fill();
    }
  }, 1.3),
  logo("logo-bolt", "Emblème éclair", (ctx, w, h) => {
    const r = Math.min(w, h) / 2;
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r);
    g.addColorStop(0, "#3b82f6");
    g.addColorStop(1, "#1e1b4b");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * 0.56, h * 0.12);
    ctx.lineTo(w * 0.3, h * 0.55);
    ctx.lineTo(w * 0.48, h * 0.55);
    ctx.lineTo(w * 0.42, h * 0.88);
    ctx.lineTo(w * 0.72, h * 0.42);
    ctx.lineTo(w * 0.53, h * 0.42);
    ctx.closePath();
    ctx.fillStyle = "#ffd400";
    ctx.fill();
  }),
];

// ---------- icônes (symboles d'énergie dans une pastille) ----------

const ICONS: [string, string, LucideIcon, string][] = [
  ["Feu", "fire", Flame, "#e8461e"],
  ["Eau", "water", Droplet, "#1d7fe0"],
  ["Plante", "grass", Leaf, "#2f9e44"],
  ["Électrique", "electric", Zap, "#f2b705"],
  ["Glace", "ice", Snowflake, "#45b8d8"],
  ["Psy", "psychic", Brain, "#c2329a"],
  ["Ténèbres", "dark", Moon, "#3b3355"],
  ["Lumière", "light", Sun, "#f59f00"],
  ["Roche", "rock", Mountain, "#8c6a43"],
  ["Vent", "wind", Wind, "#74b49b"],
  ["Poison", "poison", Skull, "#7b3fb0"],
  ["Combat", "fighting", Swords, "#b3412c"],
  ["Défense", "shield", Shield, "#5b6b84"],
  ["Cœur", "heart", Heart, "#e03170"],
  ["Étoile", "star", Star, "#d4a10b"],
  ["Couronne", "crown", Crown, "#b8860b"],
  ["Magie", "sparkles", Sparkles, "#7c3aed"],
  ["Gemme", "gem", Gem, "#0ea5a4"],
];

const icones: BuiltinAsset[] = ICONS.map(([name, id, icon, color]) => ({
  id: `icon-${id}`,
  name,
  category: "Icônes",
  placement: "center" as const,
  aspect: 1,
  draw: async (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const r = Math.min(w, h) / 2;
    const g = ctx.createRadialGradient(w / 2 - r * 0.3, h / 2 - r * 0.3, 0, w / 2, h / 2, r);
    g.addColorStop(0, lighten(color, 0.45));
    g.addColorStop(1, color);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r * 0.9, 0, TAU);
    ctx.fill();
    const img = await iconImage(icon, "#ffffff", 2.2);
    const s = r * 1.15;
    ctx.drawImage(img, w / 2 - s / 2, h / 2 - s / 2, s, s);
  },
}));

export const BUILTIN_ASSETS: BuiltinAsset[] = [...logos, ...stickers, ...effets, ...holo, ...textures, ...icones, ...cadres];

/** Dessine un asset dans un canvas neuf (w × h). */
export async function renderAsset(a: BuiltinAsset, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  await a.draw(ctx, c.width, c.height);
  return c;
}

/** Taille de rendu d'un asset centré dans un document w × h (≈ 45 % du côté le plus court). */
export function centeredSize(a: BuiltinAsset, w: number, h: number, scale = 0.45) {
  const aspect = a.aspect ?? 1;
  let ah = Math.min(w, h) * scale;
  let aw = ah * aspect;
  if (aw > w * 0.9) {
    aw = w * 0.9;
    ah = aw / aspect;
  }
  return { w: aw, h: ah };
}

const thumbs = new Map<string, string>();
/** Miniature (data URL) d'un asset intégré. */
export async function assetThumb(a: BuiltinAsset, size = 160) {
  const hit = thumbs.get(a.id);
  if (hit) return hit;
  let w = size;
  let h = size;
  if (a.placement === "center" && a.aspect && a.aspect !== 1) {
    if (a.aspect > 1) h = size / a.aspect;
    else w = size * a.aspect;
  }
  if (a.category === "Cadres") w = size * 0.72;
  const c = await renderAsset(a, w, h);
  let url: string;
  if (a.blend && a.blend !== "source-over" && a.category !== "Textures") {
    // Aperçu des calques de fusion sur un fond neutre pour qu'ils se voient.
    const bg = document.createElement("canvas");
    bg.width = c.width;
    bg.height = c.height;
    const b = bg.getContext("2d")!;
    const g = b.createLinearGradient(0, 0, c.width, c.height);
    g.addColorStop(0, "#2b2f45");
    g.addColorStop(1, "#5a4a7a");
    b.fillStyle = g;
    b.fillRect(0, 0, c.width, c.height);
    b.globalCompositeOperation = a.blend as GlobalCompositeOperation;
    b.globalAlpha = a.opacity ?? 1;
    b.drawImage(c, 0, 0);
    url = bg.toDataURL();
  } else url = c.toDataURL();
  thumbs.set(a.id, url);
  return url;
}
