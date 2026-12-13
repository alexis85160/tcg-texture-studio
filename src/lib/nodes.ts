/**
 * Phase 15 : éditeur nodal. Une recette de texture sous forme de graphe :
 * des sources (texture, couleur, bruit, dégradé), des traitements (réglages,
 * filtres, effets, PBR…) et des mélanges, jusqu'au nœud Sortie.
 */
import { runEffectAsync, runFilter } from "./compute";
import { defaults as effectDefaults, EFFECTS } from "./effects";
import { FILTERS } from "./kernels";

export type PValue = number | string | boolean;

export interface NodeParam {
  key: string;
  name: string;
  kind: "range" | "select" | "color" | "check";
  min?: number;
  max?: number;
  step?: number;
  def: PValue;
  options?: { value: string; label: string }[];
}

export interface GNode {
  id: string;
  type: string;
  x: number;
  y: number;
  params: Record<string, PValue>;
}

export interface GEdge {
  from: string;
  to: string;
  port: number;
}

export interface Graph {
  nodes: GNode[];
  edges: GEdge[];
}

export interface EvalContext {
  w: number;
  h: number;
  /** Image visible du document et calque actif, à la taille de travail. */
  visible: HTMLCanvasElement;
  layer: HTMLCanvasElement | null;
  /** Change quand le document change : tout est recalculé. */
  version: number;
}

type Img = HTMLCanvasElement;

export interface NodeDef {
  type: string;
  name: string;
  group: "Sources" | "Traitements" | "Mélanges" | "Sortie";
  inputs: string[];
  params: NodeParam[];
  run: (inputs: (Img | null)[], p: Record<string, PValue>, ctx: EvalContext) => Promise<Img> | Img;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}
const g2 = (c: Img) => c.getContext("2d", { willReadFrequently: true })!;

function blank(ctx: EvalContext) {
  return canvas(ctx.w, ctx.h);
}

