/**
 * Phase 14 : worker de calcul. Fait tourner les effets (avec OffscreenCanvas)
 * et les filtres processeur sans figer l'interface.
 */
import { EFFECTS, runIn, type Box, type ParamValue } from "./effects";
import { findFilter, type FilterParams } from "./kernels";
import { encodePng, optimizePng } from "./png";

type Job =
  | { id: number; kind: "effect"; bitmap: ImageBitmap; box: Box | null; effect: string; params: Record<string, ParamValue>; seed: number }
  | { id: number; kind: "filter"; image: ImageData; filter: string; params: FilterParams }
  | { id: number; kind: "png"; image: ImageData }
  | { id: number; kind: "optimize"; bytes: Uint8Array };

self.onmessage = (ev: MessageEvent<Job>) => {
  const job = ev.data;
  try {
    if (job.kind === "effect") {
      const effect = EFFECTS.find((e) => e.id === job.effect);
      if (!effect) throw new Error(`Effet inconnu : ${job.effect}`);
      const src = new OffscreenCanvas(job.bitmap.width, job.bitmap.height);
      src.getContext("2d")!.drawImage(job.bitmap, 0, 0);
      job.bitmap.close();
      const o = runIn(src as unknown as HTMLCanvasElement, job.box, effect, job.params, job.seed);
      const out = (o.canvas as unknown as OffscreenCanvas).transferToImageBitmap();
      (self as unknown as Worker).postMessage({ id: job.id, bitmap: out, blend: o.blend, opacity: o.opacity, box: o.box }, [out]);
    } else if (job.kind === "optimize") {
      const r = optimizePng(job.bytes);
      (self as unknown as Worker).postMessage({ id: job.id, result: r }, r.bytes ? [r.bytes.buffer] : []);
    } else if (job.kind === "png") {
      const r = encodePng(job.image);
      (self as unknown as Worker).postMessage({ id: job.id, bytes: r.bytes, pngKind: r.kind }, [r.bytes.buffer]);
    } else {
      const f = findFilter(job.filter);
      if (!f) throw new Error(`Filtre inconnu : ${job.filter}`);
      const out = f.cpu(job.image, job.params);
      (self as unknown as Worker).postMessage({ id: job.id, image: out }, [out.data.buffer]);
    }
  } catch (e) {
    (self as unknown as Worker).postMessage({ id: job.id, error: e instanceof Error ? e.message : String(e) });
  }
};
