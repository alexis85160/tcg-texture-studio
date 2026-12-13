import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { tr } from "../lib/i18n";
import {
  Archive,
  Box,
  BrickWall,
  Flag,
  Grid3x3,
  IdCard,
  ImageIcon,
  Layers,
  LayoutGrid,
  LayoutPanelTop,
  Package,
  PackageOpen,
  Rotate3d,
  Save,
  Shield,
  Shuffle,
  Signpost,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Undo2,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { readFile } from "../lib/api";
import * as ai from "../lib/ai";
import type { EditorDocument } from "../lib/editor";
import { flattenLoaded, IMAGE_EXT, loadImage } from "../lib/formats";
import {
  BADGES,
  defaultOptions,
  flatten,
  FONTS,
  generate,
  PATTERNS,
  randomize,
  STYLES,
  TEMPLATES,
  zonesFor,
  type BadgeId,
  type BgType,
  type Deco,
  type Finish,
  type FrameStyle,
  type GenOptions,
  type ImageShape,
  type PatternId,
  type Role,
  type Template,
  type TemplateId,
  type TitleFx,
  type TitlePos,
} from "../lib/generators";
import { builtinModel, normalize, type UvLayout } from "../lib/scene3d";
import { Modal } from "./Dialogs";

const ICONS: Record<TemplateId, React.ReactNode> = {
  card: <IdCard size={20} />,
  cardback: <Layers size={20} />,
  playmat: <LayoutGrid size={20} />,
  booster: <Package size={20} />,
  pack: <PackageOpen size={20} />,
  box: <Box size={20} />,
  deckbox: <Archive size={20} />,
  display: <Store size={20} />,
  poster: <ImageIcon size={20} />,
  banner: <Flag size={20} />,
  sign: <Signpost size={20} />,
  pricetag: <Tag size={20} />,
  logo: <Shield size={20} />,
  shelf: <LayoutPanelTop size={20} />,
  wall: <BrickWall size={20} />,
  floor: <Grid3x3 size={20} />,
};

const GROUPS: Template["group"][] = ["Cartes", "Emballages", "Boutique", "Décor"];
const DECOR: TemplateId[] = ["shelf", "wall", "floor"];

const BG_NAMES: Record<BgType, string> = {
  linear: "Dégradé vertical",
  diagonal: "Dégradé diagonal",
  radial: "Halo central",
  tri: "Trois couleurs",
  solid: "Uni",
  none: "Transparent",
};
const FINISH_NAMES: Record<Finish, string> = { none: "Mate", gloss: "Brillante", foil: "Foil métallisé", holo: "Holographique", glitter: "Paillettes" };
const FX_NAMES: Record<TitleFx, string> = {
  gradient: "Dégradé",
  metal: "Métal",
  neon: "Néon",
  fire: "Feu",
  emboss: "Relief",
  outline: "Contour épais",
  flat: "Simple",
};
const POS_NAMES: Record<TitlePos, string> = { top: "En haut", center: "Au centre", bottom: "En bas" };
const SHAPE_NAMES: Record<ImageShape, string> = {
  window: "Fenêtre",
  rounded: "Arrondie",
  circle: "Cercle",
  diamond: "Losange",
  hex: "Hexagone",
  arch: "Arche",
  full: "Plein cadre",
};
const FRAME_NAMES: Record<FrameStyle, string> = {
  none: "Aucun",
  simple: "Simple",
  double: "Double",
  ornate: "Orné",
  tech: "Techno",
  bulbs: "Ampoules",
};
const DECO_NAMES: Record<keyof Deco, string> = {
  sparkles: "Étincelles",
  rays: "Rayons de lumière",
  bokeh: "Bokeh",
  vignette: "Vignette",
  corners: "Coins décorés",
  glow: "Lueur du titre",
  grain: "Grain",
};
const ROLE_NAMES: Record<Role, string> = {
  hero: "Face avant",
  back: "Dos",
  side: "Côté (nom vertical)",
  top: "Dessus (logo)",
  bottom: "Dessous",
  plain: "Uni décoré",
  empty: "Vide",
};

const PREFS = "ttsu.generator2";
const PRESETS = "ttsu.generator.presets";
type Src = "none" | "doc" | "file";
type Img = CanvasImageSource & { width: number; height: number };
type Base = Omit<GenOptions, "image" | "faces" | "flipY" | "reference">;
type Tab = "style" | "text" | "image" | "badges" | "faces" | "presets";
interface Preset {
  name: string;
  options: Base;
}

export interface GeneratedResult {
  options: GenOptions;
  layers: ReturnType<typeof generate>;
  /** Remplace la texture ouverte (même nom, même fichier) au lieu d'un nouveau projet. */
  replaceOpen: boolean;
  /** Modèle intégré à afficher en 3D. */
  model: string | null;
  name: string;
}

// ---------- couleurs ----------

function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h, s * 100, l * 100];
}
function hsl(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360;
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
const HARMONIES: { id: string; name: string; make: (h: number, s: number) => [string, string, string] }[] = [
  { id: "comp", name: "Complémentaire", make: (h, s) => [hsl(h, s, 45), hsl(h, s, 10), hsl(h + 180, 90, 62)] },
  { id: "analog", name: "Analogue", make: (h, s) => [hsl(h, s, 45), hsl(h - 30, s, 11), hsl(h + 35, 90, 64)] },
  { id: "triad", name: "Triade", make: (h, s) => [hsl(h, s, 45), hsl(h + 120, s * 0.8, 10), hsl(h + 240, 90, 62)] },
  { id: "mono", name: "Monochrome", make: (h, s) => [hsl(h, s, 45), hsl(h, s, 8), hsl(h, Math.min(100, s + 10), 78)] },
];

// ---------- petits contrôles ----------

function Range({ label, value, min, max, step = 1, unit = "", onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className="gen-range">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <b>
        {value}
        {unit}
      </b>
    </label>
  );
}

function Select<T extends string>({ label, value, names, onChange, disabled }: { label: string; value: T; names: Record<T, string>; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <label className="gen-field">
      <span>{label}</span>
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.keys(names) as T[]).map((k) => (
          <option key={k} value={k}>
            {names[k]}
          </option>
        ))}
      </select>
    </label>
  );
}

