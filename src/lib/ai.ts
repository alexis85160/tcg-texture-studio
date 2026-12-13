/**
 * Phase 6 : IA en ligne (Stability AI) avec la clé de l'utilisateur.
 * Les appels passent par le backend Rust, qui garde la clé.
 */
import { invoke } from "@tauri-apps/api/core";

export type AiModel = "ultra" | "core" | "sd3.5-large" | "sd3.5-large-turbo" | "sd3.5-medium";

/** Coûts en crédits (1 crédit = 0,01 $), d'après la grille publique de Stability AI. */
export const MODELS: { id: AiModel; name: string; credits: number; desc: string }[] = [
  { id: "core", name: "Core", credits: 3, desc: "Rapide et pas cher, très bon pour l'essentiel." },
  { id: "ultra", name: "Ultra", credits: 8, desc: "La meilleure qualité, le plus de détails." },
  { id: "sd3.5-large", name: "SD 3.5 Large", credits: 6.5, desc: "Suit très bien les consignes longues." },
  { id: "sd3.5-large-turbo", name: "SD 3.5 Large Turbo", credits: 4, desc: "Large en plus rapide." },
  { id: "sd3.5-medium", name: "SD 3.5 Medium", credits: 3.5, desc: "Équilibre vitesse et qualité." },
];

export const COSTS = {
  erase: 5,
  inpaint: 5,
  outpaint: 4,
  replace: 5,
  recolor: 5,
  removeBg: 5,
  upFast: 2,
  upConservative: 40,
  upCreative: 60,
} as const;

export const STYLE_PRESETS: { id: string; name: string }[] = [
  { id: "", name: "Aucun" },
  { id: "digital-art", name: "Art numérique" },
  { id: "fantasy-art", name: "Fantasy" },
  { id: "anime", name: "Anime" },
  { id: "comic-book", name: "BD" },
  { id: "photographic", name: "Photo" },
  { id: "cinematic", name: "Cinéma" },
  { id: "3d-model", name: "Modèle 3D" },
  { id: "isometric", name: "Isométrique" },
  { id: "low-poly", name: "Low poly" },
  { id: "pixel-art", name: "Pixel art" },
  { id: "line-art", name: "Dessin au trait" },
  { id: "neon-punk", name: "Néon punk" },
  { id: "origami", name: "Origami" },
  { id: "modeling-compound", name: "Pâte à modeler" },
  { id: "analog-film", name: "Pellicule" },
  { id: "tile-texture", name: "Texture répétable" },
  { id: "enhance", name: "Améliorer" },
];

export const ASPECTS = ["1:1", "16:9", "21:9", "3:2", "5:4", "4:5", "2:3", "9:16", "9:21"] as const;

/** Format le plus proche des proportions données. */
export function closestAspect(w: number, h: number): string {
  const r = w / h;
  let best: string = "1:1";
  let d = Infinity;
  for (const a of ASPECTS) {
    const [x, y] = a.split(":").map(Number);
    const k = Math.abs(Math.log(x / y / r));
    if (k < d) {
      d = k;
      best = a;
    }
  }
  return best;
}

export const keyStatus = () => invoke<string | null>("ai_key_status");
export const setKey = (key: string) => invoke<void>("ai_set_key", { key });
export const balance = () => invoke<number>("ai_balance");

