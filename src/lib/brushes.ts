/**
 * Phase 15 : pinceaux procéduraux. Chaque pointe est dessinée par le code
 * (pas d'image), en quelques variantes tirées au hasard à chaque touche, avec
 * variations de taille, d'angle, de position et de couleur.
 */

export type BrushTip = "round" | "chalk" | "grain" | "bristle" | "splatter" | "sparkle" | "square" | "leaf";

export const BRUSH_TIPS: { id: BrushTip; name: string; desc: string }[] = [
  { id: "round", name: "Rond", desc: "Pinceau classique." },
  { id: "chalk", name: "Craie", desc: "Bord rugueux et trous, comme une craie ou un pastel." },
  { id: "grain", name: "Grain", desc: "Points fins : usure, poussière, texture de papier." },
  { id: "bristle", name: "Poils", desc: "Traces de poils de pinceau, pour la peinture et le bois." },
  { id: "splatter", name: "Éclaboussures", desc: "Gouttes dispersées : peinture, boue, sang." },
  { id: "sparkle", name: "Paillettes", desc: "Étoiles brillantes, parfaites pour les cartes holo." },
  { id: "square", name: "Carré", desc: "Pointe carrée nette." },
  { id: "leaf", name: "Feuille", desc: "Forme allongée, pour végétation et écailles." },
];

const VARIANTS = 4;
const cache = new Map<string, HTMLCanvasElement[]>();

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Forme de la pointe : masque blanc sur fond transparent, size × size. */
function drawTip(tip: BrushTip, size: number, hardness: number, seed: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = size / 2;
  const rand = rng(seed * 7919 + size);
  g.fillStyle = "#fff";
  g.strokeStyle = "#fff";
  switch (tip) {
    case "chalk":
    case "grain": {
      const img = g.createImageData(size, size);
      const density = tip === "grain" ? 0.12 + hardness * 0.35 : 0.55 + hardness * 0.35;
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
          if (d > 1) continue;
          const edge = tip === "chalk" ? 1 - Math.max(0, (d - 0.6) / 0.4) * rand() : 1;
          if (rand() < density * edge) img.data[(y * size + x) * 4 + 3] = tip === "grain" ? 255 : 150 + rand() * 105;
          img.data[(y * size + x) * 4] = img.data[(y * size + x) * 4 + 1] = img.data[(y * size + x) * 4 + 2] = 255;
        }
      g.putImageData(img, 0, 0);
      break;
    }
    case "bristle": {
      const n = Math.max(6, Math.round(size / 3));
      g.lineCap = "round";
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * (size / n) + (rand() - 0.5) * 2;
        g.globalAlpha = 0.35 + rand() * 0.65;
        g.lineWidth = Math.max(0.6, (size / n) * (0.4 + rand() * 0.5));
        g.beginPath();
        g.moveTo(x, size * (0.1 + rand() * 0.15));
        g.lineTo(x + (rand() - 0.5) * 2, size * (0.75 + rand() * 0.2));
        g.stroke();
      }
      break;
    }
    case "splatter": {
      const n = 6 + Math.round(rand() * 10);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * r * 0.85;
        const rr = Math.max(0.6, r * (i === 0 ? 0.35 : 0.04 + rand() * 0.14));
        g.beginPath();
        g.arc(r + Math.cos(a) * (i === 0 ? 0 : d), r + Math.sin(a) * (i === 0 ? 0 : d), rr, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case "sparkle": {
      const glow = g.createRadialGradient(r, r, 0, r, r, r * 0.45);
      glow.addColorStop(0, "rgba(255,255,255,1)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = glow;
      g.fillRect(0, 0, size, size);
      g.fillStyle = "#fff";
      const arm = r * (0.85 + rand() * 0.15);
      const thin = Math.max(0.6, r * (0.06 + (1 - hardness) * 0.06));
      for (const [dx, dy, k] of [
        [1, 0, 1],
        [0, 1, 1],
        [0.7, 0.7, 0.45],
        [0.7, -0.7, 0.45],
      ]) {
        g.beginPath();
        g.moveTo(r + dx * arm * k, r + dy * arm * k);
        g.lineTo(r + dy * thin, r - dx * thin);
        g.lineTo(r - dx * arm * k, r - dy * arm * k);
        g.lineTo(r - dy * thin, r + dx * thin);
        g.closePath();
        g.fill();
      }
      break;
    }
    case "square": {
      const m = size * (1 - Math.max(0.5, hardness)) * 0.2;
      g.fillRect(m, m, size - 2 * m, size - 2 * m);
      break;
    }
    case "leaf": {
      g.beginPath();
      g.moveTo(r, size * 0.02);
      g.quadraticCurveTo(size * 0.95, r, r, size * 0.98);
      g.quadraticCurveTo(size * 0.05, r, r, size * 0.02);
      g.fill();
      g.globalCompositeOperation = "destination-out";
      g.lineWidth = Math.max(0.5, size * 0.03);
      g.beginPath();
      g.moveTo(r, size * 0.1);
      g.lineTo(r, size * 0.9);
      g.stroke();
      g.globalCompositeOperation = "source-over";
      break;
    }
    default: {
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, "#fff");
      grad.addColorStop(Math.max(0.01, hardness), "#fff");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
  }
  return c;
}

/** Une des variantes de la pointe (taille arrondie pour le cache). */
export function brushTip(tip: BrushTip, size: number, hardness: number): HTMLCanvasElement {
  const s = Math.max(4, Math.min(512, Math.round(size / 4) * 4));
  const key = `${tip}:${s}:${Math.round(hardness * 10)}`;
  let list = cache.get(key);
  if (!list) {
    list = Array.from({ length: VARIANTS }, (_, i) => drawTip(tip, s, hardness, i + 1));
    cache.set(key, list);
    if (cache.size > 64) cache.delete(cache.keys().next().value!);
  }
  return list[Math.floor(Math.random() * list.length)];
}

/** Couleur légèrement variée (teinte et luminosité), `amount` 0–1. */
export function jitterColor(hex: string, amount: number): string {
  if (amount <= 0) return hex;
  const n = parseInt(hex.slice(1), 16);
  let r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0;
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + (Math.random() - 0.5) * 80 * amount + 360) % 360;
  const l2 = Math.min(1, Math.max(0, l + (Math.random() - 0.5) * 0.4 * amount));
  const c = (1 - Math.abs(2 * l2 - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l2 - c / 2;
  [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** Réglages conseillés quand on choisit une pointe (modifiables ensuite). */
export const TIP_PRESETS: Record<BrushTip, { brushSpacing: number; brushSizeJitter: number; brushScatter: number; brushAngleJitter: number }> = {
  round: { brushSpacing: 25, brushSizeJitter: 0, brushScatter: 0, brushAngleJitter: 0 },
  chalk: { brushSpacing: 20, brushSizeJitter: 15, brushScatter: 5, brushAngleJitter: 100 },
  grain: { brushSpacing: 35, brushSizeJitter: 30, brushScatter: 30, brushAngleJitter: 100 },
  bristle: { brushSpacing: 8, brushSizeJitter: 0, brushScatter: 0, brushAngleJitter: 0 },
  splatter: { brushSpacing: 90, brushSizeJitter: 60, brushScatter: 80, brushAngleJitter: 100 },
  sparkle: { brushSpacing: 120, brushSizeJitter: 70, brushScatter: 90, brushAngleJitter: 30 },
  square: { brushSpacing: 15, brushSizeJitter: 0, brushScatter: 0, brushAngleJitter: 0 },
  leaf: { brushSpacing: 70, brushSizeJitter: 40, brushScatter: 50, brushAngleJitter: 100 },
};