// ---------- aperçu 3D ----------

function Preview3D({ source, model, tick }: { source: HTMLCanvasElement | null; model: string; tick: number }) {
  const host = useRef<HTMLDivElement>(null);
  const st = useRef<{ tex: THREE.CanvasTexture; canvas: HTMLCanvasElement } | null>(null);

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x404050, 0.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(2, 3, 2);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 100);
    camera.position.set(1.1, 0.7, 2.6);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 2.2;

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide, transparent: true, alphaTest: 0.02 });
    const info = builtinModel(model);
    normalize(info.object);
    tex.flipY = info.flipY;
    info.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.keepMaterial) m.material = mat;
    });
    scene.add(info.object);
    st.current = { tex, canvas };

    const resize = () => {
      const w = el.clientWidth || 300;
      const h = el.clientHeight || 300;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let raf = 0;
    const loop = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      info.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      mat.dispose();
      tex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      st.current = null;
    };
  }, [model]);

  useEffect(() => {
    const s = st.current;
    if (!s || !source) return;
    s.canvas.width = source.width;
    s.canvas.height = source.height;
    s.canvas.getContext("2d")!.drawImage(source, 0, 0);
    s.tex.dispose();
    s.tex.needsUpdate = true;
  }, [tick, source, model]);

  return <div ref={host} className="gen-3d" title="Glisse pour tourner, molette pour zoomer" />;
}