function copy(src: Img | null, ctx: EvalContext, filter = "none") {
  const c = blank(ctx);
  if (src) {
    const g = g2(c);
    g.filter = filter;
    g.drawImage(src, 0, 0, ctx.w, ctx.h);
    g.filter = "none";
  }
  return c;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const BLENDS: { value: string; label: string }[] = [
  ["source-over", "Normal"],
  ["multiply", "Produit"],
  ["screen", "Superposition claire (écran)"],
  ["overlay", "Incrustation"],
  ["soft-light", "Lumière douce"],
  ["hard-light", "Lumière crue"],
  ["color-dodge", "Densité couleur −"],
  ["color-burn", "Densité couleur +"],
  ["darken", "Obscurcir"],
  ["lighten", "Éclaircir"],
  ["difference", "Différence"],
  ["hue", "Teinte"],
  ["saturation", "Saturation"],
  ["color", "Couleur"],
  ["luminosity", "Luminosité"],
].map(([value, label]) => ({ value, label }));

export const NODE_DEFS: NodeDef[] = [
  {
    type: "source",
    name: "Texture",
    group: "Sources",
    inputs: [],
    params: [
      {
        key: "from",
        name: "Image",
        kind: "select",
        def: "visible",
        options: [
          { value: "visible", label: "Image visible" },
          { value: "layer", label: "Calque actif" },
        ],
      },
    ],
    run: (_i, p, ctx) => copy(p.from === "layer" ? ctx.layer : ctx.visible, ctx),
  },
  {
    type: "color",
    name: "Couleur unie",
    group: "Sources",
    inputs: [],
    params: [{ key: "color", name: "Couleur", kind: "color", def: "#7a3cff" }],
    run: (_i, p, ctx) => {
      const c = blank(ctx);
      const g = g2(c);
      g.fillStyle = String(p.color);
      g.fillRect(0, 0, c.width, c.height);
      return c;
    },
  },
  {
    type: "noise",
    name: "Bruit",
    group: "Sources",
    inputs: [],
    params: [
      { key: "scale", name: "Taille des motifs", kind: "range", min: 1, max: 100, def: 20, step: 1 },
      { key: "octaves", name: "Détails", kind: "range", min: 1, max: 6, def: 4, step: 1 },
      { key: "contrast", name: "Contraste", kind: "range", min: 20, max: 300, def: 120, step: 1 },
      { key: "seed", name: "Tirage", kind: "range", min: 1, max: 999, def: 7, step: 1 },
    ],
    run: (_i, p, ctx) => {
      const c = blank(ctx);
      const g = g2(c);
      g.fillStyle = "#808080";
      g.fillRect(0, 0, c.width, c.height);
      const r = rng(Number(p.seed));
      // Taille relative à l'image : même rendu en aperçu et en taille réelle.
      const base = (Math.max(ctx.w, ctx.h) * Number(p.scale)) / 200;
      let amp = 0.5;
      for (let o = 0; o < Number(p.octaves); o++) {
        const s = Math.max(1, base / 2 ** o);
        const cw = Math.max(2, Math.ceil(ctx.w / s) + 1);
        const ch = Math.max(2, Math.ceil(ctx.h / s) + 1);
        const small = canvas(cw, ch);
        const d = g2(small).createImageData(cw, ch);
        for (let i = 0; i < cw * ch; i++) {
          const v = Math.round(r() * 255);
          d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v;
          d.data[i * 4 + 3] = 255;
        }
        g2(small).putImageData(d, 0, 0);
        g.globalAlpha = amp;
        g.imageSmoothingQuality = "high";
        g.drawImage(small, 0, 0, cw * s, ch * s);
        amp *= 0.55;
      }
      g.globalAlpha = 1;
      return copy(c, ctx, `contrast(${p.contrast}%)`);
    },
  },
  {
    type: "gradient",
    name: "Dégradé",
    group: "Sources",
    inputs: [],
    params: [
      {
        key: "shape",
        name: "Forme",
        kind: "select",
        def: "linear",
        options: [
          { value: "linear", label: "Linéaire" },
          { value: "radial", label: "Radial" },
        ],
      },
      { key: "a", name: "Couleur 1", kind: "color", def: "#ffd34d" },
      { key: "b", name: "Couleur 2", kind: "color", def: "#3a1470" },
      { key: "angle", name: "Angle", kind: "range", min: 0, max: 360, def: 90, step: 1 },
    ],
    run: (_i, p, ctx) => {
      const c = blank(ctx);
      const g = g2(c);
      const { w, h } = ctx;
      let grad: CanvasGradient;
      if (p.shape === "radial") grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
      else {
        const a = (Number(p.angle) * Math.PI) / 180;
        const R = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2;
        grad = g.createLinearGradient(w / 2 - Math.cos(a) * R, h / 2 - Math.sin(a) * R, w / 2 + Math.cos(a) * R, h / 2 + Math.sin(a) * R);
      }
      grad.addColorStop(0, String(p.a));
      grad.addColorStop(1, String(p.b));
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      return c;
    },
  },
  {
    type: "adjust",
    name: "Réglages de couleur",
    group: "Traitements",
    inputs: ["Image"],
    params: [
      { key: "brightness", name: "Luminosité", kind: "range", min: 0, max: 200, def: 100, step: 1 },
      { key: "contrast", name: "Contraste", kind: "range", min: 0, max: 200, def: 100, step: 1 },
      { key: "saturation", name: "Saturation", kind: "range", min: 0, max: 300, def: 100, step: 1 },
      { key: "hue", name: "Teinte", kind: "range", min: -180, max: 180, def: 0, step: 1 },
    ],
    run: ([a], p, ctx) => copy(a, ctx, `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturation}%) hue-rotate(${p.hue}deg)`),
  },
  {
    type: "bw",
    name: "Noir et blanc",
    group: "Traitements",
    inputs: ["Image"],
    params: [{ key: "invert", name: "Inverser", kind: "check", def: false }],
    run: ([a], p, ctx) => copy(a, ctx, p.invert ? "grayscale(1) invert(1)" : "grayscale(1)"),
  },
  {
    type: "invert",
    name: "Inverser",
    group: "Traitements",
    inputs: ["Image"],
    params: [],
    run: ([a], _p, ctx) => copy(a, ctx, "invert(1)"),
  },
  {
    type: "filter",
    name: "Filtre",
    group: "Traitements",
    inputs: ["Image"],
    params: [
      { key: "filter", name: "Filtre", kind: "select", def: "blur", options: FILTERS.map((f) => ({ value: f.id, label: f.name })) },
      { key: "amount", name: "Réglage principal", kind: "range", min: 0, max: 100, def: 30, step: 1 },
    ],
    run: async ([a], p, ctx) => {
      if (!a) return blank(ctx);
      const f = FILTERS.find((x) => x.id === p.filter) ?? FILTERS[0];
      const params = Object.fromEntries(f.params.map((x) => [x.key, x.def]));
      const main = f.params[0];
      if (main) params[main.key] = main.min + ((main.max - main.min) * Number(p.amount)) / 100;
      // Le rayon en pixels suit la taille de travail (aperçu réduit).
      const src = g2(a).getImageData(0, 0, a.width, a.height);
      const r = await runFilter(src, f.id, params);
      const c = blank(ctx);
      g2(c).putImageData(r.image, 0, 0);
      return c;
    },
  },
  {
    type: "effect",
    name: "Effet",
    group: "Traitements",
    inputs: ["Image"],
    params: [
      { key: "effect", name: "Effet", kind: "select", def: "holo", options: EFFECTS.map((e) => ({ value: e.id, label: e.name })) },
      { key: "seed", name: "Tirage", kind: "range", min: 1, max: 999, def: 7, step: 1 },
    ],
    run: async ([a], p, ctx) => {
      const c = copy(a, ctx);
      if (!a) return c;
      const e = EFFECTS.find((x) => x.id === p.effect) ?? EFFECTS[0];
      const o = await runEffectAsync(c, null, e, effectDefaults(e), Number(p.seed));
      const g = g2(c);
      g.globalAlpha = o.opacity;
      g.globalCompositeOperation = o.blend;
      g.drawImage(o.canvas, o.box.x, o.box.y);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      return c;
    },
  },
  {
    type: "blend",
    name: "Mélange",
    group: "Mélanges",
    inputs: ["Dessous", "Dessus"],
    params: [
      { key: "mode", name: "Mode", kind: "select", def: "overlay", options: BLENDS },
      { key: "opacity", name: "Opacité", kind: "range", min: 0, max: 100, def: 60, step: 1 },
    ],
    run: ([a, b], p, ctx) => {
      const c = copy(a, ctx);
      if (b) {
        const g = g2(c);
        g.globalAlpha = Number(p.opacity) / 100;
        g.globalCompositeOperation = String(p.mode) as GlobalCompositeOperation;
        g.drawImage(b, 0, 0, ctx.w, ctx.h);
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
      }
      return c;
    },
  },
  {
    type: "mask",
    name: "Mélange par masque",
    group: "Mélanges",
    inputs: ["Image 1", "Image 2", "Masque"],
    params: [{ key: "invert", name: "Inverser le masque", kind: "check", def: false }],
    run: ([a, b, m], p, ctx) => {
      const c = copy(a, ctx);
      if (!b || !m) return c;
      // Le blanc du masque laisse voir l'image 2.
      const top = copy(b, ctx);
      const mk = copy(m, ctx, p.invert ? "grayscale(1) invert(1)" : "grayscale(1)");
      const md = g2(mk).getImageData(0, 0, ctx.w, ctx.h);
      const td = g2(top).getImageData(0, 0, ctx.w, ctx.h);
      for (let i = 0; i < td.data.length; i += 4) td.data[i + 3] = (td.data[i + 3] * md.data[i] * (md.data[i + 3] / 255)) / 255;
      g2(top).putImageData(td, 0, 0);
      g2(c).drawImage(top, 0, 0);
      return c;
    },
  },
  {
    type: "output",
    name: "Sortie",
    group: "Sortie",
    inputs: ["Image"],
    params: [],
    run: ([a], _p, ctx) => copy(a, ctx),
  },
];

export const nodeDef = (type: string) => NODE_DEFS.find((d) => d.type === type);

export function defaultParams(def: NodeDef): Record<string, PValue> {
  return Object.fromEntries(def.params.map((p) => [p.key, p.def]));
}

let counter = 0;
export function makeNode(type: string, x: number, y: number): GNode {
  const def = nodeDef(type)!;
  return { id: `n${Date.now().toString(36)}${(counter++).toString(36)}`, type, x, y, params: defaultParams(def) };
}

export function defaultGraph(): Graph {
  const src = { ...makeNode("source", 10, 48), id: "src" };
  const fx = { ...makeNode("effect", 185, 48), id: "fx" };
  const noise = { ...makeNode("noise", 10, 290), id: "noise" };
  const blend = { ...makeNode("blend", 185, 290), id: "blend" };
  blend.params.mode = "soft-light";
  blend.params.opacity = 35;
  const out = { ...makeNode("output", 355, 170), id: "out" };
  return {
    nodes: [src, fx, noise, blend, out],
    edges: [
      { from: "src", to: "fx", port: 0 },
      { from: "fx", to: "blend", port: 0 },
      { from: "noise", to: "blend", port: 1 },
      { from: "blend", to: "out", port: 0 },
    ],
  };
}

/** Un lien de plus ne doit pas créer de boucle. */
export function createsCycle(g: Graph, from: string, to: string) {
  const seen = new Set<string>();
  const stack = [to];
  while (stack.length) {
    const n = stack.pop()!;
    if (n === from) return true;
    if (seen.has(n)) continue;
    seen.add(n);
    for (const e of g.edges) if (e.from === n) stack.push(e.to);
  }
  return false;
}

/**
 * Calcule le graphe. `cache` garde les résultats des nœuds dont rien n'a
 * changé (réglages et entrées), pour un aperçu rapide.
 */
export async function evaluate(g: Graph, ctx: EvalContext, cache: Map<string, { key: string; img: Img }>): Promise<Map<string, Img>> {
  const out = new Map<string, Img>();
  const keys = new Map<string, string>();
  const visiting = new Set<string>();
  const run = async (id: string): Promise<Img | null> => {
    if (out.has(id)) return out.get(id)!;
    if (visiting.has(id)) return null;
    visiting.add(id);
    const n = g.nodes.find((x) => x.id === id);
    const def = n && nodeDef(n.type);
    if (!n || !def) return null;
    const inputs: (Img | null)[] = [];
    const inKeys: string[] = [];
    for (let i = 0; i < def.inputs.length; i++) {
      const e = g.edges.find((x) => x.to === id && x.port === i);
      inputs.push(e ? await run(e.from) : null);
      inKeys.push(e ? (keys.get(e.from) ?? "?") : "-");
    }
    const key = `${n.type}|${JSON.stringify(n.params)}|${inKeys.join(",")}|${ctx.w}x${ctx.h}|${ctx.version}`;
    const hit = cache.get(id);
    const img = hit && hit.key === key ? hit.img : await def.run(inputs, n.params, ctx);
    cache.set(id, { key, img });
    keys.set(id, key);
    out.set(id, img);
    return img;
  };
  for (const n of g.nodes) await run(n.id);
  return out;
}

const KEY = "ttsu.nodes";
export function loadGraph(): Graph {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (g && Array.isArray(g.nodes) && Array.isArray(g.edges)) return g;
  } catch {
    /* graphe par défaut */
  }
  return defaultGraph();
}
export function saveGraph(g: Graph) {
  localStorage.setItem(KEY, JSON.stringify(g));
}
