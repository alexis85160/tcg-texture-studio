/**
 * Phase 15 : matériau PBR complet. Les cartes (normal, height, roughness,
 * metallic, AO) sont générées depuis la texture ou importées, puis partagées
 * entre l'éditeur PBR et la vue 3D.
 */
import { runFilter } from "./compute";
import { filterDefaults, findFilter, PBR_FILTER, type FilterParams, type PbrKind } from "./kernels";

export interface PbrMap {
  canvas: HTMLCanvasElement;
  /** "generated" : recalculée depuis la texture ; "file" : image importée. */
  source: "generated" | "file";
  enabled: boolean;
}

export interface PbrState {
  maps: Partial<Record<PbrKind, PbrMap>>;
  params: Record<PbrKind, FilterParams>;
  /** Réglages du matériau 3D. */
  normalScale: number;
  bumpScale: number;
  aoIntensity: number;
  version: number;
}

const PREFS = "ttsu.pbr";

function initialParams(): Record<PbrKind, FilterParams> {
  const out = {} as Record<PbrKind, FilterParams>;
  let saved: Partial<Record<PbrKind, FilterParams>> = {};
  try {
    saved = JSON.parse(localStorage.getItem(PREFS) ?? "{}");
  } catch {
    /* préférences facultatives */
  }
  for (const [kind, id] of Object.entries(PBR_FILTER) as [PbrKind, string][]) out[kind] = { ...filterDefaults(findFilter(id)!), ...(saved[kind] ?? {}) };
  return out;
}

let state: PbrState = { maps: {}, params: initialParams(), normalScale: 1, bumpScale: 0, aoIntensity: 1, version: 0 };
const listeners = new Set<() => void>();

export function pbrState() {
  return state;
}

export function subscribePbr(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function updatePbr(patch: Partial<PbrState>) {
  state = { ...state, ...patch, version: state.version + 1 };
  if (patch.params) localStorage.setItem(PREFS, JSON.stringify(state.params));
  listeners.forEach((f) => f());
}

export function imageToCanvas(img: ImageData) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d")!.putImageData(img, 0, 0);
  return c;
}

/** Calcule une carte depuis l'image (GPU si possible). */
export async function generateMap(kind: PbrKind, source: ImageData, params: FilterParams) {
  const r = await runFilter(source, PBR_FILTER[kind], params);
  return { canvas: imageToCanvas(r.image), engine: r.engine, ms: r.ms };
}

/** Retire toutes les cartes (nouveau document). */
export function clearPbr() {
  if (Object.keys(state.maps).length) updatePbr({ maps: {} });
}