/** Vignette d'une variante, calculée en petit. */
function VariantThumb({ o, onPick }: { o: GenOptions; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = setTimeout(() => {
      const k = Math.min(1, 150 / Math.max(o.width, o.height));
      const small = { ...o, width: Math.max(16, Math.round(o.width * k)), height: Math.max(16, Math.round(o.height * k)) };
      if (ref.current) flatten(generate(small), small.width, small.height, ref.current);
    }, 10);
    return () => clearTimeout(id);
  }, [o]);
  return (
    <button className="gen-variant" onClick={onPick} title="Utiliser cette variante">
      <canvas ref={ref} className="checker" />
    </button>
  );
}

// ---------- dialogue ----------

/** Phase 5 : créer une texture complète à partir d'un template. */
export function GeneratorDialog({
  doc,
  uv,
  onCreate,
  onClose,
}: {
  doc: EditorDocument | null;
  uv: { layout: UvLayout; flipY: boolean } | null;
  onCreate: (r: GeneratedResult) => void;
  onClose: () => void;
}) {
  const initial = useMemo<{ o: Base; style: string }>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(PREFS) ?? "null") as { o: Base; style: string } | null;
      if (s?.o && TEMPLATES.some((t) => t.id === s.o.template)) {
        const t = TEMPLATES.find((x) => x.id === s.o.template)!;
        return { o: { ...defaultOptions(t, STYLES[1]), ...s.o, deco: { ...defaultOptions(t, STYLES[1]).deco, ...s.o.deco } }, style: s.style };
      }
    } catch {
      /* préférences illisibles */
    }
    return { o: defaultOptions(TEMPLATES.find((t) => t.id === "booster")!, STYLES[1]), style: "neon" };
  }, []);
  const [o, setO] = useState<Base>(initial.o);
  const [styleId, setStyleId] = useState(initial.style);
  const history = useRef<Base[]>([]);
  const tpl = TEMPLATES.find((t) => t.id === o.template)!;
  const [tab, setTab] = useState<Tab>("style");
  const [src, setSrc] = useState<Src>(doc ? "doc" : "none");
  const [fileImg, setFileImg] = useState<Img | null>(null);
  const [docImg, setDocImg] = useState<Img | null>(null);
  const can3d = !!(doc && uv && uv.layout.faces.length);
  const [use3d, setUse3d] = useState(false);
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [variants, setVariants] = useState<GenOptions[]>([]);
  const [layerCount, setLayerCount] = useState(0);
  const [tick, setTick] = useState(0);
  const [presets, setPresets] = useState<Preset[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(PRESETS) ?? "[]") as Preset[];
    } catch {
      return [];
    }
  });
  const [presetName, setPresetName] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const aiIllustration = async () => {
    if (!aiPrompt.trim()) return;
    setAiBusy(true);
    setAiError("");
    try {
      const img = await ai.generate({ model: "core", prompt: aiPrompt, aspect: o.template === "banner" ? "21:9" : ["card", "poster", "booster", "pack"].includes(o.template) ? "4:5" : "1:1", style: "fantasy-art" });
      setFileImg(img);
      setSrc("file");
    } catch (e) {
      setAiError(e instanceof Error ? e.message : String(e));
    } finally {
      setAiBusy(false);
    }
  };
  const preview = useRef<HTMLCanvasElement>(null);

  const set = (p: Partial<Base>) => setO((prev) => ({ ...prev, ...p }));
  /** Changement « gros » : mémorisé pour pouvoir revenir en arrière. */
  const replace = (next: Base) => {
    history.current = [...history.current.slice(-19), o];
    setO(next);
  };
  const undo = () => {
    const prev = history.current.pop();
    if (prev) setO(prev);
  };

  const pickStyle = (id: string) => {
    const s = STYLES.find((x) => x.id === id)!;
    setStyleId(id);
    replace({
      ...o,
      colors: s.colors,
      bg: tpl.defaults?.bg ?? s.bg,
      finish: s.finish,
      font: s.font,
      titleFx: tpl.defaults?.titleFx ?? s.titleFx,
      frame: tpl.defaults?.frame ?? s.frame,
      pattern: DECOR.includes(o.template) ? o.pattern : (s.pattern ?? tpl.pattern),
    });
  };
  const pickTemplate = (id: TemplateId) => {
    const t = TEMPLATES.find((x) => x.id === id)!;
    const s = STYLES.find((x) => x.id === styleId) ?? STYLES[0];
    const d = defaultOptions(t, s);
    const keepTitle = o.title && !TEMPLATES.find((x) => x.id === o.template)?.defaults?.title;
    replace({
      ...d,
      colors: o.colors,
      font: o.font,
      finish: o.finish,
      deco: o.deco,
      seed: o.seed,
      title: t.defaults?.title ?? (t.titled ? (keepTitle ? o.title : "Tetramon") : ""),
      faceRoles: undefined,
    });
    setVariants([]);
    if (!t.model) setView("2d");
  };

  // Image de la texture ouverte.
  useEffect(() => {
    if (!doc) return;
    const c = document.createElement("canvas");
    c.width = doc.width;
    c.height = doc.height;
    doc.render(c.getContext("2d")!);
    setDocImg(c);
  }, [doc]);

  const chooseFile = async () => {
    const p = await openDialog({ title: tr("Illustration"), filters: [{ name: tr("Images"), extensions: IMAGE_EXT }] });
    if (typeof p !== "string") return;
    try {
      setFileImg(await flattenLoaded(await loadImage(await readFile(p), p)));
      setSrc("file");
    } catch {
      /* illisible */
    }
  };

  const dims = (): [number, number] => {
    if (use3d && doc) return [doc.width, doc.height];
    const [w, h] = tpl.size;
    return [o.width, Math.round((o.width * h) / w)];
  };
  const [W, H] = dims();

  const full = (base: Base, scale = 1): GenOptions => ({
    ...base,
    width: Math.max(16, Math.round(W * scale)),
    height: Math.max(16, Math.round(H * scale)),
    image: src === "doc" && !use3d ? docImg : src === "file" ? fileImg : null,
    faces: use3d && uv ? uv.layout.faces : null,
    flipY: use3d && uv ? uv.flipY : true,
    reference: use3d ? docImg : null,
  });

  // Aperçu en basse résolution, recalculé à chaque réglage.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const k = Math.min(1, 512 / Math.max(W, H));
      const opts = full(o, k);
      const layers = generate(opts);
      setLayerCount(layers.length);
      const c = preview.current;
      if (!c) return;
      flatten(layers, opts.width, opts.height, c);
      // Texture d'origine discrète sous le patron pour se repérer.
      if (use3d && docImg) {
        const g = c.getContext("2d")!;
        g.globalCompositeOperation = "destination-over";
        g.globalAlpha = 0.35;
        g.drawImage(docImg, 0, 0, opts.width, opts.height);
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
      }
      setTick((t) => t + 1);
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o, src, fileImg, docImg, use3d, W, H]);

  // Zones (faces) du patron, pour l'onglet « Faces ».
  const zones = useMemo(
    () => zonesFor(tpl, W, H, use3d && uv ? uv.layout.faces : null, use3d && uv ? uv.flipY : true, o.faceRoles),
    [tpl, W, H, use3d, uv, o.faceRoles],
  );

  const surprise = () => {
    const seed = Math.floor(Math.random() * 1e6);
    replace(randomize(full(o), seed) as Base);
    setStyleId("");
  };
  const makeVariants = (keepColors: boolean) => {
    const base = full(o);
    const seed = Math.floor(Math.random() * 1e6);
    setVariants(Array.from({ length: 6 }, (_, i) => randomize(base, seed + i * 7919, keepColors)));
  };
  const strip = (g: GenOptions): Base => {
    const { image: _i, faces: _f, flipY: _y, reference: _r, ...rest } = g;
    void _i;
    void _f;
    void _y;
    void _r;
    return { ...rest, width: o.width, height: o.height };
  };

  const harmony = (id: string) => {
    const [h, s] = hexToHsl(o.colors[0]);
    const hm = HARMONIES.find((x) => x.id === id)!;
    replace({ ...o, colors: hm.make(h, Math.max(45, s)) });
  };

  const savePresets = (list: Preset[]) => {
    setPresets(list);
    localStorage.setItem(PRESETS, JSON.stringify(list));
  };
  const addPreset = () => {
    const name = presetName.trim() || `${tpl.name} ${presets.length + 1}`;
    savePresets([...presets.filter((p) => p.name !== name), { name, options: { ...o } }]);
    setPresetName("");
  };

  const badgeOn = (id: BadgeId) => o.badges.find((b) => b.id === id);
  const toggleBadge = (id: BadgeId) => {
    const b = BADGES.find((x) => x.id === id)!;
    set({ badges: badgeOn(id) ? o.badges.filter((x) => x.id !== id) : [...o.badges, { id, text: b.text }] });
  };

  const create = () => {
    localStorage.setItem(PREFS, JSON.stringify({ o, style: styleId }));
    const opts = full(o, 1);
    onCreate({
      options: opts,
      layers: generate(opts),
      replaceOpen: use3d,
      model: use3d ? null : tpl.model,
      name: use3d && doc ? doc.name : `${tpl.name} ${o.title || ""}`.trim(),
    });
  };

  const show3d = view === "3d" && !!tpl.model && !use3d;

  const TABS: [Tab, string][] = [
    ["style", "Style"],
    ["text", "Textes"],
    ["image", "Illustration"],
    ["badges", "Badges et décor"],
    ["faces", "Faces"],
    ["presets", "Presets"],
  ];

  return (
    <Modal title="Générateur de textures" onClose={onClose} wide>
      <div className="gen gen2">
        <div className="gen-templates">
          {GROUPS.map((g) => (
            <div key={g} className="gen-group">
              <span className="gen-group-title">{g}</span>
              {TEMPLATES.filter((t) => t.group === g).map((t) => (
                <button key={t.id} className={`gen-tpl ${o.template === t.id ? "on" : ""}`} onClick={() => pickTemplate(t.id)} title={t.desc} data-tpl={t.id}>
                  {ICONS[t.id]}
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="gen-options">
          <div className="gen-head">
            <p className="muted small gen-desc">{tpl.desc}</p>
            <button className="gen-surprise" onClick={surprise} title="Tire un style, des couleurs, un motif et des effets au hasard">
              <Wand2 size={14} /> Surprends-moi
            </button>
            <button className="icon-btn" onClick={undo} disabled={!history.current.length} title="Revenir au réglage précédent">
              <Undo2 size={15} />
            </button>
          </div>
          <div className="gen-tabs" role="tablist">
            {TABS.map(([id, name]) => (
              <button key={id} role="tab" className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
                {name}
              </button>
            ))}
          </div>

          <div className="gen-pane">
            {tab === "style" && (
              <>
                <div className="gen-field">
                  <span>Style</span>
                  <div className="gen-styles">
                    {STYLES.map((s) => (
                      <button key={s.id} className={`gen-style ${styleId === s.id ? "on" : ""}`} onClick={() => pickStyle(s.id)}>
                        <span className="gen-swatch" style={{ background: `linear-gradient(135deg, ${s.colors[0]}, ${s.colors[1]} 60%, ${s.colors[2]})` }} />
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="gen-row">
                  <label className="gen-field">
                    <span>Couleurs</span>
                    <span className="row gap-s">
                      {o.colors.map((c, i) => (
                        <input
                          key={i}
                          type="color"
                          value={c}
                          title={["Principale", "Fond", "Accent (cadres, titre)"][i]}
                          onChange={(e) => set({ colors: o.colors.map((x, j) => (j === i ? e.target.value : x)) as [string, string, string] })}
                        />
                      ))}
                    </span>
                  </label>
                  <div className="gen-field">
                    <span>Harmonie à partir de la couleur principale</span>
                    <div className="gen-chips">
                      {HARMONIES.map((h) => (
                        <button key={h.id} onClick={() => harmony(h.id)}>
                          {h.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="gen-row">
                  <Select label="Fond" value={o.bg} names={BG_NAMES} onChange={(bg) => set({ bg })} />
                  <label className="gen-field">
                    <span>Motif</span>
                    <select value={o.pattern} onChange={(e) => set({ pattern: e.target.value as PatternId })}>
                      {PATTERNS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Select label="Finition" value={o.finish} names={FINISH_NAMES} onChange={(finish) => set({ finish })} />
                </div>
                {o.pattern !== "none" && (
                  <div className="gen-sub">
                    <Range label="Taille du motif" value={o.patternScale} min={0.3} max={3} step={0.1} unit="×" onChange={(patternScale) => set({ patternScale })} />
                    <Range label="Opacité du motif" value={o.patternOpacity} min={5} max={100} unit=" %" onChange={(patternOpacity) => set({ patternOpacity })} />
                    <Range label="Angle du motif" value={o.patternAngle} min={-90} max={90} unit="°" onChange={(patternAngle) => set({ patternAngle })} />
                  </div>
                )}
                {o.finish !== "none" && (
                  <Range label="Intensité de la finition" value={o.finishStrength} min={5} max={100} unit=" %" onChange={(finishStrength) => set({ finishStrength })} />
                )}
                <label className="gen-field">
                  <span>Taille de la texture</span>
                  <select value={o.width} onChange={(e) => set({ width: Number(e.target.value) })} disabled={use3d}>
                    {[512, 1024, 2048, 4096].map((s) => (
                      <option key={s} value={s}>
                        {s} px de large
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            {tab === "text" && (
              <>
                <label className="gen-field">
                  <span>{o.template === "pricetag" ? "Prix" : "Titre"}</span>
                  <input value={o.title} onChange={(e) => set({ title: e.target.value })} placeholder={tpl.titled ? "Nom de la série" : "(facultatif)"} />
                </label>
                <label className="gen-field">
                  <span>{o.template === "card" ? "Texte de la carte" : o.template === "pricetag" ? "Nom du produit" : "Sous-titre"}</span>
                  <textarea rows={2} value={o.subtitle} onChange={(e) => set({ subtitle: e.target.value })} />
                </label>
                <div className="gen-field">
                  <span>Police</span>
                  <div className="gen-chips fonts">
                    {FONTS.map((f) => (
                      <button key={f.name} className={o.font === f.css ? "on" : ""} style={{ fontFamily: f.css }} onClick={() => set({ font: f.css })}>
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="gen-row">
                  <Select label="Effet du titre" value={o.titleFx} names={FX_NAMES} onChange={(titleFx) => set({ titleFx })} />
                  <Select label="Position du titre" value={o.titlePos} names={POS_NAMES} onChange={(titlePos) => set({ titlePos })} />
                </div>
                <Range label="Taille du titre" value={o.titleSize} min={40} max={200} step={5} unit=" %" onChange={(titleSize) => set({ titleSize })} />
                <label className="check">
                  <input type="checkbox" checked={o.uppercase} onChange={(e) => set({ uppercase: e.target.checked })} /> Titre en majuscules
                </label>
              </>
            )}

            {tab === "image" && (
              <>
                <div className="gen-row">
                  <label className="gen-field">
                    <span>Illustration</span>
                    <select value={src} onChange={(e) => (e.target.value === "file" && !fileImg ? void chooseFile() : setSrc(e.target.value as Src))}>
                      <option value="none">Aucune</option>
                      {doc && !use3d && <option value="doc">Texture ouverte</option>}
                      <option value="file">{fileImg ? "Image choisie" : "Choisir une image…"}</option>
                    </select>
                  </label>
                  {src === "file" && (
                    <button className="gen-file" onClick={chooseFile}>
                      <ImageIcon size={14} /> Changer
                    </button>
                  )}
                  <Select label="Forme" value={o.imageShape} names={SHAPE_NAMES} onChange={(imageShape) => set({ imageShape })} />
                </div>
                <div className="gen-ai">
                  <label className="gen-field">
                    <span>Ou génère l'illustration avec l'IA (≈ {ai.MODELS[0].credits} crédits)</span>
                    <input value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} placeholder="ex. : a fire dragon, trading card art" onKeyDown={(e) => e.key === "Enter" && aiIllustration()} />
                  </label>
                  <button onClick={aiIllustration} disabled={aiBusy || !aiPrompt.trim()}>
                    <Sparkles size={14} /> {aiBusy ? "Génération…" : "Générer"}
                  </button>
                </div>
                {aiError && <p className="ai-error">{aiError}</p>}
                {src === "none" && <p className="muted small">Sans image, la fenêtre d'illustration reçoit un emblème généré aux couleurs du style.</p>}
                <Range label="Zoom" value={o.imageZoom} min={50} max={300} step={5} unit=" %" onChange={(imageZoom) => set({ imageZoom })} />
                <Range label="Décalage horizontal" value={o.imageX} min={-50} max={50} unit=" %" onChange={(imageX) => set({ imageX })} />
                <Range label="Décalage vertical" value={o.imageY} min={-50} max={50} unit=" %" onChange={(imageY) => set({ imageY })} />
                <label className="check">
                  <input type="checkbox" checked={o.imageShadow} onChange={(e) => set({ imageShadow: e.target.checked })} /> Ombre et liseré autour de l'illustration
                </label>
              </>
            )}

            {tab === "badges" && (
              <>
                <div className="gen-field">
                  <span>Badges</span>
                  <div className="gen-badges">
                    {BADGES.map((b) => {
                      const on = badgeOn(b.id);
                      return (
                        <div key={b.id} className={`gen-badge ${on ? "on" : ""}`}>
                          <label className="check">
                            <input type="checkbox" checked={!!on} onChange={() => toggleBadge(b.id)} /> {b.name}
                          </label>
                          {on && (
                            <input
                              value={on.text}
                              onChange={(e) => set({ badges: o.badges.map((x) => (x.id === b.id ? { ...x, text: e.target.value } : x)) })}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                <Select label="Cadre" value={o.frame} names={FRAME_NAMES} onChange={(frame) => set({ frame })} />
                <div className="gen-field">
                  <span>Décorations</span>
                  <div className="gen-decos">
                    {(Object.keys(DECO_NAMES) as (keyof Deco)[]).map((k) => (
                      <label key={k} className="check">
                        <input type="checkbox" checked={o.deco[k]} onChange={(e) => set({ deco: { ...o.deco, [k]: e.target.checked } })} /> {DECO_NAMES[k]}
                      </label>
                    ))}
                  </div>
                </div>
                <Range label="Graine des effets aléatoires" value={o.seed % 1000} min={0} max={999} onChange={(seed) => set({ seed })} />
              </>
            )}

            {tab === "faces" && (
              <>
                <label className={`check ${can3d ? "" : "disabled"}`} title={can3d ? "" : "Ouvre une texture et affiche son modèle en 3D pour utiliser son patron"}>
                  <input
                    type="checkbox"
                    disabled={!can3d}
                    checked={use3d && can3d}
                    onChange={(e) => {
                      setUse3d(e.target.checked);
                      if (e.target.checked && src === "doc") setSrc("none");
                      set({ faceRoles: undefined });
                    }}
                  />{" "}
                  Peindre sur le patron du modèle affiché en 3D
                  {can3d ? ` (${uv!.layout.faces.length} faces, remplace « ${doc!.name} »)` : ""}
                </label>
                <p className="muted small">Choisis ce que reçoit chaque face du patron. Le rôle est deviné d'après le nom de la face.</p>
                <div className="gen-faces">
                  {zones.map((z) => (
                    <label key={z.name} className="gen-face">
                      <span title={`${Math.round(z.w)} × ${Math.round(z.h)} px`}>{z.name}</span>
                      <select
                        value={z.role}
                        onChange={(e) => set({ faceRoles: { ...(o.faceRoles ?? {}), [z.name]: e.target.value as Role } })}
                      >
                        {(Object.keys(ROLE_NAMES) as Role[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_NAMES[r]}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                {o.faceRoles && (
                  <button onClick={() => set({ faceRoles: undefined })}>Rétablir les rôles devinés</button>
                )}
              </>
            )}

            {tab === "presets" && (
              <>
                <div className="gen-row">
                  <label className="gen-field">
                    <span>Nom du preset</span>
                    <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={`${tpl.name} ${presets.length + 1}`} onKeyDown={(e) => e.key === "Enter" && addPreset()} />
                  </label>
                  <button className="primary" onClick={addPreset}>
                    <Save size={14} /> Enregistrer
                  </button>
                </div>
                {!presets.length && <p className="muted small">Aucun preset. Enregistre tes réglages préférés pour les retrouver en un clic.</p>}
                <div className="gen-presets">
                  {presets.map((p) => (
                    <div key={p.name} className="gen-preset">
                      <span className="gen-swatch" style={{ background: `linear-gradient(135deg, ${p.options.colors[0]}, ${p.options.colors[1]} 60%, ${p.options.colors[2]})` }} />
                      <button
                        className="grow"
                        onClick={() => {
                          const t = TEMPLATES.find((x) => x.id === p.options.template) ?? tpl;
                          replace({ ...defaultOptions(t, STYLES[0]), ...p.options });
                        }}
                      >
                        {p.name} <span className="muted tiny">· {TEMPLATES.find((x) => x.id === p.options.template)?.name}</span>
                      </button>
                      <button className="icon-btn" title="Supprimer" onClick={() => savePresets(presets.filter((x) => x !== p))}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="gen-preview">
          <div className="gen-view-switch">
            <button className={view === "2d" ? "on" : ""} onClick={() => setView("2d")}>
              2D
            </button>
            <button className={view === "3d" ? "on" : ""} onClick={() => setView("3d")} disabled={!tpl.model || use3d} title={tpl.model && !use3d ? "Aperçu sur le modèle 3D" : "Pas de modèle 3D pour ce template"}>
              <Rotate3d size={13} /> 3D
            </button>
          </div>
          <canvas ref={preview} className="checker" style={show3d ? { display: "none" } : undefined} />
          {show3d && <Preview3D source={preview.current} model={tpl.model!} tick={tick} />}
          <span className="muted tiny">
            {W} × {H} px · {layerCount} calques modifiables
          </span>
          <div className="gen-variants-head">
            <span>Variantes</span>
            <button onClick={() => makeVariants(false)} title="6 propositions au hasard">
              <Shuffle size={13} /> Tout
            </button>
            <button onClick={() => makeVariants(true)} title="6 propositions en gardant tes couleurs">
              <Shuffle size={13} /> Mêmes couleurs
            </button>
          </div>
          {!!variants.length && (
            <div className="gen-variants">
              {variants.map((v, i) => (
                <VariantThumb
                  key={i}
                  o={v}
                  onPick={() => {
                    replace(strip(v));
                    setStyleId("");
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="modal-actions">
        <span className="muted small">
          {use3d
            ? "Le résultat remplace la texture ouverte (l'original reste en calque masqué « Original (référence) »)."
            : tpl.model
              ? "Crée un nouveau projet et affiche le modèle 3D correspondant."
              : "Crée un nouveau projet."}
        </span>
        <span className="grow" />
        <button onClick={onClose}>Annuler</button>
        <button className="primary" onClick={create}>
          <Sparkles size={15} /> Générer
        </button>
      </div>
    </Modal>
  );
}
