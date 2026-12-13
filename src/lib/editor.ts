// Moteur de l'éditeur 2D.
//
// Le document est une liste "à plat" de nœuds (calques et groupes). Chaque
// nœud connaît son parent ; l'ordre dans la liste donne l'empilement (du bas
// vers le haut) entre frères. L'historique garde, pour chaque étape, une copie
// légère des nœuds où les pixels sont des références à des ImageData : les
// calques qui n'ont pas changé partagent la même version, donc une étape ne
// coûte que la mémoire de ce qui a changé. Le nombre d'étapes n'est pas limité.

import {
  morphMask,
  WandSource,
  wandMask,
  type WandMode,
  borrow,
  cloneCanvas,
  ctx2d,
  customBlend,
  floodMask,
  giveBack,
  hasEffects,
  hexToRgb,
  isCustomBlend,
  isMaskEmpty,
  luminance,
  makeCanvas,
  renderWithEffects,
  rgbToHex,
  selectionEdges,
  sharpenRegion,
  type BlendMode,
  type LayerEffects,
} from "./raster";

export type { BlendMode, LayerEffects } from "./raster";
export { rgbToHex } from "./raster";

export type Tool =
  | "brush"
  | "pencil"
  | "airbrush"
  | "eraser"
  | "fill"
  | "gradient"
  | "text"
  | "line"
  | "rect"
  | "ellipse"
  | "polygon"
  | "pen"
  | "stamp"
  | "blur"
  | "sharpen"
  | "dodge"
  | "burn"
  | "clone"
  | "selRect"
  | "selEllipse"
  | "lasso"
  | "polyLasso"
  | "wand"
  | "move"
  | "picker";

export type SelectionMode = "replace" | "add" | "subtract" | "intersect";

export interface ToolSettings {
  color: string;
  color2: string;
  size: number;
  opacity: number;
  hardness: number;
  flow: number;
  strength: number;
  tolerance: number;
  contiguous: boolean;
  sampleAll: boolean;
  text: string;
  font: string;
  fontSize: number;
  bold: boolean;
  fillShape: boolean;
  gradientType: "linear" | "radial";
  gradientToTransparent: boolean;
  feather: number;
  selectionMode: SelectionMode;
  stampScale: number;
  /** Phase 15 : pointe procédurale du pinceau et de la gomme. */
  brushTip?: BrushTip;
  /** Écart entre deux touches, en % de la taille. */
  brushSpacing?: number;
  /** Variations aléatoires (0–100 %) : taille, position, angle, couleur. */
  brushSizeJitter?: number;
  brushScatter?: number;
  brushAngleJitter?: number;
  brushColorJitter?: number;
  /** Baguette magique : façon de comparer les couleurs. */
  wandMode?: WandMode;
  wandSample?: number;
  wandDiagonal?: boolean;
  wandAntialias?: boolean;
  wandFillHoles?: boolean;
}

export interface Modifiers {
  shift?: boolean;
  alt?: boolean;
  ctrl?: boolean;
}

import type { MacroStep } from "./macros";
import { brushTip, jitterColor, type BrushTip } from "./brushes";
import { encodePngAsync } from "./compute";
import { smartPngEnabled } from "./png";

export interface Adjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
}

export interface DocNode {
  id: string;
  type: "layer" | "group";
  name: string;
  parentId: string | null;
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  /** Verrou total : aucune modification des pixels. */
  locked: boolean;
  /** Verrou de transparence : on ne peint que là où il y a déjà des pixels. */
  lockAlpha: boolean;
  /** Masque d'écrêtage : le calque n'apparaît que sur le calque du dessous. */
  clip: boolean;
  /** Groupe replié dans le panneau. */
  collapsed: boolean;
  effects: LayerEffects;
  /** Pixels du calque (taille du document). 1×1 pour un groupe. */
  canvas: HTMLCanvasElement;
  version: ImageData | null;
  /** Masque de fusion : l'alpha du masque règle la visibilité. */
  mask: HTMLCanvasElement | null;
  maskVersion: ImageData | null;
  maskEnabled: boolean;
}

type NodeSnapshot = Omit<DocNode, "canvas" | "mask">;

interface HistoryEntry {
  label: string;
  width: number;
  height: number;
  activeId: string;
  nodes: NodeSnapshot[];
  selection: ImageData | null;
}

export type Overlay =
  | { kind: "shape"; shape: "rect" | "ellipse" | "line"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "poly"; points: { x: number; y: number }[]; cursor: { x: number; y: number } | null }
  | { kind: "lasso"; points: { x: number; y: number }[] };

export interface PenPoint {
  x: number;
  y: number;
  /** Poignée de sortie, relative au point (la poignée d'entrée est son opposé). */
  hx: number;
  hy: number;
}

type Target = { node: DocNode; canvas: HTMLCanvasElement; isMask: boolean };

interface Gesture {
  tool: Tool;
  start: { x: number; y: number };
  last: { x: number; y: number };
  buffer: HTMLCanvasElement | null;
  erase: boolean;
  opacity: number;
  target: HTMLCanvasElement | null;
  node: DocNode | null;
  settings: ToolSettings;
  mods: Modifiers;
  distance: number;
  source?: HTMLCanvasElement;
  float?: { base: HTMLCanvasElement; piece: HTMLCanvasElement; selection: HTMLCanvasElement | null };
  timer?: number;
  /** Baguette magique : glisser pour régler la tolérance en direct. */
  wand?: { src: WandSource; sx: number; sy: number; before: ImageData | null; tol: number; mask: HTMLCanvasElement | null };
}

let nextId = 1;
const newId = () => `n${nextId++}${Math.random().toString(36).slice(2, 5)}`;

