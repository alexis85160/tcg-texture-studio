/**
 * Phase 14 : répartit les calculs lourds.
 * - Filtres : GPU (WebGPU) d'abord, sinon un worker, sinon le fil principal.
 * - Effets : un worker (OffscreenCanvas), sinon le fil principal.
 * Plusieurs workers tournent en parallèle (vignettes de la galerie d'effets).
 */
import { runIn, type Box, type Effect, type EffectOutput, type ParamValue } from "./effects";
import { gpuEnabled, gpuRun } from "./gpu";
import { findFilter, type FilterParams } from "./kernels";
import { encodePng, optimizePng, type OptimizeResult, type PngKind } from "./png";

let enabled = true;
const pool: { worker: Worker; busy: number }[] = [];
let broken = false;
let nextId = 1;
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; slot: { busy: number } }>();

/** Nombre de workers : un par cœur, en laissant un cœur à l'interface (2 à 6). */
export const WORKER_COUNT = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));

export function setWorkersEnabled(on: boolean) {
  enabled = on;
}

export function workersEnabled() {
  return enabled && !broken && typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
}

function spawn() {
  const worker = new Worker(new URL("./compute.worker.ts", import.meta.url), { type: "module" });
  const slot = { worker, busy: 0 };
  worker.onmessage = (ev: MessageEvent<{ id: number; error?: string }>) => {
    const w = waiting.get(ev.data.id);
    if (!w) return;
    waiting.delete(ev.data.id);
    w.slot.busy--;
    if (ev.data.error) w.reject(new Error(ev.data.error));
    else w.resolve(ev.data);
  };
  worker.onerror = (ev) => {
    // Worker impossible à lancer : on n'essaie plus, tout passe sur le fil principal.
    ev.preventDefault();
    broken = true;
    for (const [id, w] of waiting) {
      if (w.slot === slot) {
        waiting.delete(id);
        w.reject(new Error("worker"));
      }
    }
  };
  pool.push(slot);
  return slot;
}

function post<T>(msg: object, transfer: Transferable[]): Promise<T> {
  let slot = pool.find((s) => s.busy === 0);
  if (!slot && pool.length < WORKER_COUNT) slot = spawn();
  slot ??= pool.reduce((a, b) => (a.busy <= b.busy ? a : b));
  const id = nextId++;
  slot.busy++;
  const s = slot;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject, slot: s });
    s.worker.postMessage({ ...msg, id }, transfer);
  });
}

function toCanvas(b: ImageBitmap) {
  const c = document.createElement("canvas");
  c.width = b.width;
  c.height = b.height;
  c.getContext("2d")!.drawImage(b, 0, 0);
  b.close();
  return c;
}

/** Calcule un effet sans figer l'interface. Même résultat que `runIn`. */
export async function runEffectAsync(src: HTMLCanvasElement, box: Box | null, effect: Effect, params: Record<string, ParamValue>, seed: number): Promise<EffectOutput & { box: Box }> {
  if (workersEnabled()) {
    try {
      const bitmap = await createImageBitmap(src);
      const r = await post<{ bitmap: ImageBitmap; blend: GlobalCompositeOperation; opacity: number; box: Box }>(
        { kind: "effect", bitmap, box, effect: effect.id, params, seed },
        [bitmap],
      );
      return { canvas: toCanvas(r.bitmap), blend: r.blend, opacity: r.opacity, box: r.box };
    } catch (e) {
      if (!broken) throw e;
    }
  }
  return runIn(src, box, effect, params, seed);
}

export type Engine = "gpu" | "worker" | "main";

export interface FilterResult {
  image: ImageData;
  engine: Engine;
  ms: number;
}

/** Applique un filtre lourd : GPU, sinon worker, sinon fil principal. */
export async function runFilter(img: ImageData, id: string, params: FilterParams, prefer: Engine | "auto" = "auto"): Promise<FilterResult> {
  const f = findFilter(id);
  if (!f) throw new Error(`Filtre inconnu : ${id}`);
  const t0 = performance.now();
  if ((prefer === "auto" || prefer === "gpu") && gpuEnabled()) {
    const out = await gpuRun(img, f.passes(params));
    if (out) return { image: out, engine: "gpu", ms: performance.now() - t0 };
  }
  if ((prefer === "auto" || prefer === "worker") && workersEnabled()) {
    try {
      const copy = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
      const r = await post<{ image: ImageData }>({ kind: "filter", image: copy, filter: id, params }, [copy.data.buffer]);
      return { image: r.image, engine: "worker", ms: performance.now() - t0 };
    } catch (e) {
      if (!broken) throw e;
    }
  }
  return { image: f.cpu(img, params), engine: "main", ms: performance.now() - t0 };
}

export const ENGINE_LABEL: Record<Engine, string> = {
  gpu: "carte graphique (WebGPU)",
  worker: "processeur, en arrière-plan",
  main: "processeur",
};

/** Petit test de vitesse pour les Paramètres : flou de 8 px sur une image de 1024². */
export async function benchmark(): Promise<{ engine: Engine; ms: number }[]> {
  const n = 1024;
  const img = new ImageData(n, n);
  for (let i = 0; i < img.data.length; i++) img.data[i] = (i * 2654435761) >>> 24;
  const out: { engine: Engine; ms: number }[] = [];
  for (const e of ["gpu", "worker", "main"] as Engine[]) {
    if (e === "gpu" && !gpuEnabled()) continue;
    if (e === "worker" && !workersEnabled()) continue;
    // Premier passage pour compiler / lancer, puis mesure.
    if (e !== "main") await runFilter(img, "blur", { radius: 4 }, e);
    const r = await runFilter(img, "blur", { radius: 16 }, e);
    if (r.engine === e) out.push({ engine: e, ms: r.ms });
  }
  return out;
}

/** Phase 15 : PNG compressé au mieux, sans perte (en arrière-plan si possible). */
export async function encodePngAsync(img: ImageData): Promise<{ bytes: Uint8Array; kind: PngKind }> {
  if (workersEnabled()) {
    try {
      const copy = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
      const r = await post<{ bytes: Uint8Array; pngKind: PngKind }>({ kind: "png", image: copy }, [copy.data.buffer]);
      return { bytes: r.bytes, kind: r.pngKind };
    } catch (e) {
      if (!broken) throw e;
    }
  }
  return encodePng(img);
}

/** Phase 15 : recompresse un PNG du mod (vérifié pixel par pixel). */
export async function optimizePngAsync(bytes: Uint8Array): Promise<OptimizeResult> {
  if (workersEnabled()) {
    try {
      const copy = bytes.slice();
      return (await post<{ result: OptimizeResult }>({ kind: "optimize", bytes: copy }, [copy.buffer])).result;
    } catch (e) {
      if (!broken) throw e;
    }
  }
  return optimizePng(bytes);
}
