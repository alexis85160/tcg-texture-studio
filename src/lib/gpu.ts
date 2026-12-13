/// <reference types="@webgpu/types" />
/**
 * Phase 14 : calcul des filtres lourds sur la carte graphique (WebGPU).
 * WebView2 (Edge) le prend en charge sous Windows 10 et 11 ; sinon on
 * retombe sur le processeur sans que l'utilisateur ait rien à faire.
 */
import { wgslProgram, type GpuPass } from "./kernels";

export interface GpuInfo {
  ok: boolean;
  name: string;
  maxPixels: number;
}

let devicePromise: Promise<{ device: GPUDevice; info: GpuInfo } | null> | null = null;
let disabled = false;
const pipelines = new Map<string, GPUComputePipeline>();
let layout: { dev: GPUDevice; group: GPUBindGroupLayout; pipe: GPUPipelineLayout } | null = null;

/** Disposition fixe des données (les bindings non utilisés par un programme restent valides). */
function layoutOf(dev: GPUDevice) {
  if (layout?.dev !== dev) {
    const C = GPUShaderStage.COMPUTE;
    const group = dev.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: C, buffer: { type: "read-only-storage" } },
        { binding: 1, visibility: C, buffer: { type: "read-only-storage" } },
        { binding: 2, visibility: C, buffer: { type: "storage" } },
        { binding: 3, visibility: C, buffer: { type: "uniform" } },
      ],
    });
    layout = { dev, group, pipe: dev.createPipelineLayout({ bindGroupLayouts: [group] }) };
  }
  return layout;
}

/** Coupe ou rallume l'usage du GPU (réglage). */
export function setGpuEnabled(on: boolean) {
  disabled = !on;
}

export function gpuEnabled() {
  return !disabled;
}

async function init() {
  const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
  if (!gpu) return null;
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) return null;
    const limits = adapter.limits;
    const device = await adapter.requestDevice({
      requiredLimits: {
        maxStorageBufferBindingSize: limits.maxStorageBufferBindingSize,
        maxBufferSize: limits.maxBufferSize,
      },
    });
    device.lost.then(() => {
      devicePromise = null;
      pipelines.clear();
    });
    const i = adapter.info;
    const name = [i?.vendor, i?.architecture, i?.description].filter(Boolean).join(" ") || "GPU";
    const maxBytes = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);
    return { device, info: { ok: true, name, maxPixels: Math.floor(maxBytes / 4) } };
  } catch {
    return null;
  }
}

async function device() {
  if (disabled) return null;
  devicePromise ??= init();
  return devicePromise;
}

/** État du GPU pour la fenêtre Paramètres. */
export async function gpuInfo(): Promise<GpuInfo> {
  const d = await (devicePromise ??= init());
  return d?.info ?? { ok: false, name: "", maxPixels: 0 };
}

function pipeline(dev: GPUDevice, body: string) {
  let p = pipelines.get(body);
  if (!p) {
    const module = dev.createShaderModule({ code: wgslProgram(body) });
    p = dev.createComputePipeline({ layout: layoutOf(dev).pipe, compute: { module, entryPoint: "main" } });
    pipelines.set(body, p);
  }
  return p;
}

/**
 * Lance les passes sur le GPU. Renvoie null si le GPU n'est pas disponible
 * ou si l'image est trop grande pour lui : l'appelant passe alors au processeur.
 */
export async function gpuRun(img: ImageData, passes: GpuPass[]): Promise<ImageData | null> {
  const d = await device();
  if (!d) return null;
  const { width: w, height: h } = img;
  if (w * h > d.info.maxPixels) return null;
  const dev = d.device;
  const size = w * h * 4;
  const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
  const orig = dev.createBuffer({ size, usage });
  const bufs = [dev.createBuffer({ size, usage }), dev.createBuffer({ size, usage })];
  const read = dev.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const uniforms: GPUBuffer[] = [];
  try {
    dev.queue.writeBuffer(orig, 0, img.data.buffer, img.data.byteOffset, size);
    const enc = dev.createCommandEncoder();
    let src = orig;
    let last = orig;
    passes.forEach((pass, i) => {
      const dst = bufs[i % 2];
      const u = new ArrayBuffer(32);
      new Uint32Array(u, 0, 2).set([w, h]);
      new Float32Array(u, 8, 6).set(pass.params.slice(0, 6).concat([0, 0, 0, 0, 0, 0]).slice(0, 6));
      const ub = dev.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      uniforms.push(ub);
      dev.queue.writeBuffer(ub, 0, u);
      const pl = pipeline(dev, pass.body);
      const bind = dev.createBindGroup({
        layout: layoutOf(dev).group,
        entries: [
          { binding: 0, resource: { buffer: src } },
          { binding: 1, resource: { buffer: orig } },
          { binding: 2, resource: { buffer: dst } },
          { binding: 3, resource: { buffer: ub } },
        ],
      });
      const pe = enc.beginComputePass();
      pe.setPipeline(pl);
      pe.setBindGroup(0, bind);
      pe.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pe.end();
      src = dst;
      last = dst;
    });
    enc.copyBufferToBuffer(last, 0, read, 0, size);
    dev.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const out = new ImageData(w, h);
    out.data.set(new Uint8Array(read.getMappedRange()));
    read.unmap();
    return out;
  } catch (e) {
    console.warn("WebGPU :", e);
    return null;
  } finally {
    orig.destroy();
    bufs.forEach((b) => b.destroy());
    read.destroy();
    uniforms.forEach((b) => b.destroy());
  }
}