const PAINT_TOOLS: Tool[] = ["brush", "pencil", "airbrush", "eraser", "clone", "stamp"];
const DIRECT_TOOLS: Tool[] = ["blur", "sharpen", "dodge", "burn"];
export const SELECTION_TOOLS: Tool[] = ["selRect", "selEllipse", "lasso", "polyLasso", "wand"];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class EditorDocument {
  width: number;
  height: number;
  nodes: DocNode[] = [];
  activeId = "";
  /** Peindre sur le masque du calque actif plutôt que sur ses pixels. */
  editingMask = false;
  filePath: string | null = null;
  projectPath: string | null = null;
  name: string;
  dirty = false;
  readonly sessionId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  changeCount = 0;

  /** Masque de sélection (alpha), ou null si rien n'est sélectionné. */
  selection: HTMLCanvasElement | null = null;
  selectionOutline: HTMLCanvasElement | null = null;
  private selVersion: ImageData | null = null;

  overlay: Overlay | null = null;
  penPath: PenPoint[] = [];
  penClosed = false;
  cloneSource: { x: number; y: number } | null = null;
  stampImage: (CanvasImageSource & { width: number; height: number }) | null = null;
  /** Dernier message d'erreur à afficher (outil impossible sur ce calque, etc.). */
  message: string | null = null;

  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private listeners = new Set<() => void>();
  private scratch: HTMLCanvasElement;
  private clipboard: HTMLCanvasElement | null = null;
  private gesture: Gesture | null = null;
  private cloneOffset: { x: number; y: number } | null = null;
  private penDragIndex: number | null = null;

  /** Enregistreur de macro : reçoit chaque action rejouable (voir macros.ts). */
  static recorder: ((step: MacroStep) => void) | null = null;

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

  emit() {
    this.listeners.forEach((fn) => fn());
  }

  private fail(message: string) {
    this.message = message;
    this.emit();
  }

  takeMessage() {
    const m = this.message;
    this.message = null;
    return m;
  }

  // ---------- création ----------

  private makeNode(type: DocNode["type"], name: string, parentId: string | null = null): DocNode {
    const canvas = type === "layer" ? makeCanvas(this.width, this.height) : makeCanvas(1, 1);
    return {
      id: newId(),
      type,
      name,
      parentId,
      visible: true,
      opacity: 1,
      blend: "source-over",
      locked: false,
      lockAlpha: false,
      clip: false,
      collapsed: false,
      effects: {},
      canvas,
      version: type === "layer" ? ctx2d(canvas).getImageData(0, 0, this.width, this.height) : null,
      mask: null,
      maskVersion: null,
      maskEnabled: true,
    };
  }

  static blank(width: number, height: number, name: string, background: string | null) {
    const doc = new EditorDocument(width, height, name);
    const layer = doc.makeNode("layer", background ? "Fond" : "Calque 1");
    if (background) {
      const c = ctx2d(layer.canvas);
      c.fillStyle = background;
      c.fillRect(0, 0, width, height);
      layer.version = c.getImageData(0, 0, width, height);
    }
    doc.nodes.push(layer);
    doc.activeId = layer.id;
    doc.pushHistory("Nouveau document");
    return doc;
  }

  static fromImage(img: CanvasImageSource & { width: number; height: number }, name: string, layerName = "Original") {
    const doc = new EditorDocument(img.width, img.height, name);
    const layer = doc.makeNode("layer", layerName);
    const c = ctx2d(layer.canvas);
    c.drawImage(img, 0, 0);
    layer.version = c.getImageData(0, 0, img.width, img.height);
    doc.nodes.push(layer);
    doc.activeId = layer.id;
    doc.pushHistory("Ouverture");
    return doc;
  }

  /** Document à plusieurs calques (PSD…), du bas vers le haut. */
  static fromLayers(
    width: number,
    height: number,
    name: string,
    layers: { name: string; opacity: number; visible: boolean; blend: string; source: ImageBitmap | ImageData }[],
  ) {
    const doc = new EditorDocument(width, height, name);
    for (const l of layers) {
      const n = doc.makeNode("layer", l.name || `Calque ${doc.nodes.length + 1}`);
      const c = ctx2d(n.canvas);
      if (l.source instanceof ImageData) c.putImageData(l.source, 0, 0);
      else c.drawImage(l.source, 0, 0);
      n.version = c.getImageData(0, 0, width, height);
      n.opacity = Math.max(0, Math.min(1, l.opacity));
      n.visible = l.visible;
      n.blend = (l.blend || "source-over") as BlendMode;
      doc.nodes.push(n);
      doc.activeId = n.id;
    }
    doc.pushHistory("Ouverture");
    return doc;
  }

  // ---------- accès aux nœuds ----------

  get active(): DocNode | undefined {
    return this.nodes.find((n) => n.id === this.activeId);
  }

  node(id: string | null) {
    return id ? this.nodes.find((n) => n.id === id) : undefined;
  }

  /** Enfants d'un parent (null = racine), du bas vers le haut. */
  children(parentId: string | null) {
    return this.nodes.filter((n) => n.parentId === parentId);
  }

  private descendants(id: string): DocNode[] {
    const out: DocNode[] = [];
    for (const c of this.children(id)) {
      out.push(c);
      if (c.type === "group") out.push(...this.descendants(c.id));
    }
    return out;
  }

  depth(n: DocNode) {
    let d = 0;
    let p = this.node(n.parentId);
    while (p) {
      d++;
      p = this.node(p.parentId);
    }
    return d;
  }

  /** Nœuds dans l'ordre du panneau Calques (du haut vers le bas, groupes dépliés). */
  displayList(): DocNode[] {
    const out: DocNode[] = [];
    const walk = (parentId: string | null) => {
      for (const k of this.children(parentId).reverse()) {
        out.push(k);
        if (k.type === "group" && !k.collapsed) walk(k.id);
      }
    };
    walk(null);
    return out;
  }

  // ---------- historique ----------

  private snapshot(label: string): HistoryEntry {
    return {
      label,
      width: this.width,
      height: this.height,
      activeId: this.activeId,
      selection: this.selVersion,
      nodes: this.nodes.map((n) => {
        const { canvas: _c, mask: _m, ...rest } = n;
        void _c;
        void _m;
        return { ...rest, effects: JSON.parse(JSON.stringify(n.effects)) };
      }),
    };
  }

  private pushHistory(label: string) {
    this.undoStack.push(this.snapshot(label));
    this.redoStack = [];
  }

  private commit(label: string) {
    this.pushHistory(label);
    this.dirty = true;
    this.changeCount++;
    this.emit();
  }

  /** À appeler après avoir modifié les pixels d'un nœud (calque ou masque). */
  private commitPixels(n: DocNode, label: string) {
    if (n.type === "layer") n.version = ctx2d(n.canvas).getImageData(0, 0, this.width, this.height);
    if (n.mask) n.maskVersion = ctx2d(n.mask).getImageData(0, 0, this.width, this.height);
    this.commit(label);
  }

  private restore(entry: HistoryEntry) {
    const sizeChanged = entry.width !== this.width || entry.height !== this.height;
    this.width = entry.width;
    this.height = entry.height;
    if (sizeChanged) this.scratch = makeCanvas(this.width, this.height);
    const existing = new Map(this.nodes.map((n) => [n.id, n]));
    this.nodes = entry.nodes.map((s) => {
      let n = existing.get(s.id);
      const fresh = !n || sizeChanged;
      if (!n || sizeChanged) {
        n = {
          ...s,
          canvas: s.type === "layer" ? makeCanvas(this.width, this.height) : makeCanvas(1, 1),
          mask: null,
          version: null,
          maskVersion: null,
        } as DocNode;
      }
      const prevVersion = n.version;
      const prevMask = n.maskVersion;
      const hadMask = !!n.mask;
      Object.assign(n, { ...s, effects: JSON.parse(JSON.stringify(s.effects)) });
      if (s.type === "layer" && s.version && (fresh || prevVersion !== s.version)) {
        ctx2d(n.canvas).putImageData(s.version, 0, 0);
      }
      if (s.maskVersion) {
        if (!hadMask || fresh) n.mask = makeCanvas(this.width, this.height);
        if (fresh || !hadMask || prevMask !== s.maskVersion) ctx2d(n.mask!).putImageData(s.maskVersion, 0, 0);
      } else {
        n.mask = null;
      }
      return n;
    });
    this.activeId = entry.activeId;
    if (!this.active?.mask) this.editingMask = false;
    this.setSelectionVersion(entry.selection);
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
  get historyLabels() {
    return this.undoStack.map((e) => e.label);
  }
  get redoLabels() {
    return [...this.redoStack].reverse().map((e) => e.label);
  }

  undo() {
    if (!this.canUndo || this.gesture) return;
    this.redoStack.push(this.undoStack.pop()!);
    this.restore(this.undoStack[this.undoStack.length - 1]);
  }

  redo() {
    const entry = this.redoStack.pop();
    if (!entry || this.gesture) return;
    this.undoStack.push(entry);
    this.restore(entry);
  }

  jumpTo(index: number) {
    const current = this.undoStack.length - 1;
    if (index === current || index < 0 || this.gesture) return;
    if (index < current) {
      for (let i = current; i > index; i--) this.redoStack.push(this.undoStack.pop()!);
    } else {
      for (let i = current; i < index && this.redoStack.length; i++) this.undoStack.push(this.redoStack.pop()!);
    }
    this.restore(this.undoStack[this.undoStack.length - 1]);
  }

  get historyBytes() {
    const seen = new Set<ImageData>();
    for (const e of [...this.undoStack, ...this.redoStack]) {
      e.nodes.forEach((n) => {
        if (n.version) seen.add(n.version);
        if (n.maskVersion) seen.add(n.maskVersion);
      });
      if (e.selection) seen.add(e.selection);
    }
    let total = 0;
    seen.forEach((v) => (total += v.data.byteLength));
    return total;
  }

  // ---------- calques et groupes ----------

  setActive(id: string) {
    this.activeId = id;
    if (!this.active?.mask) this.editingMask = false;
    this.emit();
  }

  /** Insère un nœud juste au-dessus du nœud actif, dans le même parent. */
  private insertAboveActive(n: DocNode) {
    const active = this.active;
    n.parentId = active ? active.parentId : null;
    const index = active ? this.nodes.indexOf(active) : this.nodes.length - 1;
    this.nodes.splice(index + 1, 0, n);
    this.activeId = n.id;
    this.editingMask = false;
  }

  addLayer(name?: string) {
    const n = this.makeNode("layer", name ?? `Calque ${this.nodes.filter((x) => x.type === "layer").length + 1}`);
    this.insertAboveActive(n);
    this.commit("Nouveau calque");
    return n;
  }

  /** Crée un groupe et y place le nœud actif. */
  addGroup() {
    const active = this.active;
    const g = this.makeNode("group", `Groupe ${this.nodes.filter((x) => x.type === "group").length + 1}`);
    this.insertAboveActive(g);
    if (active) active.parentId = g.id;
    this.commit("Nouveau groupe");
  }

  duplicateNode() {
    const src = this.active;
    if (!src) return;
    const copy = (n: DocNode, parentId: string | null): DocNode[] => {
      const c = this.makeNode(n.type, n === src ? `${n.name} copie` : n.name, parentId);
      Object.assign(c, {
        visible: n.visible,
        opacity: n.opacity,
        blend: n.blend,
        clip: n.clip,
        lockAlpha: n.lockAlpha,
        collapsed: n.collapsed,
        maskEnabled: n.maskEnabled,
        effects: JSON.parse(JSON.stringify(n.effects)),
      });
      if (n.type === "layer") {
        ctx2d(c.canvas).drawImage(n.canvas, 0, 0);
        c.version = n.version;
      }
      if (n.mask) {
        c.mask = cloneCanvas(n.mask);
        c.maskVersion = n.maskVersion;
      }
      const out = [c];
      for (const kid of this.children(n.id)) out.push(...copy(kid, c.id));
      return out;
    };
    const copies = copy(src, src.parentId);
    const lastIndex = Math.max(this.nodes.indexOf(src), ...this.descendants(src.id).map((d) => this.nodes.indexOf(d)));
    this.nodes.splice(lastIndex + 1, 0, ...copies);
    this.activeId = copies[0].id;
    this.commit("Dupliquer");
  }

  deleteNode() {
    const n = this.active;
    if (!n) return;
    const remove = new Set([n.id, ...this.descendants(n.id).map((d) => d.id)]);
    if (this.nodes.filter((x) => !remove.has(x.id) && x.type === "layer").length === 0) {
      this.fail("Le document doit garder au moins un calque.");
      return;
    }
    const siblings = this.children(n.parentId);
    const i = siblings.indexOf(n);
    const next = siblings[i - 1] ?? siblings[i + 1] ?? this.node(n.parentId);
    this.nodes = this.nodes.filter((x) => !remove.has(x.id));
    this.activeId = (next && !remove.has(next.id) ? next : this.nodes[this.nodes.length - 1]).id;
    this.editingMask = false;
    this.commit(n.type === "group" ? "Supprimer le groupe" : "Supprimer le calque");
  }

  /** Monte (+1) ou descend (-1) le nœud parmi ses frères. */
  moveNode(direction: 1 | -1) {
    const n = this.active;
    if (!n) return;
    const siblings = this.children(n.parentId);
    const other = siblings[siblings.indexOf(n) + direction];
    if (!other) return;
    const a = this.nodes.indexOf(n);
    const b = this.nodes.indexOf(other);
    this.nodes[a] = other;
    this.nodes[b] = n;
    this.commit(direction > 0 ? "Monter" : "Descendre");
  }

  private placeOnTopOf(n: DocNode, group: DocNode) {
    this.nodes.splice(this.nodes.indexOf(n), 1);
    const last = Math.max(this.nodes.indexOf(group), ...this.descendants(group.id).map((d) => this.nodes.indexOf(d)));
    this.nodes.splice(last + 1, 0, n);
  }

  /** Place le nœud dans le groupe voisin (en dessous, sinon au-dessus). */
  moveIntoGroup() {
    const n = this.active;
    if (!n) return;
    const siblings = this.children(n.parentId);
    const i = siblings.indexOf(n);
    const target = [siblings[i - 1], siblings[i + 1]].find((s) => s?.type === "group");
    if (!target) {
      this.fail("Aucun groupe juste au-dessus ou au-dessous de ce calque.");
      return;
    }
    n.parentId = target.id;
    this.placeOnTopOf(n, target);
    target.collapsed = false;
    this.commit("Mettre dans le groupe");
  }

  moveOutOfGroup() {
    const n = this.active;
    const parent = this.node(n?.parentId ?? null);
    if (!n || !parent) return;
    n.parentId = parent.parentId;
    this.placeOnTopOf(n, parent);
    this.commit("Sortir du groupe");
  }

  /** Défait un groupe : ses enfants prennent sa place. */
  ungroup() {
    const g = this.active;
    if (!g || g.type !== "group") return;
    const kids = this.children(g.id);
    kids.forEach((k) => (k.parentId = g.parentId));
    // Les enfants prennent la place du groupe dans la liste.
    const anchor = this.nodes.slice(0, this.nodes.indexOf(g)).filter((x) => !kids.includes(x)).length;
    this.nodes = this.nodes.filter((x) => x !== g && !kids.includes(x));
    this.nodes.splice(anchor, 0, ...kids);
    this.activeId = kids[kids.length - 1]?.id ?? this.nodes[0].id;
    this.commit("Dissocier le groupe");
  }

  /** Fusionne un calque avec celui du dessous, ou aplatit un groupe en un calque. */
  mergeDown() {
    const n = this.active;
    if (!n) return;
    if (n.type === "group") {
      const flat = this.makeNode("layer", n.name, n.parentId);
      const content = this.nodeContent(n, null);
      const c = ctx2d(flat.canvas);
      c.drawImage(content, 0, 0);
      giveBack(content);
      Object.assign(flat, { opacity: n.opacity, blend: n.blend, visible: n.visible, clip: n.clip });
      const remove = new Set([n.id, ...this.descendants(n.id).map((d) => d.id)]);
      this.nodes.splice(this.nodes.indexOf(n), 0, flat);
      this.nodes = this.nodes.filter((x) => !remove.has(x.id));
      this.activeId = flat.id;
      this.editingMask = false;
      this.commitPixels(flat, "Aplatir le groupe");
      return;
    }
    const siblings = this.children(n.parentId);
    const below = siblings[siblings.indexOf(n) - 1];
    if (!below || below.type !== "layer") {
      this.fail("Il faut un calque (pas un groupe) juste en dessous pour fusionner.");
      return;
    }
    if (below.locked) {
      this.fail("Le calque du dessous est verrouillé.");
      return;
    }
    const merged = makeCanvas(this.width, this.height);
    const mc = ctx2d(merged);
    const belowContent = this.nodeContent(below, null);
    mc.drawImage(belowContent, 0, 0);
    giveBack(belowContent);
    if (n.visible) {
      const topContent = this.nodeContent(n, null);
      if (n.clip) {
        mc.globalCompositeOperation = "source-atop";
        mc.globalAlpha = n.opacity;
        mc.drawImage(topContent, 0, 0);
        mc.globalCompositeOperation = "source-over";
        mc.globalAlpha = 1;
      } else {
        this.compositeInto(merged, topContent, n.opacity, n.blend);
      }
      giveBack(topContent);
    }
    const bc = ctx2d(below.canvas);
    bc.clearRect(0, 0, this.width, this.height);
    bc.drawImage(merged, 0, 0);
    below.mask = null;
    below.maskVersion = null;
    below.effects = {};
    this.nodes.splice(this.nodes.indexOf(n), 1);
    this.activeId = below.id;
    this.editingMask = false;
    this.commitPixels(below, "Fusionner vers le bas");
  }

  updateNode(id: string, patch: Partial<DocNode>, label = "Propriétés du calque") {
    const n = this.node(id);
    if (!n) return;
    Object.assign(n, patch);
    this.commit(label);
  }

  /** Changement en direct sans étape d'historique (glisser d'un curseur). */
  previewNode(id: string, patch: Partial<DocNode>) {
    const n = this.node(id);
    if (!n) return;
    Object.assign(n, patch);
    this.emit();
  }

  setEffects(id: string, effects: LayerEffects, commit: boolean) {
    const n = this.node(id);
    if (!n) return;
    n.effects = effects;
    if (commit) this.commit("Effets du calque");
    else this.emit();
  }

  toggleClip() {
    const n = this.active;
    if (!n) return;
    if (this.children(n.parentId).indexOf(n) === 0 && !n.clip) {
      this.fail("Le masque d'écrêtage a besoin d'un calque juste en dessous.");
      return;
    }
    n.clip = !n.clip;
    this.commit(n.clip ? "Créer un masque d'écrêtage" : "Libérer le masque d'écrêtage");
  }

  /** Ajoute un masque (tout visible, ou d'après la sélection). */
  addMask(fromSelection: boolean) {
    const n = this.active;
    if (!n || n.mask) return;
    n.mask = makeCanvas(this.width, this.height);
    const c = ctx2d(n.mask);
    if (fromSelection && this.selection) c.drawImage(this.selection, 0, 0);
    else {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, this.width, this.height);
    }
    n.maskEnabled = true;
    this.editingMask = true;
    this.commitPixels(n, "Ajouter un masque");
  }

  deleteMask(apply: boolean) {
    const n = this.active;
    if (!n?.mask) return;
    if (apply && n.type === "layer") {
      const c = ctx2d(n.canvas);
      c.globalCompositeOperation = "destination-in";
      c.drawImage(n.mask, 0, 0);
      c.globalCompositeOperation = "source-over";
    }
    n.mask = null;
    n.maskVersion = null;
    this.editingMask = false;
    this.commitPixels(n, apply ? "Appliquer le masque" : "Supprimer le masque");
  }

  setEditingMask(on: boolean) {
    this.editingMask = on && !!this.active?.mask;
    this.emit();
  }

  /** Efface la sélection (ou tout le calque s'il n'y en a pas). */
  clearLayer() {
    const target = this.paintTarget();
    if (!target) return;
    const c = ctx2d(target.canvas);
    if (this.selection) {
      c.globalCompositeOperation = "destination-out";
      c.drawImage(this.selection, 0, 0);
      c.globalCompositeOperation = "source-over";
    } else {
      c.clearRect(0, 0, this.width, this.height);
    }
    this.commitPixels(target.node, this.selection ? "Effacer la sélection" : "Effacer le calque");
  }

  /** Remplit la sélection (ou tout le calque) avec une couleur. */
  fillSelection(color: string) {
    const target = this.paintTarget();
    if (!target) return;
    const buf = makeCanvas(this.width, this.height);
    const b = ctx2d(buf);
    b.fillStyle = color;
    b.fillRect(0, 0, this.width, this.height);
    this.applyBuffer(target, buf, 1, false, color, target.canvas);
    this.commitPixels(target.node, "Remplir");
  }

  importImage(img: CanvasImageSource & { width: number; height: number }, name: string, fit: "contain" | "cover" | "none" = "contain") {
    const n = this.makeNode("layer", name);
    let w = img.width;
    let h = img.height;
    if (fit !== "none") {
      const ratio = fit === "contain" ? Math.min(this.width / w, this.height / h, 1) : Math.max(this.width / w, this.height / h);
      w *= ratio;
      h *= ratio;
    }
    const c = ctx2d(n.canvas);
    c.imageSmoothingQuality = "high";
    c.drawImage(img, (this.width - w) / 2, (this.height - h) / 2, w, h);
    this.insertAboveActive(n);
    this.commitPixels(n, "Importer une image");
  }

  // ---------- transformations globales ----------

  flip(axis: "h" | "v") {
    const targets: HTMLCanvasElement[] = [];
    for (const n of this.nodes) {
      if (n.type === "layer") targets.push(n.canvas);
      if (n.mask) targets.push(n.mask);
    }
    for (const canvas of targets) {
      const s = ctx2d(this.scratch);
      s.clearRect(0, 0, this.width, this.height);
      s.drawImage(canvas, 0, 0);
      const c = ctx2d(canvas);
      c.save();
      c.clearRect(0, 0, this.width, this.height);
      if (axis === "h") {
        c.translate(this.width, 0);
        c.scale(-1, 1);
      } else {
        c.translate(0, this.height);
        c.scale(1, -1);
      }
      c.drawImage(this.scratch, 0, 0);
      c.restore();
    }
    for (const n of this.nodes) {
      if (n.type === "layer") n.version = ctx2d(n.canvas).getImageData(0, 0, this.width, this.height);
      if (n.mask) n.maskVersion = ctx2d(n.mask).getImageData(0, 0, this.width, this.height);
    }
    this.setSelectionVersion(null);
    this.commit(axis === "h" ? "Miroir horizontal" : "Miroir vertical");
    EditorDocument.recorder?.({ type: "flip", axis });
  }

  resize(width: number, height: number) {
    const oldW = this.width;
    const oldH = this.height;
    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    const scale = (src: HTMLCanvasElement) => {
      const next = makeCanvas(width, height);
      const c = ctx2d(next);
      c.imageSmoothingQuality = "high";
      c.drawImage(src, 0, 0, width, height);
      return next;
    };
    for (const n of this.nodes) {
      if (n.type === "layer") {
        n.canvas = scale(n.canvas);
        n.version = ctx2d(n.canvas).getImageData(0, 0, width, height);
      }
      if (n.mask) {
        n.mask = scale(n.mask);
        n.maskVersion = ctx2d(n.mask).getImageData(0, 0, width, height);
      }
    }
    this.width = width;
    this.height = height;
    this.scratch = makeCanvas(width, height);
    this.setSelectionVersion(null);
    this.commit(`Redimensionner en ${width}×${height}`);
    EditorDocument.recorder?.({ type: "resize", w: width, h: height, sx: width / oldW, sy: height / oldH });
  }

  applyAdjustments(a: Adjustments) {
    const target = this.paintTarget();
    if (!target || target.isMask) return;
    const s = ctx2d(this.scratch);
    s.clearRect(0, 0, this.width, this.height);
    s.filter = adjustmentFilter(a);
    s.drawImage(target.canvas, 0, 0);
    s.filter = "none";
    const c = ctx2d(target.canvas);
    if (this.selection) {
      s.globalCompositeOperation = "destination-in";
      s.drawImage(this.selection, 0, 0);
      s.globalCompositeOperation = "source-over";
      c.globalCompositeOperation = "destination-out";
      c.drawImage(this.selection, 0, 0);
      c.globalCompositeOperation = "source-over";
    } else {
      c.clearRect(0, 0, this.width, this.height);
    }
    c.drawImage(this.scratch, 0, 0);
    this.commitPixels(target.node, "Réglages de couleur");
    EditorDocument.recorder?.({ type: "adjust", a: { ...a } });
  }

  /** Fusionne tous les calques visibles en un seul. Annulable. */
  flattenAll() {
    const flat = this.flatten();
    const n = this.makeNode("layer", "Image aplatie");
    ctx2d(n.canvas).drawImage(flat, 0, 0);
    this.nodes = [n];
    this.activeId = n.id;
    this.editingMask = false;
    this.commit("Aplatir l'image");
    EditorDocument.recorder?.({ type: "flatten" });
  }

  // ---------- API des plugins ----------

  /** Pixels du calque actif (ou de son masque en cours d'édition). */
  pluginPixels(): ImageData | null {
    const n = this.active;
    if (!n) return null;
    const canvas = this.editingMask && n.mask ? n.mask : n.type === "layer" ? n.canvas : null;
    return canvas ? ctx2d(canvas).getImageData(0, 0, this.width, this.height) : null;
  }

  /** Image complète, tous calques visibles fusionnés. */
  pluginComposite(): ImageData {
    return ctx2d(this.flatten()).getImageData(0, 0, this.width, this.height);
  }

  /** Sélection en niveaux de gris (alpha = 255 dans la sélection), ou null. */
  pluginSelection(): ImageData | null {
    return this.selection ? ctx2d(this.selection).getImageData(0, 0, this.width, this.height) : null;
  }

  /** Remplace les pixels du calque actif (limités à la sélection s'il y en a une). Annulable. */
  pluginSetPixels(data: ImageData, label: string) {
    const target = this.paintTarget();
    if (!target) return false;
    if (data.width !== this.width || data.height !== this.height) {
      this.fail(`Image de ${data.width}×${data.height} : le document fait ${this.width}×${this.height}.`);
      return false;
    }
    const s = ctx2d(this.scratch);
    s.clearRect(0, 0, this.width, this.height);
    s.putImageData(data, 0, 0);
    const c = ctx2d(target.canvas);
    if (this.selection) {
      s.globalCompositeOperation = "destination-in";
      s.drawImage(this.selection, 0, 0);
      s.globalCompositeOperation = "source-over";
      c.globalCompositeOperation = "destination-out";
      c.drawImage(this.selection, 0, 0);
      c.globalCompositeOperation = "source-over";
    } else c.clearRect(0, 0, this.width, this.height);
    c.drawImage(this.scratch, 0, 0);
    this.commitPixels(target.node, label);
    return true;
  }

  /** Ajoute un calque au-dessus du calque actif (image redimensionnée si besoin). Annulable. */
  pluginAddLayer(data: ImageData, name: string, hidden = false) {
    const n = this.makeNode("layer", name);
    n.visible = !hidden;
    const c = ctx2d(n.canvas);
    if (data.width === this.width && data.height === this.height) c.putImageData(data, 0, 0);
    else {
      const tmp = makeCanvas(data.width, data.height);
      ctx2d(tmp).putImageData(data, 0, 0);
      c.drawImage(tmp, 0, 0, this.width, this.height);
    }
    this.insertAboveActive(n);
    this.commitPixels(n, name);
  }

  // ---------- sélection ----------

  private setSelectionVersion(v: ImageData | null) {
    this.selVersion = v;
    if (!v) {
      this.selection = null;
      this.selectionOutline = null;
      return;
    }
    if (!this.selection || this.selection.width !== this.width || this.selection.height !== this.height) {
      this.selection = makeCanvas(this.width, this.height);
    }
    ctx2d(this.selection).putImageData(v, 0, 0);
    this.selectionOutline = selectionEdges(this.selection);
  }

  /** Remplace ou combine la sélection avec un nouveau masque. */
  /** Résultat de la combinaison d'un masque avec une sélection (sans l'appliquer). */
  private combinedSelection(mask: HTMLCanvasElement, mode: SelectionMode, feather: number, base: ImageData | null): HTMLCanvasElement | null {
    let result = mask;
    if (feather > 0) {
      result = makeCanvas(this.width, this.height);
      const r = ctx2d(result);
      r.filter = `blur(${feather}px)`;
      r.drawImage(mask, 0, 0);
      r.filter = "none";
    }
    if (mode === "replace") return result;
    if (!base) return mode === "add" ? result : null;
    const merged = makeCanvas(this.width, this.height);
    const m = ctx2d(merged);
    m.putImageData(base, 0, 0);
    m.globalCompositeOperation = mode === "add" ? "source-over" : mode === "subtract" ? "destination-out" : "destination-in";
    m.drawImage(result, 0, 0);
    return merged;
  }

  private combineSelection(mask: HTMLCanvasElement, mode: SelectionMode, feather: number, label: string) {
    let result = mask;
    if (feather > 0) {
      result = makeCanvas(this.width, this.height);
      const r = ctx2d(result);
      r.filter = `blur(${feather}px)`;
      r.drawImage(mask, 0, 0);
      r.filter = "none";
    }
    if (mode !== "replace") {
      if (this.selection) {
        const merged = cloneCanvas(this.selection);
        const m = ctx2d(merged);
        m.globalCompositeOperation = mode === "add" ? "source-over" : mode === "subtract" ? "destination-out" : "destination-in";
        m.drawImage(result, 0, 0);
        result = merged;
      } else if (mode !== "add") {
        // Retirer ou croiser alors que rien n'est sélectionné : rien ne change.
        this.emit();
        return;
      }
    }
    this.setSelectionVersion(isMaskEmpty(result) ? null : ctx2d(result).getImageData(0, 0, this.width, this.height));
    this.commit(label);
  }

  selectAll() {
    const m = makeCanvas(this.width, this.height);
    const c = ctx2d(m);
    c.fillStyle = "#fff";
    c.fillRect(0, 0, this.width, this.height);
    this.combineSelection(m, "replace", 0, "Tout sélectionner");
  }

  /** Sélectionne un rectangle (face d'un modèle 3D). */
  selectRect(x: number, y: number, w: number, h: number, label = "Sélection rectangulaire") {
    const m = makeCanvas(this.width, this.height);
    const c = ctx2d(m);
    c.fillStyle = "#fff";
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    this.combineSelection(m, "replace", 0, label);
  }

  /** Sélection d'après la transparence d'une image (opaque = sélectionné). */
  selectFromAlpha(img: CanvasImageSource, label = "Sélection du sujet") {
    const m = makeCanvas(this.width, this.height);
    const c = ctx2d(m);
    c.drawImage(img, 0, 0, this.width, this.height);
    c.globalCompositeOperation = "source-in";
    c.fillStyle = "#fff";
    c.fillRect(0, 0, this.width, this.height);
    this.combineSelection(m, "replace", 0, label);
  }

  /** Rectangle englobant la sélection (ou null). */
  selectionBounds(): Rect | null {
    const sel = this.selection;
    if (!sel) return null;
    const { data, width, height } = ctx2d(sel).getImageData(0, 0, sel.width, sel.height);
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (data[(y * width + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  /** Image visible (tous calques) d'une zone. */
  regionCanvas(r: Rect) {
    const out = makeCanvas(r.w, r.h);
    ctx2d(out).drawImage(this.flatten(), r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    return out;
  }

  /** Miroir ou rotation du contenu d'une zone du calque actif (la zone garde sa taille). */
  transformRegion(r: Rect, op: "flipH" | "flipV" | "rot90" | "rot180" | "rot270", label: string) {
    const target = this.paintTarget();
    if (!target) return;
    const c = ctx2d(target.canvas);
    const part = makeCanvas(r.w, r.h);
    ctx2d(part).drawImage(target.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    c.save();
    c.clearRect(r.x, r.y, r.w, r.h);
    c.translate(r.x + r.w / 2, r.y + r.h / 2);
    if (op === "flipH") c.scale(-1, 1);
    else if (op === "flipV") c.scale(1, -1);
    else {
      const deg = op === "rot90" ? 90 : op === "rot180" ? 180 : 270;
      c.rotate((deg * Math.PI) / 180);
      // Rotation d'un quart de tour d'une zone non carrée : on étire pour remplir la zone.
      if (deg !== 180) c.scale(r.h / r.w, r.w / r.h);
    }
    c.imageSmoothingQuality = "high";
    c.drawImage(part, -r.w / 2, -r.h / 2);
    c.restore();
    this.commitPixels(target.node, label);
  }

  /** Place une image dans une zone, sur un nouveau calque. */
  importInto(img: CanvasImageSource & { width: number; height: number }, r: Rect, name: string, fit: "cover" | "contain" | "stretch" = "cover") {
    this.addLayerWith(
      name,
      (c) => {
        let w = r.w;
        let h = r.h;
        if (fit !== "stretch") {
          const k = fit === "cover" ? Math.max(r.w / img.width, r.h / img.height) : Math.min(r.w / img.width, r.h / img.height);
          w = img.width * k;
          h = img.height * k;
        }
        c.save();
        c.beginPath();
        c.rect(r.x, r.y, r.w, r.h);
        c.clip();
        c.imageSmoothingQuality = "high";
        c.drawImage(img, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h);
        c.restore();
      },
      "Image dans la face",
    );
  }

  /** Recopie ce qu'on voit d'une zone dans une autre (nouveau calque). */
  copyRegion(from: Rect, to: Rect, name: string) {
    const part = this.regionCanvas(from);
    this.addLayerWith(name, (c) => {
      c.imageSmoothingQuality = "high";
      c.drawImage(part, to.x, to.y, to.w, to.h);
    }, "Copier une face");
  }

  deselect() {
    if (!this.selection) return;
    this.setSelectionVersion(null);
    this.commit("Désélectionner");
  }

  invertSelection() {
    const m = makeCanvas(this.width, this.height);
    const c = ctx2d(m);
    c.fillStyle = "#fff";
    c.fillRect(0, 0, this.width, this.height);
    if (this.selection) {
      c.globalCompositeOperation = "destination-out";
      c.drawImage(this.selection, 0, 0);
    }
    this.combineSelection(m, "replace", 0, "Intervertir la sélection");
  }

  /** Adoucit le bord de la sélection (contour progressif). */
  featherSelection(radius: number) {
    if (!this.selection || radius <= 0) return;
    this.combineSelection(cloneCanvas(this.selection), "replace", radius, `Contour progressif ${radius} px`);
  }

  /** Sélectionne les pixels non transparents du calque actif. */
  selectLayerPixels() {
    const n = this.active;
    if (!n || n.type !== "layer") return;
    this.combineSelection(cloneCanvas(n.canvas), "replace", 0, "Sélectionner les pixels du calque");
  }

  /** Copie la sélection (ou tout le calque) du calque actif. */
  copy(cut = false) {
    const n = this.active;
    if (!n || n.type !== "layer") return false;
    const c = cloneCanvas(n.canvas);
    if (this.selection) {
      const x = ctx2d(c);
      x.globalCompositeOperation = "destination-in";
      x.drawImage(this.selection, 0, 0);
    }
    this.clipboard = c;
    if (cut) this.clearLayer();
    return true;
  }

  get hasClipboard() {
    return !!this.clipboard;
  }

  paste() {
    if (!this.clipboard) return;
    const n = this.makeNode("layer", "Collage");
    ctx2d(n.canvas).drawImage(this.clipboard, 0, 0);
    this.insertAboveActive(n);
    this.commitPixels(n, "Coller");
  }

  /** Crée un calque dessiné par une fonction (gabarit UV, etc.). */
  addLayerWith(
    name: string,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    label = "Nouveau calque",
    opts: { blend?: string; opacity?: number } = {},
  ) {
    const n = this.makeNode("layer", name);
    if (opts.blend) n.blend = opts.blend as BlendMode;
    if (opts.opacity !== undefined) n.opacity = opts.opacity;
    draw(ctx2d(n.canvas), this.width, this.height);
    this.insertAboveActive(n);
    this.commitPixels(n, label);
    return n;
  }

  /** Nouveau calque à partir de la sélection (Ctrl+J). */
  layerFromSelection() {
    const name = this.active?.name ?? "Calque";
    if (!this.copy()) return;
    const n = this.makeNode("layer", `${name} (copie de sélection)`);
    ctx2d(n.canvas).drawImage(this.clipboard!, 0, 0);
    this.insertAboveActive(n);
    this.commitPixels(n, "Calque par copier");
  }

  /** Utilise la sélection du calque actif comme image du tampon. */
  stampFromSelection() {
    const n = this.active;
    if (!n || n.type !== "layer") return false;
    const c = cloneCanvas(n.canvas);
    let x0 = 0;
    let y0 = 0;
    let x1 = this.width;
    let y1 = this.height;
    if (this.selection) {
      const x = ctx2d(c);
      x.globalCompositeOperation = "destination-in";
      x.drawImage(this.selection, 0, 0);
      // Recadre sur la zone sélectionnée.
      const a = ctx2d(this.selection).getImageData(0, 0, this.width, this.height).data;
      x0 = this.width;
      y0 = this.height;
      x1 = 0;
      y1 = 0;
      for (let y = 0; y < this.height; y++)
        for (let xx = 0; xx < this.width; xx++)
          if (a[(y * this.width + xx) * 4 + 3]) {
            if (xx < x0) x0 = xx;
            if (y < y0) y0 = y;
            if (xx + 1 > x1) x1 = xx + 1;
            if (y + 1 > y1) y1 = y + 1;
          }
      if (x1 <= x0 || y1 <= y0) return false;
    }
    const out = makeCanvas(x1 - x0, y1 - y0);
    ctx2d(out).drawImage(c, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
    this.stampImage = out;
    this.emit();
    return true;
  }

  // ---------- rendu ----------

  private compositeInto(dst: HTMLCanvasElement, src: HTMLCanvasElement, opacity: number, blend: BlendMode) {
    if (isCustomBlend(blend)) {
      customBlend(dst, src, blend, opacity);
      return;
    }
    const c = ctx2d(dst);
    c.save();
    c.globalAlpha = opacity;
    c.globalCompositeOperation = blend;
    c.drawImage(src, 0, 0);
    c.restore();
  }

  /**
   * Contenu d'un nœud (pixels, masque, effets), sans son opacité ni son mode.
   * Le canvas renvoyé est emprunté au pool : le rendre avec giveBack.
   */
  private nodeContent(n: DocNode, preview: Adjustments | null): HTMLCanvasElement {
    const out = borrow(this.width, this.height);
    const o = ctx2d(out);
    const isActive = n.id === this.activeId;
    if (n.type === "group") {
      this.renderChildren(n.id, out, preview);
    } else {
      // Pendant un geste qui peint (pas une sélection), on affiche le trait en cours.
      const live = isActive && !!this.gesture?.target && !this.editingMask;
      if (isActive && preview && !isNeutral(preview) && !this.editingMask) o.filter = adjustmentFilter(preview);
      const pixels = live ? this.livePixels() : n.canvas;
      o.drawImage(pixels, 0, 0);
      o.filter = "none";
      if (live) giveBack(pixels);
    }
    if (n.mask && n.maskEnabled) {
      const live = isActive && !!this.gesture?.target && this.editingMask;
      const mask = live ? this.livePixels() : n.mask;
      o.globalCompositeOperation = "destination-in";
      o.drawImage(mask, 0, 0);
      o.globalCompositeOperation = "source-over";
      if (live) giveBack(mask);
    }
    if (hasEffects(n.effects)) {
      const fx = borrow(this.width, this.height);
      renderWithEffects(fx, out, n.effects);
      giveBack(out);
      return fx;
    }
    return out;
  }

  /** Pixels de la cible pendant un geste (cible + tampon du trait en cours). */
  private livePixels(): HTMLCanvasElement {
    const g = this.gesture!;
    const out = borrow(this.width, this.height);
    if (!g.target || !g.node) return out;
    ctx2d(out).drawImage(g.target, 0, 0);
    if (g.buffer) this.applyBuffer({ node: g.node, isMask: g.target === g.node.mask }, g.buffer, g.opacity, g.erase, g.settings.color, out);
    return out;
  }

  private renderChildren(parentId: string | null, target: HTMLCanvasElement, preview: Adjustments | null) {
    const kids = this.children(parentId);
    for (let i = 0; i < kids.length; i++) {
      const base = kids[i];
      if (base.clip && i > 0) continue; // dessiné avec son calque de base
      const clipped: DocNode[] = [];
      for (let j = i + 1; j < kids.length && kids[j].clip; j++) clipped.push(kids[j]);
      if (!base.visible) continue;
      const content = this.nodeContent(base, preview);
      if (clipped.length) {
        const c = ctx2d(content);
        for (const k of clipped) {
          if (!k.visible) continue;
          const kc = this.nodeContent(k, preview);
          const tmp = borrow(this.width, this.height);
          const t = ctx2d(tmp);
          t.drawImage(content, 0, 0);
          this.compositeInto(tmp, kc, k.opacity, k.blend);
          // On ne garde que ce qui recouvre le calque de base.
          t.globalCompositeOperation = "destination-in";
          t.drawImage(content, 0, 0);
          c.clearRect(0, 0, this.width, this.height);
          c.drawImage(tmp, 0, 0);
          giveBack(tmp);
          giveBack(kc);
        }
      }
      this.compositeInto(target, content, base.opacity, base.blend);
      giveBack(content);
    }
  }

  render(target: CanvasRenderingContext2D, preview?: Adjustments | null) {
    const out = borrow(this.width, this.height);
    this.renderChildren(null, out, preview ?? null);
    target.clearRect(0, 0, this.width, this.height);
    target.drawImage(out, 0, 0);
    giveBack(out);
  }

  flatten(): HTMLCanvasElement {
    const out = makeCanvas(this.width, this.height);
    const g = this.gesture;
    this.gesture = null;
    this.renderChildren(null, out, null);
    this.gesture = g;
    return out;
  }

  async toPng(): Promise<Uint8Array> {
    // Phase 15 : compression intelligente (sans perte), sinon l'encodeur du navigateur.
    if (smartPngEnabled()) {
      try {
        const flat = this.flatten();
        return (await encodePngAsync(ctx2d(flat).getImageData(0, 0, flat.width, flat.height))).bytes;
      } catch {
        /* on retombe sur l'encodeur du navigateur */
      }
    }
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

  toProject(): Uint8Array {
    const project: ProjectFile = {
      format: "ttsu-project",
      version: 2,
      app: "TCG Texture Studio Ultimate",
      savedAt: new Date().toISOString(),
      name: this.name,
      width: this.width,
      height: this.height,
      texturePath: this.filePath,
      activeIndex: Math.max(0, this.nodes.findIndex((n) => n.id === this.activeId)),
      nodes: this.nodes.map((n) => ({
        id: n.id,
        type: n.type,
        parentId: n.parentId,
        name: n.name,
        visible: n.visible,
        opacity: n.opacity,
        blend: n.blend,
        locked: n.locked,
        lockAlpha: n.lockAlpha,
        clip: n.clip,
        collapsed: n.collapsed,
        effects: n.effects,
        maskEnabled: n.maskEnabled,
        png: n.type === "layer" ? n.canvas.toDataURL("image/png") : null,
        mask: n.mask ? n.mask.toDataURL("image/png") : null,
      })),
    };
    return new TextEncoder().encode(JSON.stringify(project));
  }

  static async fromProject(bytes: Uint8Array, projectPath: string | null): Promise<EditorDocument> {
    let p: ProjectFile & { layers?: { name: string; visible: boolean; opacity: number; blend: BlendMode; png: string }[] };
    try {
      p = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new Error("Ce fichier n'est pas un projet TTSU valide.");
    }
    if (p.format !== "ttsu-project") throw new Error("Ce fichier n'est pas un projet TTSU valide.");
    if (p.version > 2) throw new Error("Ce projet vient d'une version plus récente de l'appli.");
    // Les projets v1 n'avaient qu'une liste de calques.
    const entries: ProjectNode[] =
      p.version === 1
        ? (p.layers ?? []).map((l, i) => ({
            ...l,
            id: `v1-${i}`,
            type: "layer" as const,
            parentId: null,
            locked: false,
            lockAlpha: false,
            clip: false,
            collapsed: false,
            effects: {},
            maskEnabled: true,
            mask: null,
          }))
        : p.nodes;
    if (!entries?.length) throw new Error("Ce projet ne contient aucun calque.");

    const loadInto = async (dataUrl: string, canvas: HTMLCanvasElement) => {
      const img = await createImageBitmap(await (await fetch(dataUrl)).blob());
      ctx2d(canvas).drawImage(img, 0, 0);
    };

    const doc = new EditorDocument(p.width, p.height, p.name);
    const idMap = new Map<string, string>();
    for (const e of entries) {
      const n = doc.makeNode(e.type, e.name);
      idMap.set(e.id, n.id);
      Object.assign(n, {
        visible: e.visible,
        opacity: e.opacity,
        blend: e.blend,
        locked: e.locked,
        lockAlpha: e.lockAlpha,
        clip: e.clip,
        collapsed: e.collapsed,
        effects: e.effects ?? {},
        maskEnabled: e.maskEnabled ?? true,
      });
      if (e.png && n.type === "layer") {
        await loadInto(e.png, n.canvas);
        n.version = ctx2d(n.canvas).getImageData(0, 0, doc.width, doc.height);
      }
      if (e.mask) {
        n.mask = makeCanvas(doc.width, doc.height);
        await loadInto(e.mask, n.mask);
        n.maskVersion = ctx2d(n.mask).getImageData(0, 0, doc.width, doc.height);
      }
      doc.nodes.push(n);
    }
    entries.forEach((e, i) => (doc.nodes[i].parentId = e.parentId ? (idMap.get(e.parentId) ?? null) : null));
    doc.activeId = doc.nodes[Math.min(p.activeIndex ?? 0, doc.nodes.length - 1)].id;
    doc.filePath = p.texturePath ?? null;
    doc.projectPath = projectPath;
    doc.pushHistory("Ouverture du projet");
    return doc;
  }

  // ---------- cible de peinture ----------

  /** Canvas sur lequel travaillent les outils : pixels du calque actif, ou son masque. */
  private paintTarget(): Target | null {
    const n = this.active;
    if (!n) return null;
    if (n.locked) {
      this.fail(`« ${n.name} » est verrouillé.`);
      return null;
    }
    if (this.editingMask && n.mask) return { node: n, canvas: n.mask, isMask: true };
    if (n.type === "group") {
      this.fail("Choisis un calque : on ne peut pas peindre directement sur un groupe (sauf sur son masque).");
      return null;
    }
    return { node: n, canvas: n.canvas, isMask: false };
  }

  /**
   * Applique un tampon de trait sur `out` en respectant la sélection, le
   * verrou de transparence et le mode masque.
   */
  private applyBuffer(
    target: { node: DocNode; isMask: boolean },
    buffer: HTMLCanvasElement,
    opacity: number,
    erase: boolean,
    color: string,
    out: HTMLCanvasElement,
  ) {
    let src = buffer;
    let borrowed: HTMLCanvasElement | null = null;
    if (this.selection) {
      borrowed = borrow(this.width, this.height);
      const b = ctx2d(borrowed);
      b.drawImage(buffer, 0, 0);
      b.globalCompositeOperation = "destination-in";
      b.drawImage(this.selection, 0, 0);
      src = borrowed;
    }
    const o = ctx2d(out);
    o.save();
    o.globalAlpha = opacity;
    if (target.isMask) {
      // Sur un masque : couleur claire = révéler, couleur sombre ou gomme = cacher.
      o.globalCompositeOperation = erase || luminance(color) < 0.5 ? "destination-out" : "source-over";
    } else if (erase) {
      o.globalCompositeOperation = "destination-out";
    } else {
      o.globalCompositeOperation = target.node.lockAlpha ? "source-atop" : "source-over";
    }
    o.drawImage(src, 0, 0);
    o.restore();
    if (borrowed) giveBack(borrowed);
  }

  // ---------- outils ----------

  pickColor(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    const [r, g, b, a] = ctx2d(this.flatten()).getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
    if (a === 0) return null;
    return rgbToHex(r, g, b);
  }

  private selectionModeFrom(s: ToolSettings, m: Modifiers): SelectionMode {
    // Maj ou Ctrl maintenu : on cumule les sélections.
    const add = m.shift || m.ctrl;
    if (add && m.alt) return "intersect";
    if (add) return "add";
    if (m.alt) return "subtract";
    return s.selectionMode;
  }

  /** Alt + clic avec l'outil clone : définit la zone source. */
  setCloneSource(x: number, y: number) {
    this.cloneSource = { x, y };
    this.cloneOffset = null;
    this.emit();
  }

  pointerDown(tool: Tool, x: number, y: number, s: ToolSettings, m: Modifiers = {}) {
    if (this.gesture) return;
    const start = { x, y };
    const base: Gesture = {
      tool,
      start,
      last: start,
      buffer: null,
      erase: false,
      opacity: s.opacity,
      target: null,
      node: null,
      settings: s,
      mods: m,
      distance: 0,
    };

    if (tool === "wand") return this.magicWand(x, y, s, base);
    if (tool === "polyLasso" || tool === "polygon") {
      if (this.addPolyPoint(x, y) === "close") this.finishPoly(tool, s, m);
      return;
    }
    if (tool === "pen") return this.penDown(x, y);
    if (tool === "selRect" || tool === "selEllipse" || tool === "lasso") {
      this.gesture = base;
      if (tool === "lasso") this.overlay = { kind: "lasso", points: [start] };
      return;
    }

    const target = this.paintTarget();
    if (!target) return;
    if (tool === "text") {
      if (target.isMask) return this.fail("Le texte ne peut pas être posé sur un masque.");
      return this.drawText(x, y, s);
    }
    if (tool === "fill") return this.bucketFill(target, x, y, s);
    if (tool === "clone" && !this.cloneSource) return this.fail("Clone : fais d'abord Alt + clic sur la zone à copier.");
    if (tool === "stamp" && !this.stampImage) return this.fail("Tampon : choisis d'abord une image dans les options de l'outil.");

    const g: Gesture = { ...base, buffer: makeCanvas(this.width, this.height), erase: tool === "eraser", target: target.canvas, node: target.node };
    this.gesture = g;

    if (tool === "move") {
      g.buffer = null;
      const baseCanvas = cloneCanvas(target.canvas);
      const piece = cloneCanvas(target.canvas);
      if (this.selection) {
        const p = ctx2d(piece);
        p.globalCompositeOperation = "destination-in";
        p.drawImage(this.selection, 0, 0);
        const b = ctx2d(baseCanvas);
        b.globalCompositeOperation = "destination-out";
        b.drawImage(this.selection, 0, 0);
      } else {
        ctx2d(baseCanvas).clearRect(0, 0, this.width, this.height);
      }
      g.float = { base: baseCanvas, piece, selection: this.selection ? cloneCanvas(this.selection) : null };
      return;
    }
    if (DIRECT_TOOLS.includes(tool)) {
      g.buffer = null;
      this.directDab(x, y);
      this.emit();
      return;
    }
    if (tool === "clone") {
      g.source = cloneCanvas(target.canvas);
      if (!this.cloneOffset) this.cloneOffset = { x: this.cloneSource!.x - x, y: this.cloneSource!.y - y };
    }
    if (PAINT_TOOLS.includes(tool)) {
      this.paintSegment(x, y, x, y);
      if (tool === "airbrush") {
        g.timer = window.setInterval(() => {
          if (this.gesture !== g) return;
          this.airbrushDab(g.last.x, g.last.y);
          this.emit();
        }, 40);
      }
    }
    this.emit();
  }

  /** Reprend le trait en cours depuis un nouveau point, sans tracer de ligne (saut de couture UV). */
  breakStroke(x: number, y: number) {
    if (this.gesture) this.gesture.last = { x, y };
  }

  /** Vrai si un geste est en cours. */
  get busy() {
    return !!this.gesture;
  }

  /** Déplacement sans bouton enfoncé (aperçu du polygone). */
  hover(tool: Tool, x: number, y: number) {
    if (this.overlay?.kind === "poly" && (tool === "polygon" || tool === "polyLasso")) {
      this.overlay = { ...this.overlay, cursor: { x, y } };
      this.emit();
    }
  }

  pointerMove(tool: Tool, x: number, y: number, s: ToolSettings, m: Modifiers = {}) {
    const g = this.gesture;
    if (!g) {
      if (tool === "pen" && this.penDragIndex !== null) this.penDrag(x, y);
      return;
    }
    g.mods = m;
    const { start } = g;
    let ex = x;
    let ey = y;

    if (g.wand) {
      // Glisser à droite augmente la tolérance, à gauche la diminue.
      const dx = x - start.x;
      const tol = Math.max(0, Math.min(255, g.settings.tolerance + (dx * 255) / Math.max(64, this.width * 0.5)));
      if (Math.abs(tol - g.wand.tol) >= 1) {
        g.wand.tol = tol;
        this.wandPreview(g);
      }
      return;
    }

    switch (tool) {
      case "brush":
      case "pencil":
      case "eraser":
      case "airbrush":
      case "clone":
      case "stamp":
        this.paintSegment(g.last.x, g.last.y, x, y);
        break;
      case "blur":
      case "sharpen":
      case "dodge":
      case "burn": {
        const d = Math.hypot(x - g.last.x, y - g.last.y);
        const step = Math.max(1, s.size * 0.3);
        const n = Math.floor(d / step);
        if (n === 0) return;
        for (let i = 1; i <= n; i++) {
          const t = (i * step) / d;
          this.directDab(g.last.x + (x - g.last.x) * t, g.last.y + (y - g.last.y) * t);
        }
        ex = g.last.x + ((x - g.last.x) * n * step) / d;
        ey = g.last.y + ((y - g.last.y) * n * step) / d;
        break;
      }
      case "line": {
        if (m.shift) [ex, ey] = snap45(start.x, start.y, x, y);
        const c = ctx2d(g.buffer!);
        c.clearRect(0, 0, this.width, this.height);
        c.strokeStyle = s.color;
        c.lineWidth = s.size;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(start.x, start.y);
        c.lineTo(ex, ey);
        c.stroke();
        break;
      }
      case "rect":
      case "ellipse": {
        [ex, ey] = m.shift ? square(start.x, start.y, x, y) : [x, y];
        const c = ctx2d(g.buffer!);
        c.clearRect(0, 0, this.width, this.height);
        c.fillStyle = s.color;
        c.strokeStyle = s.color;
        c.lineWidth = s.size;
        c.beginPath();
        if (tool === "rect") c.rect(start.x, start.y, ex - start.x, ey - start.y);
        else c.ellipse((start.x + ex) / 2, (start.y + ey) / 2, Math.abs(ex - start.x) / 2, Math.abs(ey - start.y) / 2, 0, 0, Math.PI * 2);
        if (s.fillShape) c.fill();
        else c.stroke();
        break;
      }
      case "gradient": {
        if (m.shift) [ex, ey] = snap45(start.x, start.y, x, y);
        this.drawGradient(g.buffer!, start.x, start.y, ex, ey, s);
        this.overlay = { kind: "shape", shape: "line", x0: start.x, y0: start.y, x1: ex, y1: ey };
        break;
      }
      case "move": {
        const f = g.float!;
        const dx = Math.round(x - start.x);
        const dy = Math.round(y - start.y);
        const c = ctx2d(g.target!);
        c.clearRect(0, 0, this.width, this.height);
        c.drawImage(f.base, 0, 0);
        c.drawImage(f.piece, dx, dy);
        if (f.selection && this.selection) {
          const sc = ctx2d(this.selection);
          sc.clearRect(0, 0, this.width, this.height);
          sc.drawImage(f.selection, dx, dy);
          this.selectionOutline = null;
        }
        break;
      }
      case "selRect":
      case "selEllipse":
        [ex, ey] = m.shift && !m.alt ? square(start.x, start.y, x, y) : [x, y];
        this.overlay = { kind: "shape", shape: tool === "selRect" ? "rect" : "ellipse", x0: start.x, y0: start.y, x1: ex, y1: ey };
        break;
      case "lasso":
        if (this.overlay?.kind === "lasso") this.overlay.points.push({ x, y });
        break;
    }
    g.last = { x: ex, y: ey };
    this.emit();
  }

  pointerUp(tool: Tool) {
    const g = this.gesture;
    if (!g) {
      if (tool === "pen") this.penDragIndex = null;
      return;
    }
    if (g.timer) clearInterval(g.timer);
    const overlay = this.overlay;
    this.gesture = null;
    this.overlay = null;

    if (g.wand) {
      // On repart de la sélection d'avant pour n'avoir qu'une étape d'historique.
      const w = g.wand;
      this.wandTolerance = null;
      this.lastWandTolerance = Math.round(w.tol);
      const result = this.combinedSelection(w.mask!, this.selectionModeFrom(g.settings, g.mods), g.settings.feather, w.before);
      this.setSelectionVersion(result && !isMaskEmpty(result) ? ctx2d(result).getImageData(0, 0, this.width, this.height) : null);
      this.commit(`Baguette magique (tolérance ${Math.round(w.tol)})`);
      return;
    }

    if (tool === "selRect" || tool === "selEllipse" || tool === "lasso") {
      const mode = this.selectionModeFrom(g.settings, g.mods);
      const mask = makeCanvas(this.width, this.height);
      const c = ctx2d(mask);
      c.fillStyle = "#fff";
      c.beginPath();
      if (tool === "lasso") {
        const pts = overlay?.kind === "lasso" ? dedupe(overlay.points) : [];
        if (pts.length < 3) return this.emit();
        c.moveTo(pts[0].x, pts[0].y);
        pts.forEach((p) => c.lineTo(p.x, p.y));
        c.closePath();
      } else {
        const { start, last } = g;
        if (Math.abs(last.x - start.x) < 1 && Math.abs(last.y - start.y) < 1) {
          // Simple clic : on désélectionne, comme dans Photoshop.
          if (mode === "replace") this.deselect();
          else this.emit();
          return;
        }
        if (tool === "selRect") c.rect(start.x, start.y, last.x - start.x, last.y - start.y);
        else c.ellipse((start.x + last.x) / 2, (start.y + last.y) / 2, Math.abs(last.x - start.x) / 2, Math.abs(last.y - start.y) / 2, 0, 0, Math.PI * 2);
      }
      c.fill();
      this.combineSelection(mask, mode, g.settings.feather, labelFor(tool));
      return;
    }

    const node = g.node!;
    if (tool === "move") {
      if (g.float?.selection && this.selection) {
        this.selVersion = ctx2d(this.selection).getImageData(0, 0, this.width, this.height);
        this.selectionOutline = selectionEdges(this.selection);
      }
      this.commitPixels(node, "Déplacer");
      return;
    }
    if (DIRECT_TOOLS.includes(tool)) {
      this.commitPixels(node, labelFor(tool));
      return;
    }
    if (g.buffer) {
      this.applyBuffer({ node, isMask: g.target === node.mask }, g.buffer, g.opacity, g.erase, g.settings.color, g.target!);
      this.commitPixels(node, labelFor(tool));
    }
  }

  // ---------- pinceaux ----------

  private paintSegment(x0: number, y0: number, x1: number, y1: number) {
    const g = this.gesture!;
    const s = g.settings;
    const c = ctx2d(g.buffer!);
    const radius = Math.max(0.5, s.size / 2);
    const color = g.erase ? "#000000" : s.color;

    if (g.tool === "pencil") {
      // Crayon : pixels nets, sans anticrénelage.
      c.fillStyle = color;
      const size = Math.max(1, Math.round(s.size));
      const half = Math.floor(size / 2);
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        c.fillRect(Math.floor(x0 + (x1 - x0) * t) - half, Math.floor(y0 + (y1 - y0) * t) - half, size, size);
      }
      return;
    }

    if (g.tool === "airbrush") {
      const d = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(1, Math.ceil(d / Math.max(1, radius * 0.5)));
      for (let i = 0; i <= n; i++) this.airbrushDab(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
      return;
    }

    if (g.tool === "clone" || g.tool === "stamp") {
      const d = Math.hypot(x1 - x0, y1 - y0);
      const spacing = g.tool === "stamp" ? this.stampSize(s).w * 0.9 : Math.max(1, radius * 0.25);
      if (d === 0) {
        if (g.distance === 0) {
          this.imageDab(x0, y0);
          g.distance = 0.0001;
        }
        return;
      }
      let travelled = 0;
      while (g.distance + (d - travelled) >= spacing) {
        travelled += spacing - g.distance;
        const t = travelled / d;
        this.imageDab(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
        g.distance = 0;
      }
      g.distance += d - travelled;
      return;
    }

    if ((g.tool === "brush" || g.tool === "eraser") && s.brushTip && s.brushTip !== "round") {
      this.proceduralSegment(x0, y0, x1, y1, color);
      return;
    }

    if (s.hardness >= 0.99) {
      c.strokeStyle = color;
      c.lineWidth = radius * 2;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
      return;
    }
    const [r, gg, b] = hexToRgb(color);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const step = Math.max(1, radius * 0.25);
    const count = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      const grad = c.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(${r},${gg},${b},1)`);
      grad.addColorStop(Math.max(0.01, s.hardness), `rgba(${r},${gg},${b},1)`);
      grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      c.fillStyle = grad;
      c.beginPath();
      c.arc(x, y, radius, 0, Math.PI * 2);
      c.fill();
    }
  }

  /** Phase 15 : pinceau procédural, une touche tous les `brushSpacing` % de la taille. */
  private proceduralSegment(x0: number, y0: number, x1: number, y1: number, color: string) {
    const g = this.gesture!;
    const s = g.settings;
    const size = Math.max(2, s.size);
    const spacing = Math.max(1, (size * (s.brushSpacing ?? 25)) / 100);
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (d === 0) {
      if (g.distance === 0) {
        this.proceduralDab(x0, y0, color);
        g.distance = 0.0001;
      }
      return;
    }
    let travelled = 0;
    while (g.distance + (d - travelled) >= spacing) {
      travelled += spacing - g.distance;
      const t = travelled / d;
      this.proceduralDab(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, color);
      g.distance = 0;
    }
    g.distance += d - travelled;
  }

  private proceduralDab(x: number, y: number, color: string) {
    const g = this.gesture!;
    const s = g.settings;
    const c = ctx2d(g.buffer!);
    const sizeJ = (s.brushSizeJitter ?? 0) / 100;
    const size = Math.max(2, s.size * (1 - sizeJ * Math.random()));
    const scatter = ((s.brushScatter ?? 0) / 100) * s.size;
    const px = x + (Math.random() - 0.5) * 2 * scatter;
    const py = y + (Math.random() - 0.5) * 2 * scatter;
    const angle = (Math.random() - 0.5) * 2 * Math.PI * ((s.brushAngleJitter ?? 0) / 100);
    const tip = brushTip(s.brushTip!, size, s.hardness);
    const dab = borrow(Math.ceil(size), Math.ceil(size));
    const dg = ctx2d(dab);
    dg.clearRect(0, 0, dab.width, dab.height);
    dg.drawImage(tip, 0, 0, size, size);
    dg.globalCompositeOperation = "source-in";
    dg.fillStyle = g.erase ? color : jitterColor(color, (s.brushColorJitter ?? 0) / 100);
    dg.fillRect(0, 0, dab.width, dab.height);
    dg.globalCompositeOperation = "source-over";
    c.save();
    c.translate(px, py);
    c.rotate(angle);
    c.drawImage(dab, 0, 0, size, size, -size / 2, -size / 2, size, size);
    c.restore();
    giveBack(dab);
  }

  /** Aérographe : dépôt progressif, la couleur s'accumule tant qu'on reste appuyé. */
  private airbrushDab(x: number, y: number) {
    const g = this.gesture!;
    const s = g.settings;
    const c = ctx2d(g.buffer!);
    const radius = Math.max(1, s.size / 2);
    const [r, gg, b] = hexToRgb(s.color);
    const a = Math.max(0.01, s.flow) * 0.25;
    const grad = c.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, `rgba(${r},${gg},${b},${a})`);
    grad.addColorStop(Math.min(0.99, Math.max(0, s.hardness * 0.8)), `rgba(${r},${gg},${b},${a * 0.7})`);
    grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    c.fillStyle = grad;
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fill();
  }

  private stampSize(s: ToolSettings) {
    const img = this.stampImage!;
    const k = s.stampScale / 100;
    return { w: Math.max(1, img.width * k), h: Math.max(1, img.height * k) };
  }

  /** Dépôt d'image : morceau cloné (clone) ou image du tampon. */
  private imageDab(x: number, y: number) {
    const g = this.gesture!;
    const s = g.settings;
    const c = ctx2d(g.buffer!);
    if (g.tool === "stamp") {
      const { w, h } = this.stampSize(s);
      c.drawImage(this.stampImage!, x - w / 2, y - h / 2, w, h);
      return;
    }
    const radius = Math.max(1, s.size / 2);
    const size = Math.ceil(radius * 2);
    const dab = borrow(size, size);
    const d = ctx2d(dab);
    d.drawImage(g.source!, x + this.cloneOffset!.x - radius, y + this.cloneOffset!.y - radius, size, size, 0, 0, size, size);
    const grad = d.createRadialGradient(radius, radius, 0, radius, radius, radius);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(Math.max(0.01, s.hardness), "rgba(0,0,0,1)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    d.globalCompositeOperation = "destination-in";
    d.fillStyle = grad;
    d.fillRect(0, 0, size, size);
    d.globalCompositeOperation = "source-over";
    c.drawImage(dab, x - radius, y - radius);
    giveBack(dab);
  }

  /** Flou, netteté, densité − et densité + : modifient directement la cible. */
  private directDab(x: number, y: number) {
    const g = this.gesture!;
    const s = g.settings;
    const target = g.target!;
    const radius = Math.max(2, s.size / 2);
    const pad = g.tool === "blur" ? Math.ceil(radius * 0.5) + 2 : 2;
    const x0 = Math.max(0, Math.floor(x - radius - pad));
    const y0 = Math.max(0, Math.floor(y - radius - pad));
    const x1 = Math.min(this.width, Math.ceil(x + radius + pad));
    const y1 = Math.min(this.height, Math.ceil(y + radius + pad));
    const w = x1 - x0;
    const h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    const tc = ctx2d(target);
    const orig = tc.getImageData(x0, y0, w, h);
    let mod: ImageData;

    if (g.tool === "blur") {
      const tmp = borrow(w, h);
      const t = ctx2d(tmp);
      t.filter = `blur(${Math.max(0.5, radius * 0.12 * (0.3 + s.strength))}px)`;
      t.drawImage(target, x0, y0, w, h, 0, 0, w, h);
      t.filter = "none";
      mod = t.getImageData(0, 0, w, h);
      giveBack(tmp);
    } else {
      mod = new ImageData(new Uint8ClampedArray(orig.data), w, h);
      if (g.tool === "sharpen") sharpenRegion(mod, 0.1 + s.strength * 0.4);
      else {
        const dodge = g.tool === "dodge";
        const k = 0.3;
        const d = mod.data;
        for (let i = 0; i < d.length; i += 4) {
          for (let ch = 0; ch < 3; ch++) d[i + ch] = dodge ? d[i + ch] + (255 - d[i + ch]) * k : d[i + ch] * (1 - k);
        }
      }
    }
    const sel = this.selection ? ctx2d(this.selection).getImageData(x0, y0, w, h).data : null;
    const od = orig.data;
    const md = mod.data;
    const hard = Math.min(0.99, s.hardness);
    const strength = g.tool === "dodge" || g.tool === "burn" ? s.strength : 1;
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        const dist = Math.hypot(x0 + xx - x, y0 + yy - y) / radius;
        if (dist >= 1) continue;
        let wgt = (dist <= hard ? 1 : 1 - (dist - hard) / (1 - hard)) * strength;
        const i = (yy * w + xx) * 4;
        if (sel) wgt *= sel[i + 3] / 255;
        if (wgt <= 0) continue;
        for (let ch = 0; ch < 4; ch++) od[i + ch] = od[i + ch] + (md[i + ch] - od[i + ch]) * wgt;
      }
    }
    tc.putImageData(orig, x0, y0);
  }

  // ---------- remplissage, dégradé, texte ----------

  private bucketFill(target: Target, x: number, y: number, s: ToolSettings) {
    const sx = Math.floor(x);
    const sy = Math.floor(y);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return;
    const source = s.sampleAll && !target.isMask ? this.flatten() : target.canvas;
    const mask = floodMask(ctx2d(source).getImageData(0, 0, this.width, this.height), sx, sy, s.tolerance, s.contiguous);
    const buf = makeCanvas(this.width, this.height);
    const b = ctx2d(buf);
    b.drawImage(mask, 0, 0);
    b.globalCompositeOperation = "source-in";
    b.fillStyle = s.color;
    b.fillRect(0, 0, this.width, this.height);
    this.applyBuffer(target, buf, s.opacity, false, s.color, target.canvas);
    this.commitPixels(target.node, "Remplissage");
  }

  private drawGradient(buf: HTMLCanvasElement, x0: number, y0: number, x1: number, y1: number, s: ToolSettings) {
    const c = ctx2d(buf);
    c.clearRect(0, 0, this.width, this.height);
    const grad =
      s.gradientType === "radial"
        ? c.createRadialGradient(x0, y0, 0, x0, y0, Math.max(1, Math.hypot(x1 - x0, y1 - y0)))
        : c.createLinearGradient(x0, y0, x1, y1);
    const [r, g, b] = hexToRgb(s.color);
    grad.addColorStop(0, s.color);
    grad.addColorStop(1, s.gradientToTransparent ? `rgba(${r},${g},${b},0)` : s.color2);
    c.fillStyle = grad;
    c.fillRect(0, 0, this.width, this.height);
  }

  private drawText(x: number, y: number, s: ToolSettings) {
    const text = s.text.trim();
    if (!text) return this.fail("Texte : écris d'abord ton texte dans les options de l'outil.");
    const n = this.makeNode("layer", `Texte : ${text.slice(0, 20)}`);
    const c = ctx2d(n.canvas);
    c.fillStyle = s.color;
    c.globalAlpha = s.opacity;
    c.font = `${s.bold ? "bold " : ""}${s.fontSize}px "${s.font}"`;
    c.textBaseline = "top";
    text.split("\n").forEach((line, i) => c.fillText(line, x, y + i * s.fontSize * 1.2));
    this.insertAboveActive(n);
    this.commitPixels(n, "Texte");
  }

  /** Tolérance en cours pendant un glisser de baguette magique (affichée à l'écran). */
  wandTolerance: number | null = null;
  /** Dernière tolérance choisie en glissant (reprise dans les options de l'outil). */
  lastWandTolerance: number | null = null;

  private wandOptions(s: ToolSettings, tol: number) {
    return {
      tolerance: tol,
      mode: s.wandMode ?? "lab",
      sample: s.wandSample ?? 1,
      contiguous: s.contiguous,
      diagonal: s.wandDiagonal ?? false,
      antialias: s.wandAntialias ?? true,
      fillHoles: s.wandFillHoles ?? false,
    };
  }

  /** Calcule la sélection de la baguette, sans l'enregistrer dans l'historique. */
  private wandPreview(g: Gesture) {
    const w = g.wand!;
    w.mask = wandMask(w.src, w.sx, w.sy, this.wandOptions(g.settings, w.tol));
    const result = this.combinedSelection(w.mask, this.selectionModeFrom(g.settings, g.mods), g.settings.feather, w.before);
    this.setSelectionVersion(result && !isMaskEmpty(result) ? ctx2d(result).getImageData(0, 0, this.width, this.height) : null);
    this.wandTolerance = Math.round(w.tol);
    this.emit();
  }

  private magicWand(x: number, y: number, s: ToolSettings, g: Gesture) {
    const sx = Math.floor(x);
    const sy = Math.floor(y);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return;
    const n = this.active;
    const source = s.sampleAll || !n || n.type !== "layer" ? this.flatten() : n.canvas;
    const before = this.selection ? ctx2d(this.selection).getImageData(0, 0, this.width, this.height) : null;
    g.wand = { src: new WandSource(ctx2d(source).getImageData(0, 0, this.width, this.height)), sx, sy, before, tol: s.tolerance, mask: null };
    this.gesture = g;
    this.wandPreview(g);
  }

  // ---------- commandes de sélection avancées ----------

  /** Agrandit, réduit, lisse la sélection, ou bouche ses trous. */
  modifySelection(op: "grow" | "shrink" | "smooth" | "fill", radius = 2) {
    if (!this.selection) return;
    const result = morphMask(this.selection, op, radius);
    const labels = { grow: "Agrandir la sélection", shrink: "Réduire la sélection", smooth: "Lisser la sélection", fill: "Boucher les trous" };
    this.setSelectionVersion(isMaskEmpty(result) ? null : ctx2d(result).getImageData(0, 0, this.width, this.height));
    this.commit(labels[op]);
  }




  // ---------- polygone et lasso polygonal ----------

  private addPolyPoint(x: number, y: number): "added" | "close" {
    if (this.overlay?.kind !== "poly") this.overlay = { kind: "poly", points: [], cursor: null };
    const pts = this.overlay.points;
    if (pts.length >= 3 && Math.hypot(pts[0].x - x, pts[0].y - y) < Math.max(4, this.width / 150)) return "close";
    pts.push({ x, y });
    this.emit();
    return "added";
  }

  /** Termine le polygone ou le lasso polygonal (double-clic, Entrée, ou clic sur le premier point). */
  finishPoly(tool: Tool, s: ToolSettings, m: Modifiers = {}) {
    if (this.overlay?.kind !== "poly") return;
    const pts = dedupe(this.overlay.points);
    this.overlay = null;
    if (pts.length < 3) return this.emit();
    if (tool === "polyLasso") {
      const mask = makeCanvas(this.width, this.height);
      const c = ctx2d(mask);
      c.fillStyle = "#fff";
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      pts.forEach((p) => c.lineTo(p.x, p.y));
      c.closePath();
      c.fill();
      this.combineSelection(mask, this.selectionModeFrom(s, m), s.feather, "Lasso polygonal");
      return;
    }
    const target = this.paintTarget();
    if (!target) return this.emit();
    const buf = makeCanvas(this.width, this.height);
    const c = ctx2d(buf);
    c.fillStyle = s.color;
    c.strokeStyle = s.color;
    c.lineWidth = s.size;
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    pts.forEach((p) => c.lineTo(p.x, p.y));
    c.closePath();
    if (s.fillShape) c.fill();
    else c.stroke();
    this.applyBuffer(target, buf, s.opacity, false, s.color, target.canvas);
    this.commitPixels(target.node, "Polygone");
  }

  cancelOverlay() {
    if (this.overlay?.kind === "poly") {
      this.overlay = null;
      this.emit();
      return true;
    }
    return false;
  }

  popPolyPoint() {
    if (this.overlay?.kind === "poly" && this.overlay.points.length) {
      this.overlay.points.pop();
      this.emit();
    }
  }

  get polyInProgress() {
    return this.overlay?.kind === "poly" && this.overlay.points.length > 0;
  }

  // ---------- plume (courbes de Bézier) ----------

  private penDown(x: number, y: number) {
    if (this.penClosed) {
      this.penPath = [];
      this.penClosed = false;
    }
    const first = this.penPath[0];
    if (first && this.penPath.length >= 2 && Math.hypot(first.x - x, first.y - y) < Math.max(5, this.width / 150)) {
      this.penClosed = true;
      this.penDragIndex = null;
      this.emit();
      return;
    }
    this.penPath.push({ x, y, hx: 0, hy: 0 });
    this.penDragIndex = this.penPath.length - 1;
    this.emit();
  }

  private penDrag(x: number, y: number) {
    const p = this.penPath[this.penDragIndex!];
    if (!p) return;
    p.hx = x - p.x;
    p.hy = y - p.y;
    this.emit();
  }

  private tracePen(c: CanvasRenderingContext2D) {
    const pts = this.penPath;
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    const seg = (a: PenPoint, b: PenPoint) => c.bezierCurveTo(a.x + a.hx, a.y + a.hy, b.x - b.hx, b.y - b.hy, b.x, b.y);
    for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]);
    if (this.penClosed) {
      seg(pts[pts.length - 1], pts[0]);
      c.closePath();
    }
  }

  /** Chemin SVG du tracé de la plume (pour l'affichage). */
  penSvgPath() {
    const pts = this.penPath;
    if (!pts.length) return "";
    let d = `M${pts[0].x} ${pts[0].y}`;
    const seg = (a: PenPoint, b: PenPoint) => ` C${a.x + a.hx} ${a.y + a.hy} ${b.x - b.hx} ${b.y - b.hy} ${b.x} ${b.y}`;
    for (let i = 1; i < pts.length; i++) d += seg(pts[i - 1], pts[i]);
    if (this.penClosed && pts.length > 1) d += seg(pts[pts.length - 1], pts[0]) + " Z";
    return d;
  }

  penAction(action: "stroke" | "fill" | "select" | "clear", s: ToolSettings, m: Modifiers = {}) {
    if (action === "clear" || this.penPath.length < 2) {
      this.penPath = [];
      this.penClosed = false;
      this.emit();
      return;
    }
    if (action === "select") {
      const mask = makeCanvas(this.width, this.height);
      const c = ctx2d(mask);
      c.fillStyle = "#fff";
      this.tracePen(c);
      c.fill();
      this.combineSelection(mask, this.selectionModeFrom(s, m), s.feather, "Tracé vers sélection");
      return;
    }
    const target = this.paintTarget();
    if (!target) return;
    const buf = makeCanvas(this.width, this.height);
    const c = ctx2d(buf);
    c.fillStyle = s.color;
    c.strokeStyle = s.color;
    c.lineWidth = s.size;
    c.lineCap = "round";
    c.lineJoin = "round";
    this.tracePen(c);
    if (action === "fill") c.fill();
    else c.stroke();
    this.applyBuffer(target, buf, s.opacity, false, s.color, target.canvas);
    this.commitPixels(target.node, action === "fill" ? "Remplir le tracé" : "Contour du tracé");
  }
}

// ---------- utilitaires ----------

function snap45(x0: number, y0: number, x1: number, y1: number): [number, number] {
  const angle = Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4)) * (Math.PI / 4);
  const d = Math.hypot(x1 - x0, y1 - y0);
  return [x0 + Math.cos(angle) * d, y0 + Math.sin(angle) * d];
}

function square(x0: number, y0: number, x1: number, y1: number): [number, number] {
  const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return [x0 + Math.sign(x1 - x0 || 1) * m, y0 + Math.sign(y1 - y0 || 1) * m];
}

function dedupe(pts: { x: number; y: number }[]) {
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 0.5);
}

const LABELS: Partial<Record<Tool, string>> = {
  brush: "Pinceau",
  pencil: "Crayon",
  airbrush: "Aérographe",
  eraser: "Gomme",
  gradient: "Dégradé",
  line: "Ligne",
  rect: "Rectangle",
  ellipse: "Ellipse",
  stamp: "Tampon",
  blur: "Flou",
  sharpen: "Netteté",
  dodge: "Densité −",
  burn: "Densité +",
  clone: "Clone",
  selRect: "Sélection rectangulaire",
  selEllipse: "Sélection elliptique",
  lasso: "Lasso",
};

function labelFor(tool: Tool) {
  return LABELS[tool] ?? tool;
}

interface ProjectNode {
  id: string;
  type: "layer" | "group";
  parentId: string | null;
  name: string;
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  locked: boolean;
  lockAlpha: boolean;
  clip: boolean;
  collapsed: boolean;
  effects: LayerEffects;
  maskEnabled: boolean;
  png: string | null;
  mask: string | null;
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
  nodes: ProjectNode[];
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
