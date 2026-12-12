// Moteur de l'éditeur 2D : calques, outils de dessin et historique.
//
// Chaque calque possède son propre canvas. L'historique garde, pour chaque
// étape, la liste des calques et une "version" (ImageData) de leurs pixels.
// Les calques qui n'ont pas changé partagent la même version, donc une étape
// ne coûte que la mémoire des calques modifiés.

export type BlendMode = GlobalCompositeOperation;

export type Tool = "brush" | "eraser" | "fill" | "picker" | "move" | "text" | "rect";

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  canvas: HTMLCanvasElement;
  /** Version des pixels enregistrée dans l'historique. */
  version: ImageData;
}

interface LayerSnapshot {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  version: ImageData;
}

interface HistoryEntry {
  label: string;
  width: number;
  height: number;
  activeId: string;
  layers: LayerSnapshot[];
}

export interface ToolSettings {
  color: string;
  size: number;
  opacity: number;
  hardness: number;
  tolerance: number;
  text: string;
  font: string;
  fontSize: number;
  bold: boolean;
  fillShape: boolean;
}

export interface Adjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
}

let nextId = 1;
const newId = () => `l${nextId++}`;

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement) {
  return c.getContext("2d", { willReadFrequently: true })!;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

export class EditorDocument {
  width: number;
  height: number;
  layers: Layer[] = [];
  activeId = "";
  /** Chemin du fichier sur le disque, s'il vient du mod ou y a été enregistré. */
  filePath: string | null = null;
  name: string;
  dirty = false;
  /** Chemin du projet `.ttsu`, s'il a été enregistré comme projet. */
  projectPath: string | null = null;
  /** Identifiant de session, utilisé pour nommer la sauvegarde automatique. */
  readonly sessionId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  /** Augmente à chaque modification : sert à savoir s'il faut une sauvegarde automatique. */
  changeCount = 0;

  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private listeners = new Set<() => void>();

  // État d'un trait en cours.
  private stroke: HTMLCanvasElement | null = null;
  private strokeTool: Tool | null = null;
  private lastPoint: { x: number; y: number } | null = null;
  private startPoint: { x: number; y: number } | null = null;
  private moveOrigin: ImageData | null = null;
  private scratch: HTMLCanvasElement;

  constructor(width: number, height: number, name: string) {
    this.width = width;
    this.height = height;
    this.name = name;
    this.scratch = makeCanvas(width, height);
  }

  // ---------- abonnements ----------

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  // ---------- création ----------

  static blank(width: number, height: number, name: string, background: string | null) {
    const doc = new EditorDocument(width, height, name);
    const layer = doc.createLayer(background ? "Fond" : "Calque 1");
    if (background) {
      const c = ctx2d(layer.canvas);
      c.fillStyle = background;
      c.fillRect(0, 0, width, height);
      layer.version = c.getImageData(0, 0, width, height);
    }
    doc.layers.push(layer);
    doc.activeId = layer.id;
    doc.pushHistory("Nouveau document");
    return doc;
  }

  static fromImage(img: CanvasImageSource & { width: number; height: number }, name: string) {
    const doc = new EditorDocument(img.width, img.height, name);
    const layer = doc.createLayer("Original");
    const c = ctx2d(layer.canvas);
    c.drawImage(img, 0, 0);
    layer.version = c.getImageData(0, 0, img.width, img.height);
    doc.layers.push(layer);
    doc.activeId = layer.id;
    doc.pushHistory("Ouverture");
    return doc;
  }

  private createLayer(name: string): Layer {
    const canvas = makeCanvas(this.width, this.height);
    return {
      id: newId(),
      name,
      visible: true,
      opacity: 1,
      blend: "source-over",
      canvas,
      version: ctx2d(canvas).getImageData(0, 0, this.width, this.height),
    };
  }

  get active(): Layer | undefined {
    return this.layers.find((l) => l.id === this.activeId);
  }

  // ---------- historique ----------

  private snapshot(label: string): HistoryEntry {
    return {
      label,
      width: this.width,
      height: this.height,
      activeId: this.activeId,
      layers: this.layers.map(({ id, name, visible, opacity, blend, version }) => ({
        id,
        name,
        visible,
        opacity,
        blend,
        version,
      })),
    };
  }

  /** Enregistre l'état courant comme nouvelle étape. */
  private pushHistory(label: string) {
    this.undoStack.push(this.snapshot(label));
    this.redoStack = [];
  }

  /** À appeler après avoir modifié les pixels d'un calque. */
  private commitPixels(layer: Layer, label: string) {
    layer.version = ctx2d(layer.canvas).getImageData(0, 0, this.width, this.height);
    this.commit(label);
  }

  private commit(label: string) {
    this.pushHistory(label);
    this.dirty = true;
    this.changeCount++;
    this.emit();
  }

  private restore(entry: HistoryEntry) {
    const sizeChanged = entry.width !== this.width || entry.height !== this.height;
    this.width = entry.width;
    this.height = entry.height;
    if (sizeChanged) this.scratch = makeCanvas(this.width, this.height);
    const existing = new Map(this.layers.map((l) => [l.id, l]));
    this.layers = entry.layers.map((s) => {
      let layer = existing.get(s.id);
      if (!layer || layer.canvas.width !== this.width || layer.canvas.height !== this.height) {
        layer = { ...s, canvas: makeCanvas(this.width, this.height) };
      }
      Object.assign(layer, { name: s.name, visible: s.visible, opacity: s.opacity, blend: s.blend });
      if (layer.version !== s.version || sizeChanged || !existing.has(s.id)) {
        layer.version = s.version;
        ctx2d(layer.canvas).putImageData(s.version, 0, 0);
      }
      return layer;
    });
    this.activeId = entry.activeId;
    this.dirty = true;
    this.changeCount++;
    this.emit();
  }

  get canUndo() {
    return this.undoStack.length > 1;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }
  /** Étapes passées (la dernière est l'état courant). */
  get historyLabels() {
    return this.undoStack.map((e) => e.label);
  }
  /** Étapes annulées qu'on peut rétablir, de la plus proche à la plus lointaine. */
  get redoLabels() {
    return [...this.redoStack].reverse().map((e) => e.label);
  }

  /**
   * Revient à l'étape `index` de l'historique complet (étapes passées puis
   * étapes annulées). Pas de limite de nombre d'étapes.
   */
  jumpTo(index: number) {
    const current = this.undoStack.length - 1;
    if (index === current || index < 0) return;
    if (index < current) {
      for (let i = current; i > index; i--) this.redoStack.push(this.undoStack.pop()!);
      this.restore(this.undoStack[this.undoStack.length - 1]);
    } else {
      for (let i = current; i < index && this.redoStack.length; i++) this.undoStack.push(this.redoStack.pop()!);
      this.restore(this.undoStack[this.undoStack.length - 1]);
    }
  }

  /** Mémoire approximative utilisée par l'historique, en octets. */
  get historyBytes() {
    const seen = new Set<ImageData>();
    for (const e of [...this.undoStack, ...this.redoStack]) e.layers.forEach((l) => seen.add(l.version));
    let total = 0;
    seen.forEach((v) => (total += v.data.byteLength));
    return total;
  }

  undo() {
    if (!this.canUndo) return;
    this.redoStack.push(this.undoStack.pop()!);
    this.restore(this.undoStack[this.undoStack.length - 1]);
  }

  redo() {
    const entry = this.redoStack.pop();
    if (!entry) return;
    this.undoStack.push(entry);
    this.restore(entry);
  }

  // ---------- calques ----------

  setActive(id: string) {
    this.activeId = id;
    this.emit();
  }

  addLayer(name?: string) {
    const layer = this.createLayer(name ?? `Calque ${this.layers.length + 1}`);
    const index = this.layers.findIndex((l) => l.id === this.activeId);
    this.layers.splice(index + 1, 0, layer);
    this.activeId = layer.id;
    this.commit("Nouveau calque");
    return layer;
  }

  duplicateLayer() {
    const src = this.active;
    if (!src) return;
    const layer = this.createLayer(`${src.name} copie`);
    ctx2d(layer.canvas).drawImage(src.canvas, 0, 0);
    layer.version = ctx2d(layer.canvas).getImageData(0, 0, this.width, this.height);
    Object.assign(layer, { opacity: src.opacity, blend: src.blend });
    this.layers.splice(this.layers.indexOf(src) + 1, 0, layer);
    this.activeId = layer.id;
    this.commit("Dupliquer le calque");
  }

  deleteLayer() {
    if (this.layers.length <= 1) return;
    const index = this.layers.findIndex((l) => l.id === this.activeId);
    this.layers.splice(index, 1);
    this.activeId = this.layers[Math.max(0, index - 1)].id;
    this.commit("Supprimer le calque");
  }

  moveLayer(direction: 1 | -1) {
    const index = this.layers.findIndex((l) => l.id === this.activeId);
    const target = index + direction;
    if (target < 0 || target >= this.layers.length) return;
    const [layer] = this.layers.splice(index, 1);
    this.layers.splice(target, 0, layer);
    this.commit("Déplacer le calque");
  }

  mergeDown() {
    const index = this.layers.findIndex((l) => l.id === this.activeId);
    if (index <= 0) return;
    const top = this.layers[index];
    const below = this.layers[index - 1];
    const c = ctx2d(below.canvas);
    c.save();
    c.globalAlpha = top.opacity;
    c.globalCompositeOperation = top.blend;
    if (top.visible) c.drawImage(top.canvas, 0, 0);
    c.restore();
    this.layers.splice(index, 1);
    this.activeId = below.id;
    this.commitPixels(below, "Fusionner vers le bas");
  }

  updateLayer(id: string, patch: Partial<Pick<Layer, "name" | "visible" | "opacity" | "blend">>, label = "Propriétés du calque") {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    Object.assign(layer, patch);
    this.commit(label);
  }

  /** Change l'opacité en direct, sans créer d'étape (utile pendant un glisser de curseur). */
  previewLayer(id: string, patch: Partial<Pick<Layer, "opacity">>) {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    Object.assign(layer, patch);
    this.emit();
  }

  clearLayer() {
    const layer = this.active;
    if (!layer) return;
    ctx2d(layer.canvas).clearRect(0, 0, this.width, this.height);
    this.commitPixels(layer, "Effacer le calque");
  }

  /** Ajoute une image comme nouveau calque, centrée et réduite si elle dépasse. */
  importImage(img: CanvasImageSource & { width: number; height: number }, name: string, fit: "contain" | "cover" | "none" = "contain") {
    const layer = this.createLayer(name);
    let w = img.width;
    let h = img.height;
    if (fit !== "none") {
      const ratio =
        fit === "contain"
          ? Math.min(this.width / w, this.height / h, 1)
          : Math.max(this.width / w, this.height / h);
      w *= ratio;
      h *= ratio;
    }
    const c = ctx2d(layer.canvas);
    c.imageSmoothingQuality = "high";
    c.drawImage(img, (this.width - w) / 2, (this.height - h) / 2, w, h);
    const index = this.layers.findIndex((l) => l.id === this.activeId);
    this.layers.splice(index + 1, 0, layer);
    this.activeId = layer.id;
    this.commitPixels(layer, "Importer une image");
  }

  // ---------- transformations ----------

  flip(axis: "h" | "v", wholeImage: boolean) {
    const targets = wholeImage ? this.layers : this.active ? [this.active] : [];
    for (const layer of targets) {
      const s = this.scratch;
      const sc = ctx2d(s);
      sc.clearRect(0, 0, this.width, this.height);
      sc.drawImage(layer.canvas, 0, 0);
      const c = ctx2d(layer.canvas);
      c.save();
      c.clearRect(0, 0, this.width, this.height);
      if (axis === "h") {
        c.translate(this.width, 0);
        c.scale(-1, 1);
      } else {
        c.translate(0, this.height);
        c.scale(1, -1);
      }
      c.drawImage(s, 0, 0);
      c.restore();
      layer.version = c.getImageData(0, 0, this.width, this.height);
    }
    this.commit(axis === "h" ? "Miroir horizontal" : "Miroir vertical");
  }

  /** Redimensionne l'image entière (tous les calques sont étirés). */
  resize(width: number, height: number) {
    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    for (const layer of this.layers) {
      const next = makeCanvas(width, height);
      const c = ctx2d(next);
      c.imageSmoothingQuality = "high";
      c.drawImage(layer.canvas, 0, 0, width, height);
      layer.canvas = next;
      layer.version = c.getImageData(0, 0, width, height);
    }
    this.width = width;
    this.height = height;
    this.scratch = makeCanvas(width, height);
    this.commit(`Redimensionner en ${width}×${height}`);
  }

  /** Applique luminosité, contraste, saturation et teinte au calque actif. */
  applyAdjustments(a: Adjustments) {
    const layer = this.active;
    if (!layer) return;
    const s = this.scratch;
    const sc = ctx2d(s);
    sc.clearRect(0, 0, this.width, this.height);
    sc.drawImage(layer.canvas, 0, 0);
    const c = ctx2d(layer.canvas);
    c.save();
    c.clearRect(0, 0, this.width, this.height);
    c.filter = adjustmentFilter(a);
    c.drawImage(s, 0, 0);
    c.restore();
    this.commitPixels(layer, "Réglages de couleur");
  }

  // ---------- rendu ----------

  /** Dessine l'image finale. Pendant un trait, celui-ci est affiché sur le calque actif. */
  render(target: CanvasRenderingContext2D, preview?: Adjustments | null) {
    target.clearRect(0, 0, this.width, this.height);
    for (const layer of this.layers) {
      if (!layer.visible) continue;
      let source: HTMLCanvasElement = layer.canvas;
      const isActive = layer.id === this.activeId;
      if (isActive && (this.stroke || (preview && !isNeutral(preview)))) {
        const sc = ctx2d(this.scratch);
        sc.save();
        sc.clearRect(0, 0, this.width, this.height);
        if (preview && !isNeutral(preview)) sc.filter = adjustmentFilter(preview);
        sc.drawImage(layer.canvas, 0, 0);
        sc.filter = "none";
        if (this.stroke) {
          sc.globalAlpha = this.strokeOpacity;
          sc.globalCompositeOperation = this.strokeTool === "eraser" ? "destination-out" : "source-over";
          sc.drawImage(this.stroke, 0, 0);
        }
        sc.restore();
        source = this.scratch;
      }
      target.save();
      target.globalAlpha = layer.opacity;
      target.globalCompositeOperation = layer.blend;
      target.drawImage(source, 0, 0);
      target.restore();
    }
  }

  /** Image finale à plat, prête à être enregistrée. */
  flatten(): HTMLCanvasElement {
    const out = makeCanvas(this.width, this.height);
    const stroke = this.stroke;
    this.stroke = null;
    this.render(ctx2d(out));
    this.stroke = stroke;
    return out;
  }

  async toPng(): Promise<Uint8Array> {
    const blob = await new Promise<Blob>((resolve, reject) =>
      this.flatten().toBlob((b) => (b ? resolve(b) : reject(new Error("Export PNG impossible"))), "image/png"),
    );
    return new Uint8Array(await blob.arrayBuffer());
  }

  markSaved(path: string) {
    this.filePath = path;
    this.dirty = false;
    this.emit();
  }

  markProjectSaved(path: string) {
    this.projectPath = path;
    this.dirty = false;
    this.emit();
  }

  // ---------- projet .ttsu ----------

  /** Sérialise le document (tous les calques) au format projet `.ttsu` (JSON). */
  toProject(): Uint8Array {
    const project: ProjectFile = {
      format: "ttsu-project",
      version: 1,
      app: "TCG Texture Studio Ultimate",
      savedAt: new Date().toISOString(),
      name: this.name,
      width: this.width,
      height: this.height,
      texturePath: this.filePath,
      activeIndex: Math.max(0, this.layers.findIndex((l) => l.id === this.activeId)),
      layers: this.layers.map((l) => ({
        name: l.name,
        visible: l.visible,
        opacity: l.opacity,
        blend: l.blend,
        png: l.canvas.toDataURL("image/png"),
      })),
    };
    return new TextEncoder().encode(JSON.stringify(project));
  }

  static async fromProject(bytes: Uint8Array, projectPath: string | null): Promise<EditorDocument> {
    let p: ProjectFile;
    try {
      p = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new Error("Ce fichier n'est pas un projet TTSU valide.");
    }
    if (p.format !== "ttsu-project" || !Array.isArray(p.layers) || !p.layers.length) {
      throw new Error("Ce fichier n'est pas un projet TTSU valide.");
    }
    if (p.version > 1) throw new Error("Ce projet vient d'une version plus récente de l'appli.");
    const doc = new EditorDocument(p.width, p.height, p.name);
    for (const l of p.layers) {
      const layer = doc.createLayer(l.name);
      Object.assign(layer, { visible: l.visible, opacity: l.opacity, blend: l.blend });
      const blob = await (await fetch(l.png)).blob();
      const img = await createImageBitmap(blob);
      const c = ctx2d(layer.canvas);
      c.drawImage(img, 0, 0);
      layer.version = c.getImageData(0, 0, doc.width, doc.height);
      doc.layers.push(layer);
    }
    doc.activeId = doc.layers[Math.min(p.activeIndex ?? 0, doc.layers.length - 1)].id;
    doc.filePath = p.texturePath ?? null;
    doc.projectPath = projectPath;
    doc.pushHistory("Ouverture du projet");
    return doc;
  }

  // ---------- outils ----------

  private strokeOpacity = 1;

  pickColor(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    const flat = this.flatten();
    const [r, g, b, a] = ctx2d(flat).getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
    if (a === 0) return null;
    return rgbToHex(r, g, b);
  }

  pointerDown(tool: Tool, x: number, y: number, s: ToolSettings) {
    const layer = this.active;
    if (!layer) return;
    this.startPoint = { x, y };
    this.lastPoint = { x, y };

    switch (tool) {
      case "brush":
      case "eraser":
        this.stroke = makeCanvas(this.width, this.height);
        this.strokeTool = tool;
        this.strokeOpacity = s.opacity;
        this.dab(x, y, x, y, s);
        this.emit();
        break;
      case "rect":
        this.stroke = makeCanvas(this.width, this.height);
        this.strokeTool = tool;
        this.strokeOpacity = s.opacity;
        break;
      case "move":
        this.moveOrigin = ctx2d(layer.canvas).getImageData(0, 0, this.width, this.height);
        break;
      case "fill":
        this.floodFill(layer, Math.floor(x), Math.floor(y), s);
        break;
      case "text":
        this.drawText(x, y, s);
        break;
    }
  }

  pointerMove(tool: Tool, x: number, y: number, s: ToolSettings, shift = false) {
    const layer = this.active;
    if (!layer || !this.lastPoint || !this.startPoint) return;
    if ((tool === "brush" || tool === "eraser") && this.stroke) {
      this.dab(this.lastPoint.x, this.lastPoint.y, x, y, s);
      this.lastPoint = { x, y };
      this.emit();
    } else if (tool === "rect" && this.stroke) {
      const c = ctx2d(this.stroke);
      c.clearRect(0, 0, this.width, this.height);
      let w = x - this.startPoint.x;
      let h = y - this.startPoint.y;
      if (shift) {
        const m = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w) * m;
        h = Math.sign(h) * m;
      }
      if (s.fillShape) {
        c.fillStyle = s.color;
        c.fillRect(this.startPoint.x, this.startPoint.y, w, h);
      } else {
        c.strokeStyle = s.color;
        c.lineWidth = s.size;
        c.lineJoin = "miter";
        c.strokeRect(this.startPoint.x, this.startPoint.y, w, h);
      }
      this.emit();
    } else if (tool === "move" && this.moveOrigin) {
      const c = ctx2d(layer.canvas);
      c.clearRect(0, 0, this.width, this.height);
      const sc = ctx2d(this.scratch);
      sc.putImageData(this.moveOrigin, 0, 0);
      c.drawImage(this.scratch, Math.round(x - this.startPoint.x), Math.round(y - this.startPoint.y));
      this.emit();
    }
  }

  pointerUp(tool: Tool) {
    const layer = this.active;
    if (!layer) return;
    if (this.stroke && (tool === "brush" || tool === "eraser" || tool === "rect")) {
      const c = ctx2d(layer.canvas);
      c.save();
      c.globalAlpha = this.strokeOpacity;
      c.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
      c.drawImage(this.stroke, 0, 0);
      c.restore();
      this.stroke = null;
      this.strokeTool = null;
      this.commitPixels(layer, tool === "brush" ? "Pinceau" : tool === "eraser" ? "Gomme" : "Rectangle");
    } else if (tool === "move" && this.moveOrigin) {
      this.moveOrigin = null;
      this.commitPixels(layer, "Déplacer");
    }
    this.lastPoint = null;
    this.startPoint = null;
  }

  /** Trace un segment de pinceau sur le canvas du trait en cours. */
  private dab(x0: number, y0: number, x1: number, y1: number, s: ToolSettings) {
    if (!this.stroke) return;
    const c = ctx2d(this.stroke);
    const radius = Math.max(0.5, s.size / 2);
    const color = this.strokeTool === "eraser" ? "#000000" : s.color;

    if (s.hardness >= 0.99) {
      c.strokeStyle = color;
      c.fillStyle = color;
      c.lineWidth = radius * 2;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
      return;
    }

    // Pinceau doux : on pose des tampons à dégradé radial le long du segment.
    const [r, g, b] = hexToRgb(color);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const step = Math.max(1, radius * 0.25);
    const count = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      const grad = c.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
      grad.addColorStop(Math.max(0.01, s.hardness), `rgba(${r},${g},${b},1)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      c.fillStyle = grad;
      c.beginPath();
      c.arc(x, y, radius, 0, Math.PI * 2);
      c.fill();
    }
  }

  private floodFill(layer: Layer, sx: number, sy: number, s: ToolSettings) {
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return;
    const c = ctx2d(layer.canvas);
    const img = c.getImageData(0, 0, this.width, this.height);
    const d = img.data;
    const w = this.width;
    const h = this.height;
    const start = (sy * w + sx) * 4;
    const target = [d[start], d[start + 1], d[start + 2], d[start + 3]];
    const [r, g, b] = hexToRgb(s.color);
    const a = Math.round(s.opacity * 255);
    const tol = s.tolerance * 4;

    const matches = (i: number) =>
      Math.abs(d[i] - target[0]) +
        Math.abs(d[i + 1] - target[1]) +
        Math.abs(d[i + 2] - target[2]) +
        Math.abs(d[i + 3] - target[3]) <=
      tol;

    if (Math.abs(target[0] - r) + Math.abs(target[1] - g) + Math.abs(target[2] - b) + Math.abs(target[3] - a) === 0) return;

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
        const i = p * 4;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = a;
        if (y > 0 && !seen[p - w] && matches((p - w) * 4)) stack.push(px, y - 1);
        if (y < h - 1 && !seen[p + w] && matches((p + w) * 4)) stack.push(px, y + 1);
      }
    }
    c.putImageData(img, 0, 0);
    this.commitPixels(layer, "Remplissage");
  }

  /** Pose le texte sur un nouveau calque. */
  private drawText(x: number, y: number, s: ToolSettings) {
    const text = s.text.trim();
    if (!text) return;
    const layer = this.createLayer(`Texte : ${text.slice(0, 20)}`);
    const c = ctx2d(layer.canvas);
    c.fillStyle = s.color;
    c.globalAlpha = s.opacity;
    c.font = `${s.bold ? "bold " : ""}${s.fontSize}px "${s.font}"`;
    c.textBaseline = "top";
    text.split("\n").forEach((line, i) => c.fillText(line, x, y + i * s.fontSize * 1.2));
    const index = this.layers.findIndex((l) => l.id === this.activeId);
    this.layers.splice(index + 1, 0, layer);
    this.activeId = layer.id;
    this.commitPixels(layer, "Texte");
  }
}

export interface ProjectFile {
  format: "ttsu-project";
  version: number;
  app: string;
  savedAt: string;
  name: string;
  width: number;
  height: number;
  texturePath: string | null;
  activeIndex: number;
  layers: { name: string; visible: boolean; opacity: number; blend: BlendMode; png: string }[];
}

export function isNeutral(a: Adjustments) {
  return a.brightness === 100 && a.contrast === 100 && a.saturation === 100 && a.hue === 0;
}

export function adjustmentFilter(a: Adjustments) {
  return `brightness(${a.brightness}%) contrast(${a.contrast}%) saturate(${a.saturation}%) hue-rotate(${a.hue}deg)`;
}

export async function bytesToImage(bytes: Uint8Array | Blob): Promise<ImageBitmap> {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type: "image/png" });
  return createImageBitmap(blob);
}