type Canvasish = CanvasImageSource & { width: number; height: number };

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Copie réduite (ou agrandie) pour rester dans les limites du service. */
export function fitPixels(img: Canvasish, maxPixels: number, minPixels = 4096): HTMLCanvasElement {
  const px = img.width * img.height;
  let k = 1;
  if (px > maxPixels) k = Math.sqrt(maxPixels / px);
  else if (px < minPixels) k = Math.sqrt(minPixels / px);
  const c = makeCanvas(Math.floor(img.width * k), Math.floor(img.height * k));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** Masque noir et blanc (blanc = zone à modifier) à partir d'une sélection. */
export function maskFrom(selection: Canvasish, w: number, h: number): HTMLCanvasElement {
  const c = makeCanvas(w, h);
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  g.drawImage(selection, 0, 0, w, h);
  return c;
}

async function toBase64(c: HTMLCanvasElement): Promise<string> {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("Image impossible à encoder.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Appelle une opération et renvoie l'image produite. */
export async function run(endpoint: string, fields: Record<string, string | number | undefined>, files: Record<string, HTMLCanvasElement> = {}): Promise<ImageBitmap> {
  const f: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== "") f[k] = String(v);
  const b: Record<string, string> = {};
  for (const [k, c] of Object.entries(files)) b[k] = await toBase64(c);
  const buf = await invoke<ArrayBuffer>("ai_call", { call: { endpoint, fields: f, files: b } });
  const bytes = new Uint8Array(buf);
  // Le service répond en PNG, JPEG ou WebP : le navigateur reconnaît le format.
  return createImageBitmap(new Blob([bytes as BlobPart]));
}

const E = "/v2beta/stable-image";

export function generate(o: { model: AiModel; prompt: string; negative?: string; aspect: string; style?: string; seed?: number; image?: HTMLCanvasElement; strength?: number }) {
  const endpoint = o.model === "ultra" ? `${E}/generate/ultra` : o.model === "core" ? `${E}/generate/core` : `${E}/generate/sd3`;
  const img = o.image && o.model !== "core" ? fitPixels(o.image, 1_000_000) : undefined;
  return run(
    endpoint,
    {
      prompt: o.prompt,
      negative_prompt: o.model === "sd3.5-large-turbo" ? undefined : o.negative,
      aspect_ratio: img ? undefined : o.aspect,
      style_preset: o.model === "core" || o.model.startsWith("sd3") ? o.style : undefined,
      seed: o.seed || undefined,
      model: o.model.startsWith("sd3") ? o.model : undefined,
      mode: o.model.startsWith("sd3") ? (img ? "image-to-image" : "text-to-image") : undefined,
      strength: img ? o.strength ?? 0.6 : undefined,
      output_format: "png",
    },
    img ? { image: img } : {},
  );
}

/** Limite des opérations d'édition : environ 9,4 mégapixels. */
const EDIT_MAX = 9_000_000;

export function erase(image: HTMLCanvasElement, mask: HTMLCanvasElement) {
  const i = fitPixels(image, EDIT_MAX);
  return run(`${E}/edit/erase`, { output_format: "png", grow_mask: 4 }, { image: i, mask: maskFrom(mask, i.width, i.height) });
}

export function inpaint(image: HTMLCanvasElement, mask: HTMLCanvasElement, prompt: string, negative?: string) {
  const i = fitPixels(image, EDIT_MAX);
  return run(`${E}/edit/inpaint`, { prompt, negative_prompt: negative, output_format: "png", grow_mask: 4 }, { image: i, mask: maskFrom(mask, i.width, i.height) });
}

export function outpaint(image: HTMLCanvasElement, d: { left: number; right: number; up: number; down: number }, prompt: string) {
  const i = fitPixels(image, EDIT_MAX);
  const k = i.width / image.width;
  const px = (v: number) => Math.min(2000, Math.round(v * k));
  return run(`${E}/edit/outpaint`, { prompt, left: px(d.left), right: px(d.right), up: px(d.up), down: px(d.down), output_format: "png" }, { image: i });
}

export function searchReplace(image: HTMLCanvasElement, search: string, prompt: string) {
  return run(`${E}/edit/search-and-replace`, { search_prompt: search, prompt, output_format: "png" }, { image: fitPixels(image, EDIT_MAX) });
}

export function searchRecolor(image: HTMLCanvasElement, select: string, prompt: string) {
  return run(`${E}/edit/search-and-recolor`, { select_prompt: select, prompt, output_format: "png" }, { image: fitPixels(image, EDIT_MAX) });
}

export function removeBackground(image: HTMLCanvasElement) {
  return run(`${E}/edit/remove-background`, { output_format: "png" }, { image: fitPixels(image, 4_000_000) });
}

export type UpscaleMode = "fast" | "conservative" | "creative";

export function upscale(image: HTMLCanvasElement, mode: UpscaleMode, prompt: string, creativity = 0.3) {
  // Ces trois opérations acceptent au plus 1 mégapixel en entrée.
  const i = fitPixels(image, 1_000_000, 1024);
  return run(
    `${E}/upscale/${mode}`,
    {
      prompt: mode === "fast" ? undefined : prompt || "clean, sharp, highly detailed game texture",
      creativity: mode === "creative" ? creativity : mode === "conservative" ? 0.35 : undefined,
      output_format: "png",
    },
    { image: i },
  );
}
