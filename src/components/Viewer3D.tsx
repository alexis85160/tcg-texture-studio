// Vue 3D : affiche la texture en cours d'édition sur un modèle, en temps réel,
// et permet de peindre directement sur le modèle.

import { t, t as t3, tr } from "../lib/i18n";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Brush, Camera, Crosshair, Tags } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildLod, disposeLod, setLight, type LodStats } from "../lib/lod";
import { pbrState, subscribePbr } from "../lib/pbr";
import { PBR_KINDS, type PbrKind } from "../lib/kernels";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import {
  defaultAssetsDir,
  findGameModels,
  indexGameAssets,
  joinPath,
  listFiles,
  readFile,
  saveAssetsDir,
  savedAssetsDir,
  writeTexture,
  type FileEntry,
  type GameModelMatch,
} from "../lib/api";
import type { EditorDocument, Tool, ToolSettings } from "../lib/editor";
import { buildCardModel, type CardModel } from "../lib/cardModel";
import {
  BORDERS,
  composeCard,
  DEFAULT_CARD,
  ELEMENTS,
  EXPANSIONS,
  isRealMonster,
  loadCardData,
  monstersOf,
  RARITIES,
  suggestCard,
  type CardData,
  type CardOptions,
  type ComposedCard,
} from "../lib/gameCard";
import { analyzeUv, BUILTIN_MODELS, drawUvTemplate, builtinModel, faceAt, loadModel, normalize, UP_ARROW, type ModelInfo, type UvLayout } from "../lib/scene3d";

export interface ViewerSettings {
  model: string;
  env: "studio" | "none" | "custom";
  envIntensity: number;
  exposure: number;
  background: "env" | "color";
  bgColor: string;
  sunAzimuth: number;
  sunElevation: number;
  sunIntensity: number;
  sunColor: string;
  ambient: number;
  shadows: boolean;
  grid: boolean;
  wireframe: boolean;
  seams: boolean;
  roughness: number;
  metalness: number;
  tint: string;
  doubleSide: boolean;
  autoRotate: boolean;
  paint: boolean;
  uvOffsetX: number;
  uvOffsetY: number;
  uvScale: number;
  uvRotation: number;
  /** Choisir tout seul le modèle du jeu qui utilise la texture ouverte. */
  autoGame: boolean;
  /** Ce que montre le modèle : la texture, les faces colorées, ou un damier de test. */
  texView: "texture" | "faces" | "checker";
  /** Noms des faces affichés sur le modèle. */
  faceLabels: boolean;
}

const DEFAULTS: ViewerSettings = {
  model: "card",
  env: "studio",
  envIntensity: 1,
  exposure: 1,
  background: "color",
  bgColor: "#24262d",
  sunAzimuth: 45,
  sunElevation: 50,
  sunIntensity: 1.6,
  sunColor: "#fff4e0",
  ambient: 0.35,
  shadows: true,
  grid: true,
  wireframe: false,
  seams: false,
  roughness: 0.55,
  metalness: 0,
  tint: "#ffffff",
  doubleSide: true,
  autoRotate: false,
  paint: false,
  uvOffsetX: 0,
  uvOffsetY: 0,
  uvScale: 1,
  uvRotation: 0,
  autoGame: true,
  texView: "texture",
  faceLabels: false,
};

const KEY = "ttsu.viewer3d";
const PAINTABLE: Tool[] = ["brush", "pencil", "airbrush", "eraser", "clone", "stamp", "blur", "sharpen", "dodge", "burn", "fill", "picker"];

interface Props {
  doc: EditorDocument;
  tool: Tool;
  toolSettings: ToolSettings;
  meshesDir: string | null;
  /** Dossier du jeu (pour trouver l'export AssetRipper). */
  gameDir: string | null;
  onPickColor: (hex: string) => void;
  onUvLayout: (layout: UvLayout | null, flipY: boolean) => void;
  notify: (text: string, kind?: "ok" | "error") => void;
  /** Demande d'afficher un modèle intégré (générateurs). */
  requestModel?: { id: string; n: number } | null;
  /** Face choisie (modifiée seule) : mise en avant sur le modèle. */
  activeFace?: string | null;
  /** Double-clic sur le modèle : choisir la face. */
  onPickFace?: (name: string | null) => void;
  /** Phase 14 : qualité de la vue (allègement des gros modèles). */
  quality?: "auto" | "high" | "low";
  /** Phase 15 : ouvre l'éditeur de matériau PBR. */
  onOpenPbr?: () => void;
}

let appliedRequest = 0;

/** Étale les bords des zones cuites sur quelques pixels (pas de liseré aux coutures). */
function dilate(img: ImageData, passes: number) {
  const { width: w, height: h, data: d } = img;
  for (let p = 0; p < passes; p++) {
    const src = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        if (src[o + 3] > 0) continue;
        let r = 0, g = 0, b = 0, n = 0;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const xx = x + i, yy = y + j;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const q = (yy * w + xx) * 4;
            if (src[q + 3] === 0) continue;
            r += src[q];
            g += src[q + 1];
            b += src[q + 2];
            n++;
          }
        if (n) {
          d[o] = r / n;
          d[o + 1] = g / n;
          d[o + 2] = b / n;
          d[o + 3] = 255;
        }
      }
  }
}

interface TexView {
  mode: ViewerSettings["texView"];
  layout: UvLayout | null;
  flipY: boolean;
}

/** Damier de test : cases numérotées avec une flèche vers le haut, pour lire étirement et sens. */
function drawChecker(g: CanvasRenderingContext2D, w: number, h: number) {
  const n = 8;
  const cw = w / n;
  const ch = h / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const hue = (i * 360) / n;
      g.fillStyle = (i + j) % 2 ? `hsl(${hue} 70% 32%)` : `hsl(${hue} 75% 62%)`;
      g.fillRect(i * cw, j * ch, cw + 1, ch + 1);
      const fs = Math.min(cw, ch) * 0.28;
      g.fillStyle = (i + j) % 2 ? "#ffffff" : "#111111";
      g.font = `700 ${fs}px system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(`${String.fromCharCode(65 + i)}${n - j}`, (i + 0.5) * cw, (j + 0.62) * ch);
      g.fillText("↑", (i + 0.5) * cw, (j + 0.28) * ch);
    }
  g.strokeStyle = "rgba(0,0,0,.6)";
  g.lineWidth = Math.max(1, w / 512);
  g.strokeRect(0, 0, w, h);
}

/** Remplace ou recouvre la texture affichée selon le mode de vue choisi. */
function paintTexView(g: CanvasRenderingContext2D, w: number, h: number, v: TexView) {
  if (v.mode === "checker") {
    g.clearRect(0, 0, w, h);
    drawChecker(g, w, h);
    return;
  }
  if (v.mode !== "faces" || !v.layout) return;
  g.fillStyle = "rgba(0,0,0,.45)";
  g.fillRect(0, 0, w, h);
  drawUvTemplate(g, w, h, v.layout, v.flipY);
  // Flèche « haut » de chaque face.
  for (const f of v.layout.faces) {
    if (!f.info) continue;
    const x = ((f.u0 + f.u1) / 2) * w;
    const y0 = (v.flipY ? 1 - f.v1 : f.v0) * h;
    const y1 = (v.flipY ? 1 - f.v0 : f.v1) * h;
    const size = Math.min((f.u1 - f.u0) * w, Math.abs(y1 - y0)) * 0.3;
    if (size < 8) continue;
    g.save();
    g.translate(x, (y0 + y1) / 2 + size * 0.75);
    g.rotate((f.info.up * Math.PI) / 180);
    g.font = `900 ${size}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = size / 8;
    g.strokeStyle = "#000";
    g.fillStyle = "#fff";
    g.strokeText("↑", 0, 0);
    g.fillText("↑", 0, 0);
    g.restore();
  }
}

/** Place la caméra pour voir tout le modèle, légèrement de trois quarts. */
function frameCamera(camera: THREE.PerspectiveCamera, controls: OrbitControls, object: THREE.Object3D | null) {
  const center = new THREE.Vector3();
  let radius = 1;
  if (object) {
    const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
    center.copy(sphere.center);
    radius = sphere.radius || 1;
  }
  // On tient compte du champ le plus étroit (vertical ou horizontal selon la forme de la vue).
  const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
  const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
  const dist = (radius / Math.sin(Math.min(vHalf, hHalf))) * 1.05;
  const dir = new THREE.Vector3(0.35, 0.3, 1).normalize();
  camera.position.copy(center).addScaledVector(dir, dist);
  camera.near = Math.max(0.001, dist / 100);
  camera.far = dist * 100;
  camera.updateProjectionMatrix();
  controls.target.copy(center);
  controls.update();
}

export default function Viewer3D({ doc, tool, toolSettings, meshesDir, gameDir, onPickColor, onUvLayout, notify, requestModel, activeFace = null, onPickFace, quality = "auto", onOpenPbr }: Props) {
  // Phase 14 : état de l'allègement, lu par la boucle de rendu.
  const perf = useRef({ quality, root: null as THREE.Object3D | null, heavy: false, light: false, interacting: false });
  perf.current.quality = quality;
  const [lodStats, setLodStats] = useState<LodStats | null>(null);
  const [vs, setVs] = useState<ViewerSettings>(() => {
    try {
      const saved = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}"), paint: false };
      // Un modèle importé n'est pas conservé entre deux sessions.
      if (saved.model === "custom" || saved.model === "game" || saved.model === "gamecard") saved.model = DEFAULTS.model;
      return saved;
    } catch {
      return DEFAULTS;
    }
  });
  const set = (patch: Partial<ViewerSettings>) => setVs((v) => ({ ...v, ...patch }));
  const vsRef = useRef(vs);
  vsRef.current = vs;
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(vs)), [vs]);
  useEffect(() => {
    if (!requestModel || requestModel.n <= appliedRequest) return;
    appliedRequest = requestModel.n;
    setVs((v) => ({ ...v, model: requestModel.id }));
  }, [requestModel]);

  // Carte du jeu assemblée (fond, cadre, monstre…) avec la texture ouverte à sa place.
  const [cardData, setCardData] = useState<CardData | null>(null);
  const [cardOpt, setCardOpt] = useState<CardOptions>(() => {
    try {
      return { ...DEFAULT_CARD, ...JSON.parse(localStorage.getItem("ttsu.card3d") ?? "{}") };
    } catch {
      return DEFAULT_CARD;
    }
  });
  const [cardIsSlot, setCardIsSlot] = useState(false);
  const [cardInfo, setCardInfo] = useState("");
  useEffect(() => localStorage.setItem("ttsu.card3d", JSON.stringify(cardOpt)), [cardOpt]);
  const setCard = (p: Partial<CardOptions>) => setCardOpt((o) => ({ ...o, ...p }));
  const card = useRef<{ model: CardModel | null; composed: ComposedCard | null; busy: boolean; again: boolean }>({
    model: null,
    composed: null,
    busy: false,
    again: false,
  });

  const [panel, setPanel] = useState<null | "scene" | "material" | "uv">(null);
  const [modMeshes, setModMeshes] = useState<FileEntry[]>([]);
  const [custom, setCustom] = useState<ModelInfo | null>(null);
  // Modèles du jeu (export AssetRipper).
  const [assetsDir, setAssetsDirState] = useState<string | null>(() => savedAssetsDir());
  const effectiveAssetsDir = assetsDir ?? (gameDir ? defaultAssetsDir(gameDir) : null);
  const [matches, setMatches] = useState<GameModelMatch[]>([]);
  const [matchIdx, setMatchIdx] = useState(0);
  const [gameModel, setGameModel] = useState<ModelInfo | null>(null);
  const [gameStatus, setGameStatus] = useState("");
  const [indexVersion, setIndexVersion] = useState(0);
  const [indexing, setIndexing] = useState(false);
  const [triangles, setTriangles] = useState(0);
  const [layout, setLayout] = useState<UvLayout | null>(null);
  const [hoverFace, setHoverFace] = useState<string | null>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const hdrRef = useRef<HTMLInputElement>(null);

  // Objets three.js gardés entre les rendus.
  const three = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    pmrem: THREE.PMREMGenerator;
    studioEnv: THREE.Texture;
    customEnv: THREE.Texture | null;
    sun: THREE.DirectionalLight;
    hemi: THREE.HemisphereLight;
    grid: THREE.GridHelper;
    ground: THREE.Mesh;
    texCanvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
    material: THREE.MeshStandardMaterial;
    faceUniforms: { uFace: { value: THREE.Vector4 }; uFaceOn: { value: number }; uTime: { value: number } };
    /** Matériau neutre des autres parties d'un modèle du jeu. */
    otherMaterial: THREE.MeshStandardMaterial;
    model: ModelInfo | null;
    seamLines: THREE.LineSegments[];
    requestRender: () => void;
  } | null>(null);

  // ---------- création de la scène ----------

  useEffect(() => {
    const host = hostRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    // PCFSoftShadowMap n'existe plus dans Three.js (r18x) : PCFShadowMap donne désormais les ombres douces.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    camera.position.set(0.6, 0.5, 2.4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x404050, 0.35);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -2;
    sun.shadow.camera.right = sun.shadow.camera.top = 2;
    sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target);

    const grid = new THREE.GridHelper(4, 20, 0x888888, 0x555555);
    grid.position.y = -0.9;
    scene.add(grid);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.3 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.9;
    ground.receiveShadow = true;
    scene.add(ground);

    const texCanvas = document.createElement("canvas");
    const texture = new THREE.CanvasTexture(texCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texture.center.set(0.5, 0.5);
    const material = new THREE.MeshStandardMaterial({ map: texture, transparent: true, alphaTest: 0.01 });
    // Mise en avant d'une face : tout ce qui est hors de sa zone UV est assombri.
    const faceUniforms = { uFace: { value: new THREE.Vector4(0, 0, 1, 1) }, uFaceOn: { value: 0 }, uTime: { value: 0 } };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, faceUniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vFaceUv;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvFaceUv = uv;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vFaceUv;\nuniform vec4 uFace;\nuniform float uFaceOn;\nuniform float uTime;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          if (uFaceOn > 0.5) {
            vec2 fu = vFaceUv;
            bool inside = fu.x >= uFace.x && fu.x <= uFace.z && fu.y >= uFace.y && fu.y <= uFace.w;
            if (!inside) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), 0.7) * 0.3;
            else {
              vec2 d = min(fu - uFace.xy, uFace.zw - fu) / max(uFace.zw - uFace.xy, vec2(1e-5));
              float edge = 1.0 - smoothstep(0.0, 0.025, min(d.x, d.y));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.82, 0.25), edge * (0.55 + 0.35 * sin(uTime * 4.0)));
            }
          }`,
        );
    };
    material.customProgramCacheKey = () => "ttsu-face";

    let needsRender = true;
    const requestRender = () => (needsRender = true);
    controls.addEventListener("change", requestRender);

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      requestRender();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    controls.addEventListener("start", () => (perf.current.interacting = true));
    controls.addEventListener("end", () => (perf.current.interacting = false));
    const dpr = window.devicePixelRatio || 1;
    let lowRes = false;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const moving = controls.update();
      faceUniforms.uTime.value = performance.now() / 1000;
      if (faceUniforms.uFaceOn.value > 0.5) needsRender = true;
      // Phase 14 : modèle allégé et moins de pixels pendant les mouvements.
      const pf = perf.current;
      const active = pf.interacting || moving || controls.autoRotate;
      const wantLight = pf.heavy && (pf.quality === "low" || (pf.quality === "auto" && active));
      if (pf.root && wantLight !== pf.light) {
        setLight(pf.root, wantLight);
        pf.light = wantLight;
        needsRender = true;
      }
      const wantLowRes = pf.quality === "low" || (pf.quality === "auto" && pf.heavy && active);
      if (wantLowRes !== lowRes && dpr > 1) {
        lowRes = wantLowRes;
        renderer.setPixelRatio(lowRes ? 1 : dpr);
        needsRender = true;
      }
      if (needsRender || moving || controls.autoRotate) {
        renderer.render(scene, camera);
        needsRender = false;
      }
    };
    loop();

    three.current = {
      renderer,
      scene,
      camera,
      controls,
      pmrem,
      studioEnv,
      customEnv: null,
      sun,
      hemi,
      grid,
      ground,
      texCanvas,
      texture,
      material,
      faceUniforms,
      otherMaterial: new THREE.MeshStandardMaterial({ color: 0x8a8794, roughness: 0.7, metalness: 0.1 }),
      model: null,
      seamLines: [],
      requestRender,
    };

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      pmrem.dispose();
      texture.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      three.current = null;
    };
  }, []);

  const recomposeRef = useRef<() => void>(() => {});
  const refreshTexRef = useRef<() => void>(() => {});
  const texViewRef = useRef<TexView>({ mode: "texture", layout: null, flipY: true });

  // ---------- texture en direct depuis le document ----------

  useEffect(() => {
    const t = three.current!;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const c = t.texCanvas;
        if (c.width !== doc.width || c.height !== doc.height) {
          c.width = doc.width;
          c.height = doc.height;
          t.texture.dispose();
        }
        const g = c.getContext("2d")!;
        doc.render(g);
        paintTexView(g, c.width, c.height, texViewRef.current);
        t.texture.needsUpdate = true;
        recomposeRef.current();
        t.requestRender();
      });
    };
    update();
    refreshTexRef.current = update;
    const off = doc.subscribe(update);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [doc]);

  // ---------- phase 15 : cartes PBR sur le matériau ----------

  const pbrTex = useRef<Partial<Record<PbrKind, THREE.CanvasTexture>>>({});
  const applyPbrRef = useRef<() => void>(() => {});
  const [pbrOn, setPbrOn] = useState<PbrKind[]>([]);
  applyPbrRef.current = () => {
    const t = three.current;
    if (!t) return;
    const s = pbrState();
    const tex = (kind: PbrKind) => {
      const m = s.maps[kind];
      const old = pbrTex.current[kind];
      if (!m?.enabled) {
        old?.dispose();
        delete pbrTex.current[kind];
        return null;
      }
      let x = old;
      if (!x || x.image !== m.canvas) {
        old?.dispose();
        x = new THREE.CanvasTexture(m.canvas);
        x.colorSpace = THREE.NoColorSpace;
        x.anisotropy = t.texture.anisotropy;
        pbrTex.current[kind] = x;
      }
      // Même placement que la texture de couleur.
      if (x.flipY !== t.texture.flipY) {
        x.flipY = t.texture.flipY;
        x.needsUpdate = true;
      }
      x.center.copy(t.texture.center);
      x.offset.copy(t.texture.offset);
      x.repeat.copy(t.texture.repeat);
      x.rotation = t.texture.rotation;
      return x;
    };
    const mat = t.material;
    mat.normalMap = tex("normal");
    // Texture en convention glTF (v vers le bas) : le vert de la normal map est inversé.
    mat.normalScale.set(s.normalScale, t.texture.flipY ? s.normalScale : -s.normalScale);
    mat.roughnessMap = tex("roughness");
    mat.metalnessMap = tex("metallic");
    mat.aoMap = tex("ao");
    mat.aoMapIntensity = s.aoIntensity;
    const h = tex("height");
    mat.bumpMap = s.bumpScale > 0 ? h : null;
    mat.bumpScale = s.bumpScale;
    mat.roughness = mat.roughnessMap ? 1 : vsRef.current.roughness;
    mat.metalness = mat.metalnessMap ? 1 : vsRef.current.metalness;
    mat.needsUpdate = true;
    setPbrOn(PBR_KINDS.filter((k) => pbrTex.current[k.kind]).map((k) => k.kind));
    t.requestRender();
  };
  useEffect(() => subscribePbr(() => applyPbrRef.current()), []);

  // ---------- modèles ----------

  useEffect(() => {
    if (!meshesDir) return setModMeshes([]);
    listFiles(meshesDir, "obj").then(setModMeshes).catch(() => setModMeshes([]));
  }, [meshesDir]);

  useEffect(() => {
    const t = three.current!;
    let info: ModelInfo;
    if (vs.model === "gamecard") {
      if (!cardData) return;
      card.current.model?.dispose();
      const cm = buildCardModel();
      card.current.model = cm;
      info = { object: cm.object, flipY: true, name: "Carte du jeu" };
    } else if (vs.model === "game") {
      if (!gameModel) return;
      info = gameModel;
    } else if (vs.model === "custom" && custom) info = custom;
    else if (vs.model === "custom" || vs.model.startsWith("mod:")) {
      if (!vs.model.startsWith("mod:")) return;
      const path = vs.model.slice(4);
      let cancelled = false;
      readFile(path)
        .then((bytes) => loadModel(bytes.slice().buffer as ArrayBuffer, path))
        .then((m) => !cancelled && setCustom({ ...m }))
        .then(() => !cancelled && set({ model: "custom" }))
        .catch((e) => {
          notify(`Modèle illisible : ${e instanceof Error ? e.message : e}`, "error");
          set({ model: "card" });
        });
      return () => {
        cancelled = true;
      };
    } else info = builtinModel(vs.model);

    if (t.model) {
      disposeLod(t.model.object);
      perf.current.root = null;
      perf.current.heavy = perf.current.light = false;
      setLodStats(null);
      t.scene.remove(t.model.object);
      t.seamLines.forEach((l) => l.parent?.remove(l));
      t.seamLines = [];
    }
    normalize(info.object);
    info.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.userData.keepMaterial) return;
      if (m.isMesh) {
        const slot = m.userData.slot;
        const groups = (m.geometry as THREE.BufferGeometry).groups;
        // Modèle du jeu : la texture ne va que sur son emplacement de matériau.
        if (typeof slot === "number" && groups.length > 1) {
          const n = Math.max(...groups.map((g) => g.materialIndex ?? 0)) + 1;
          m.material = Array.from({ length: n }, (_, i) => (i === slot ? t.material : t.otherMaterial));
        } else m.material = t.material;
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    t.scene.add(info.object);
    t.model = info;
    t.texture.flipY = info.flipY;
    t.texture.needsUpdate = true;

    // Pose le sol sous le modèle et recadre la caméra.
    const box = new THREE.Box3().setFromObject(info.object);
    t.grid.position.y = t.ground.position.y = box.min.y - 0.001;
    frameCamera(t.camera, t.controls, info.object);

    if (vs.model === "gamecard") {
      setTriangles(0);
      setLayout(null);
      onUvLayout(null, true);
      recomposeRef.current();
      t.requestRender();
      return;
    }
    if (card.current.model) {
      card.current.model.dispose();
      card.current.model = null;
      card.current.composed = null;
    }
    const layout = analyzeUv(info.object);
    setLayout(layout);
    setTriangles(layout.triangles);
    for (const s of layout.seams3d) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(s.positions, 3));
      const line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xff3366, depthTest: false }));
      line.renderOrder = 10;
      line.raycast = () => {};
      s.mesh.add(line);
      t.seamLines.push(line);
    }
    onUvLayout(layout, info.flipY);
    applyPbrRef.current();
    t.requestRender();
    // Phase 14 : version allégée des gros modèles (calculée après l'affichage).
    const root = info.object;
    buildLod(root)
      .then((stats) => {
        if (!stats || three.current?.model?.object !== root) return disposeLod(root);
        perf.current.root = root;
        perf.current.heavy = true;
        setLodStats(stats);
        three.current?.requestRender();
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vs.model, custom, gameModel, cardData]);

  // ---------- carte du jeu assemblée ----------

  useEffect(() => {
    if (!effectiveAssetsDir) return setCardData(null);
    let alive = true;
    loadCardData(effectiveAssetsDir)
      .then((d) => alive && setCardData(d))
      .catch(() => alive && setCardData(null));
    return () => {
      alive = false;
    };
  }, [effectiveAssetsDir]);

  // La texture ouverte fait-elle partie d'une carte ? On choisit la bonne carte.
  useEffect(() => {
    if (!cardData) return setCardIsSlot(false);
    const s = suggestCard(cardData, doc.name);
    setCardIsSlot(!!s);
    if (!s) {
      if (vs.model === "gamecard" && vs.autoGame) set({ model: DEFAULTS.model });
      return;
    }
    setCardOpt((o) => ({ ...o, ...s, back: s.back ?? false }));
    if (vs.autoGame) set({ model: "gamecard" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardData, doc.name]);

  recomposeRef.current = () => {
    const c = card.current;
    const t = three.current;
    if (!t || !c.model || !cardData || vs.model !== "gamecard") return;
    if (c.busy) {
      c.again = true;
      return;
    }
    c.busy = true;
    composeCard(cardData, cardOpt, { name: doc.name, canvas: t.texCanvas })
      .then((r) => {
        const m = c.model;
        if (!m) return;
        if (!c.composed || Math.abs(c.composed.aspect - r.aspect) > 0.001) m.setAspect(r.aspect);
        c.composed = r;
        // Une texture déjà envoyée au GPU ne peut pas changer de taille : on la libère d'abord.
        const put = (tex: THREE.Texture, img: HTMLCanvasElement) => {
          const old = tex.image as HTMLCanvasElement | undefined;
          if (!old || old.width !== img.width || old.height !== img.height) tex.dispose();
          tex.image = img;
          tex.needsUpdate = true;
        };
        put(m.frontTex, r.front);
        if (r.back) put(m.backTex, r.back);
        m.foil.visible = cardOpt.foil && !!r.foil;
        if (r.foil) put(m.foilTex, r.foil);
        m.object.rotation.y = cardOpt.back ? Math.PI : 0;
        const list = monstersOf(cardData, cardOpt.expansion);
        const mon = list[cardOpt.monster];
        setCardInfo(
          `${mon?.Name ?? "Carte"} · ${r.docSide ? `ta texture est ${r.docSide === "back" ? "le dos" : "sur la face"}` : "ta texture n'est pas sur cette carte"}`,
        );
        t.requestRender();
      })
      .catch((e) => setCardInfo(`Carte impossible à assembler : ${e instanceof Error ? e.message : e}`))
      .finally(() => {
        c.busy = false;
        if (c.again) {
          c.again = false;
          recomposeRef.current();
        }
      });
  };

  useEffect(() => {
    recomposeRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardOpt, cardData, vs.model]);

  // ---------- modèles du jeu : recherche automatique selon la texture ouverte ----------

  useEffect(() => {
    if (!effectiveAssetsDir) {
      setMatches([]);
      setGameStatus("");
      return;
    }
    let cancelled = false;
    setGameStatus("Recherche du modèle du jeu…");
    findGameModels(effectiveAssetsDir, doc.name)
      .then((list) => {
        if (cancelled) return;
        setMatches(list);
        setMatchIdx(0);
        if (list.length) {
          setGameStatus(`Modèle du jeu : ${list[0].meshName}`);
          if (vs.autoGame) set({ model: "game" });
        } else {
          setGameStatus("Aucun modèle du jeu trouvé pour cette texture");
          setGameModel(null);
          if (vs.model === "game") set({ model: DEFAULTS.model });
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setMatches([]);
        setGameStatus(assetsDir ? `Export AssetRipper illisible : ${e}` : "");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.name, effectiveAssetsDir, indexVersion]);

  useEffect(() => {
    const match = matches[matchIdx];
    if (vs.model !== "game" || !match) return;
    let cancelled = false;
    readFile(match.meshPath)
      .then((bytes) => loadModel(bytes.slice().buffer as ArrayBuffer, match.meshPath))
      .then((m) => {
        if (cancelled) return;
        m.object.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.userData.slot = match.slot;
        });
        m.name = `${match.meshName} (jeu)`;
        setGameModel(m);
      })
      .catch((e) => !cancelled && notify(`Modèle du jeu illisible : ${e instanceof Error ? e.message : e}`, "error"));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vs.model, matches, matchIdx]);

  const chooseAssetsDir = async () => {
    const dir = await openDialog({ directory: true, title: tr("Dossier d'export AssetRipper"), defaultPath: effectiveAssetsDir ?? undefined });
    if (typeof dir !== "string") return;
    saveAssetsDir(dir);
    setAssetsDirState(dir);
    reindex(dir);
  };

  const reindex = async (dir = effectiveAssetsDir) => {
    if (!dir) return;
    setIndexing(true);
    try {
      const st = await indexGameAssets(dir);
      notify(`Index du jeu : ${st.meshes} modèles, ${st.materials} matériaux, ${st.textures} textures, ${st.links} liens.`);
      setIndexVersion((v) => v + 1);
    } catch (e) {
      notify(`Indexation impossible : ${e}`, "error");
    } finally {
      setIndexing(false);
    }
  };

  // Le patron reste connu après la fermeture de la vue 3D (édition des faces en 2D).

  // ---------- faces : vue, mise en avant, choix, noms ----------

  useEffect(() => {
    texViewRef.current = { mode: vs.texView, layout, flipY: three.current?.model?.flipY ?? true };
    refreshTexRef.current();
  }, [vs.texView, layout]);

  useEffect(() => {
    const t = three.current;
    if (!t) return;
    const f = activeFace && layout ? layout.faces.find((x) => x.name === activeFace) : null;
    t.faceUniforms.uFaceOn.value = f && vs.model !== "gamecard" ? 1 : 0;
    if (f) t.faceUniforms.uFace.value.set(f.u0, f.v0, f.u1, f.v1);
    t.requestRender();
  }, [activeFace, layout, vs.model]);

  /** Face du modèle sous la souris (UV brutes du mesh). */
  const faceUnder = (e: { clientX: number; clientY: number }) => {
    const t = three.current;
    if (!t?.model || !layout?.faces.length) return null;
    const rect = t.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, t.camera);
    const hit = ray.intersectObject(t.model.object, true).find((h) => (h.object as THREE.Mesh).isMesh && h.uv && !h.object.userData.keepMaterial);
    return hit?.uv ? faceAt(layout.faces, hit.uv.x, hit.uv.y) : null;
  };
  const hoverTimer = useRef(0);
  const onHover = (e: React.PointerEvent) => {
    if (painting.current || !layout?.faces.length || e.buttons) return;
    const { clientX, clientY } = e;
    const now = performance.now();
    if (now - hoverTimer.current < 80) return;
    hoverTimer.current = now;
    setHoverFace(faceUnder({ clientX, clientY })?.name ?? null);
  };
  const onDoubleClick = (e: React.MouseEvent) => {
    if (!onPickFace || vs.model === "gamecard") return;
    const f = faceUnder(e);
    onPickFace(f && f.name !== activeFace ? f.name : null);
  };

  // Noms des faces posés sur le modèle (suivent la caméra).
  const labelFaces = vs.faceLabels && layout ? [...layout.faces].filter((f) => f.info).sort((a, b) => b.info!.worldArea - a.info!.worldArea).slice(0, 18) : [];
  useEffect(() => {
    if (!labelFaces.length) return;
    let raf = 0;
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Vector3();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = three.current;
      const host = labelsRef.current;
      if (!t || !host) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      host.querySelectorAll<HTMLElement>("[data-face]").forEach((el, i) => {
        const f = labelFaces[i];
        if (!f?.info) return;
        // Face tournée vers l'arrière (cachée) : son nom n'est pas affiché.
        v.set(...f.info.center);
        n.set(...f.info.normal);
        const back = n.lengthSq() > 0.25 && n.dot(c.copy(t.camera.position).sub(v)) < 0;
        v.project(t.camera);
        el.style.display = v.z > 1 || back ? "none" : "";
        el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
      });
    };
    loop();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vs.faceLabels, layout]);

  // ---------- éclairage, matériau, affichage ----------

  useEffect(() => {
    const t = three.current!;
    const env = vs.env === "studio" ? t.studioEnv : vs.env === "custom" ? t.customEnv : null;
    t.scene.environment = env;
    t.scene.environmentIntensity = vs.envIntensity;
    t.scene.background = vs.background === "env" && env ? env : new THREE.Color(vs.bgColor);
    t.renderer.toneMappingExposure = vs.exposure;

    const az = THREE.MathUtils.degToRad(vs.sunAzimuth);
    const el = THREE.MathUtils.degToRad(vs.sunElevation);
    t.sun.position.set(Math.cos(el) * Math.sin(az) * 4, Math.sin(el) * 4, Math.cos(el) * Math.cos(az) * 4);
    t.sun.intensity = vs.sunIntensity;
    t.sun.color.set(vs.sunColor);
    t.sun.castShadow = vs.shadows;
    t.ground.visible = vs.shadows;
    t.hemi.intensity = vs.ambient;
    t.grid.visible = vs.grid;

    t.material.roughness = vs.roughness;
    t.material.metalness = vs.metalness;
    t.material.color.set(vs.tint);
    t.material.wireframe = vs.wireframe;
    t.material.side = vs.doubleSide ? THREE.DoubleSide : THREE.FrontSide;
    t.material.needsUpdate = true;

    t.texture.offset.set(vs.uvOffsetX, vs.uvOffsetY);
    t.texture.repeat.set(vs.uvScale, vs.uvScale);
    t.texture.rotation = THREE.MathUtils.degToRad(vs.uvRotation);
    applyPbrRef.current();

    t.seamLines.forEach((l) => (l.visible = vs.seams));
    t.controls.autoRotate = vs.autoRotate;

    // En mode peinture, le clic gauche peint : on tourne avec le clic droit.
    t.controls.mouseButtons = vs.paint
      ? { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    t.requestRender();
  }, [vs]);

  // ---------- peinture sur le modèle ----------

  const painting = useRef<{ last: { x: number; y: number } | null } | null>(null);

  const hitToDoc = (e: React.PointerEvent): { x: number; y: number } | null => {
    const t = three.current!;
    if (!t.model) return null;
    const rect = t.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, t.camera);
    // Seuls les triangles comptent (les lignes de couture ne doivent pas capter le clic).
    const hit = ray.intersectObject(t.model.object, true).find((h) => (h.object as THREE.Mesh).isMesh && h.uv);
    if (!hit?.uv) return null;
    const side = hit.object.userData.cardSide as "front" | "back" | undefined;
    if (side) {
      // Carte assemblée : pixel de la face → pixel de la texture ouverte.
      const r = card.current.composed;
      if (!r?.docMatrix || r.docSide !== side) return null;
      const face = side === "front" ? r.front : r.back!;
      const p = r.docMatrix.inverse().transformPoint(new DOMPoint(hit.uv.x * face.width, (1 - hit.uv.y) * face.height));
      if (p.x < 0 || p.y < 0 || p.x > doc.width || p.y > doc.height) return null;
      return { x: p.x, y: p.y };
    }
    // Les UV affichées passent par la transformation de texture (décalage, échelle, rotation).
    t.texture.updateMatrix();
    const uv = hit.uv.clone().applyMatrix3(t.texture.matrix);
    const u = uv.x - Math.floor(uv.x);
    const v = uv.y - Math.floor(uv.y);
    return { x: u * doc.width, y: (t.model.flipY ? 1 - v : v) * doc.height };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!vs.paint || e.button !== 0 || !PAINTABLE.includes(tool)) return;
    const p = hitToDoc(e);
    if (!p) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    if (tool === "clone" && e.altKey) return doc.setCloneSource(p.x, p.y);
    if (tool === "picker" || e.altKey) {
      const hex = doc.pickColor(p.x, p.y);
      if (hex) onPickColor(hex);
      return;
    }
    painting.current = { last: p };
    doc.pointerDown(tool, p.x, p.y, toolSettings, { shift: e.shiftKey });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const st = painting.current;
    if (!st) return;
    const p = hitToDoc(e);
    if (!p) {
      st.last = null;
      return;
    }
    // Saut dans la texture (couture UV ou sortie du modèle) : on ne relie pas les points.
    const jump = !st.last || Math.hypot(p.x - st.last.x, p.y - st.last.y) > Math.max(doc.width, doc.height) * 0.15;
    if (jump) doc.breakStroke(p.x, p.y);
    doc.pointerMove(tool, p.x, p.y, toolSettings, { shift: e.shiftKey });
    st.last = p;
  };

  const onPointerUp = () => {
    if (!painting.current) return;
    painting.current = null;
    doc.pointerUp(tool);
  };

  // ---------- actions ----------

  const importModel = async (file: File) => {
    try {
      const m = await loadModel(await file.arrayBuffer(), file.name);
      setCustom(m);
      set({ model: "custom" });
    } catch (e) {
      notify(`Import impossible : ${e instanceof Error ? e.message : e}`, "error");
    }
  };

  const importHdr = async (file: File) => {
    const t = three.current!;
    const url = URL.createObjectURL(file);
    try {
      const tex = await new HDRLoader().loadAsync(url);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      t.customEnv = t.pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
      set({ env: "custom", background: "env" });
      // Force la mise à jour même si env valait déjà "custom".
      setVs((v) => ({ ...v }));
    } catch (e) {
      notify(`HDR illisible : ${e instanceof Error ? e.message : e}`, "error");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const screenshot = async () => {
    const t = three.current!;
    t.renderer.render(t.scene, t.camera);
    const blob = await new Promise<Blob | null>((r) => t.renderer.domElement.toBlob(r, "image/png"));
    if (!blob) return;
    const path = await saveDialog({ title: tr("Capture de la vue 3D"), defaultPath: `${doc.name}_3d.png`, filters: [{ name: tr("PNG"), extensions: ["png"] }] });
    if (!path) return;
    await writeTexture(path, new Uint8Array(await blob.arrayBuffer()), false)
      .then(() => notify("Capture enregistrée."))
      .catch((e) => notify(String(e), "error"));
  };

  /** Applique le réglage UV (décalage, échelle, rotation) directement aux UV du modèle. */
  const bakeUv = () => {
    const t = three.current!;
    if (!t.model) return;
    t.texture.updateMatrix();
    const m = t.texture.matrix;
    const v = new THREE.Vector2();
    t.model.object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const uv = mesh.isMesh ? (mesh.geometry.attributes.uv as THREE.BufferAttribute | undefined) : undefined;
      if (!uv) return;
      for (let i = 0; i < uv.count; i++) {
        v.set(uv.getX(i), uv.getY(i)).applyMatrix3(m);
        uv.setXY(i, v.x, v.y);
      }
      uv.needsUpdate = true;
    });
    set({ uvOffsetX: 0, uvOffsetY: 0, uvScale: 1, uvRotation: 0 });
    const nl = analyzeUv(t.model.object);
    setLayout(nl);
    onUvLayout(nl, t.model.flipY);
    notify("UV du modèle modifiées. Exporte le modèle en OBJ pour l'utiliser dans le jeu.");
  };

  const makeTemplate = () => {
    const t = three.current;
    if (!t?.model) return;
    const layout = analyzeUv(t.model.object);
    doc.addLayerWith(`Gabarit ${t.model.name}`, (ctx, w, h) => drawUvTemplate(ctx, w, h, layout, t.model!.flipY), "Gabarit UV");
    notify("Calque gabarit ajouté : peins chaque face dans sa zone, puis masque ou supprime le gabarit.");
  };

  const exportObj = async () => {
    const t = three.current!;
    if (!t.model) return;
    const text = new OBJExporter().parse(t.model.object);
    const suggested = `${doc.name}_Mesh.obj`;
    const path = meshesDir
      ? await saveDialog({ title: tr("Exporter le modèle (OBJ)"), defaultPath: joinPath(meshesDir, suggested), filters: [{ name: tr("OBJ"), extensions: ["obj"] }] })
      : await saveDialog({ title: tr("Exporter le modèle (OBJ)"), defaultPath: suggested, filters: [{ name: tr("OBJ"), extensions: ["obj"] }] });
    if (!path) return;
    await writeTexture(path, new TextEncoder().encode(text), true)
      .then(() => notify("Modèle exporté en OBJ."))
      .catch((e) => notify(String(e), "error"));
  };

  /** Phase 15 : export glTF binaire (.glb) avec la texture et les cartes PBR. */
  const exportGltf = async () => {
    const t = three.current!;
    if (!t.model) return;
    const root = t.model.object;
    const suggested = `${doc.name.replace(/\.[a-z0-9]+$/i, "")}.glb`;
    const path = await saveDialog({ title: tr("Exporter le modèle (glTF)"), defaultPath: suggested, filters: [{ name: "glTF (GLB)", extensions: ["glb"] }] });
    if (!path) return;
    const seams = t.seamLines.map((l) => l.visible);
    setLight(root, false);
    t.seamLines.forEach((l) => (l.visible = false));
    try {
      const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
      const glb = (await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true, maxTextureSize: 8192 })) as ArrayBuffer;
      await writeTexture(path, new Uint8Array(glb), false);
      notify(t3("Modèle exporté en glTF ({0} Ko), avec la texture et les cartes PBR.", Math.round(glb.byteLength / 1024)));
    } catch (e) {
      notify(t3("Export glTF impossible : {0}", e instanceof Error ? e.message : String(e)), "error");
    } finally {
      t.seamLines.forEach((l, i) => (l.visible = seams[i]));
      t.requestRender();
    }
  };

  /**
   * Phase 15 : cuisson. Le modèle est rendu « à plat » dans l'espace de sa
   * texture (UV), avec la lumière, les ombres et les cartes PBR de la scène.
   * "full" : couleur finale ; "light" : lumière et ombres seules (calque Produit).
   */
  const bake = async (mode: "full" | "light") => {
    const t = three.current!;
    if (!t.model) return;
    const root = t.model.object;
    const w = doc.width;
    const h = doc.height;
    const mat = t.material.clone();
    if (mode === "light") {
      const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      white.needsUpdate = true;
      white.flipY = t.texture.flipY;
      white.center.copy(t.texture.center);
      white.offset.copy(t.texture.offset);
      white.repeat.copy(t.texture.repeat);
      white.rotation = t.texture.rotation;
      mat.map = white;
      mat.color.set("#ffffff");
    }
    mat.transparent = false;
    mat.alphaTest = 0;
    mat.side = THREE.DoubleSide;
    mat.depthTest = false;
    mat.depthWrite = false;
    mat.wireframe = false;
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <fog_vertex>",
        "#include <fog_vertex>\n  gl_Position = vec4(vMapUv * 2.0 - 1.0, 0.0, 1.0);",
      );
    };
    mat.customProgramCacheKey = () => "ttsu-bake";
    // Autres parties du modèle : elles portent encore leurs ombres, sans être dessinées.
    const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const saved: { m: THREE.Mesh; mat: THREE.Material | THREE.Material[]; culled: boolean }[] = [];
    setLight(root, false);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      saved.push({ m, mat: m.material, culled: m.frustumCulled });
      m.frustumCulled = false;
      m.material = Array.isArray(m.material) ? m.material.map((x) => (x === t.material ? mat : hidden)) : m.material === t.material ? mat : hidden;
    });
    const vis = { grid: t.grid.visible, ground: t.ground.visible, bg: t.scene.background, seams: t.seamLines.map((l) => l.visible) };
    t.grid.visible = t.ground.visible = false;
    t.seamLines.forEach((l) => (l.visible = false));
    t.scene.background = null;
    const rt = new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace });
    const clear = t.renderer.getClearColor(new THREE.Color());
    const clearAlpha = t.renderer.getClearAlpha();
    try {
      t.renderer.setRenderTarget(rt);
      t.renderer.setClearColor(0x000000, 0);
      t.renderer.clear();
      t.renderer.render(t.scene, t.camera);
      const px = new Uint8Array(w * h * 4);
      t.renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
      const img = new ImageData(w, h);
      // Lecture de bas en haut ; avec flipY, v = 0 est en bas de l'image.
      for (let y = 0; y < h; y++) {
        const from = (t.texture.flipY ? h - 1 - y : y) * w * 4;
        img.data.set(px.subarray(from, from + w * 4), y * w * 4);
      }
      dilate(img, 4);
      const name = mode === "full" ? "Rendu cuit" : "Lumière cuite";
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")!.putImageData(img, 0, 0);
      doc.addLayerWith(name, (g) => g.drawImage(c, 0, 0), mode === "full" ? "Cuire le rendu" : "Cuire la lumière", { blend: mode === "full" ? "source-over" : "multiply", opacity: 1 });
      notify(mode === "full" ? "Rendu cuit dans un nouveau calque." : "Lumière et ombres cuites dans un calque en mode Produit.");
    } catch (e) {
      notify(t3("Cuisson impossible : {0}", e instanceof Error ? e.message : String(e)), "error");
    } finally {
      t.renderer.setRenderTarget(null);
      t.renderer.setClearColor(clear, clearAlpha);
      rt.dispose();
      for (const s of saved) {
        s.m.material = s.mat;
        s.m.frustumCulled = s.culled;
      }
      t.grid.visible = vis.grid;
      t.ground.visible = vis.ground;
      t.scene.background = vis.bg;
      t.seamLines.forEach((l, i) => (l.visible = vis.seams[i]));
      mat.dispose();
      hidden.dispose();
      t.requestRender();
    }
  };

  const resetCamera = () => {
    const t = three.current;
    if (t) frameCamera(t.camera, t.controls, t.model?.object ?? null);
    t?.requestRender();
  };

  const range = (key: keyof ViewerSettings, label: string, min: number, max: number, step = 1, unit = "") => (
    <label className="slider">
      <span>
        {label} {Number(vs[key]).toFixed(step < 1 ? 2 : 0)}
        {unit}
      </span>
      <input type="range" min={min} max={max} step={step} value={vs[key] as number} onChange={(e) => set({ [key]: Number(e.target.value) })} />
    </label>
  );
  const check = (key: keyof ViewerSettings, label: string) => (
    <label className="check">
      <input type="checkbox" checked={vs[key] as boolean} onChange={(e) => set({ [key]: e.target.checked })} /> {label}
    </label>
  );

  return (
    <div className="viewer3d">
      <div className="v3d-bar">
        <select value={vs.model.startsWith("mod:") ? "custom" : vs.model} onChange={(e) => set({ model: e.target.value })} title="Modèle">
          <optgroup label="Jeu">
            <option value="gamecard" disabled={!cardData}>
              {cardData ? `Carte du jeu (assemblée)${cardIsSlot ? " ★" : ""}` : "Carte du jeu (export du jeu introuvable)"}
            </option>
            <option value="game" disabled={!matches.length}>
              {matches.length ? `Modèle du jeu (${matches[0].meshName})` : "Modèle du jeu (aucun trouvé)"}
            </option>
          </optgroup>
          <optgroup label="Formes intégrées">
            {BUILTIN_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </optgroup>
          {modMeshes.length > 0 && (
            <optgroup label="Meshes du mod (objects_meshes)">
              {modMeshes.map((f) => (
                <option key={f.path} value={`mod:${f.path}`}>
                  {f.name}
                </option>
              ))}
            </optgroup>
          )}
          {custom && <option value="custom">Importé : {custom.name}</option>}
        </select>
        {vs.model === "game" && matches.length > 1 && (
          <select value={matchIdx} onChange={(e) => setMatchIdx(Number(e.target.value))} title="Autres modèles du jeu qui utilisent cette texture">
            {matches.map((m, i) => (
              <option key={i} value={i}>
                {m.meshName} · emplacement {m.slot + 1}
                {m.uses > 1 ? ` · ${m.uses} usages` : ""}
              </option>
            ))}
          </select>
        )}
        <button onClick={() => fileRef.current?.click()} title="Importer un modèle OBJ, GLB, GLTF, FBX ou un mesh Unity .asset">Importer…</button>
        <button className={vs.paint ? "active-btn" : ""} onClick={() => set({ paint: !vs.paint })} title="Peindre sur le modèle avec l'outil actif (clic droit pour tourner)">
          <Brush size={15} /> Peindre
        </button>
        {vs.model !== "gamecard" && (
          <>
            <select value={vs.texView} onChange={(e) => set({ texView: e.target.value as ViewerSettings["texView"] })} title="Ce que montre le modèle">
              <option value="texture">Texture</option>
              <option value="faces">Faces colorées</option>
              <option value="checker">Damier de test</option>
            </select>
            <button className={vs.faceLabels ? "active-btn" : ""} onClick={() => set({ faceLabels: !vs.faceLabels })} title="Afficher le nom de chaque face sur le modèle">
              <Tags size={15} /> Noms
            </button>
          </>
        )}
        <span className="grow" />
        <button className={panel === "scene" ? "active-btn" : ""} onClick={() => setPanel(panel === "scene" ? null : "scene")}>Scène</button>
        <button className={panel === "material" ? "active-btn" : ""} onClick={() => setPanel(panel === "material" ? null : "material")}>Matériau</button>
        <button className={panel === "uv" ? "active-btn" : ""} onClick={() => setPanel(panel === "uv" ? null : "uv")}>UV</button>
        <button onClick={resetCamera} title="Recadrer"><Crosshair size={15} /></button>
        <button onClick={screenshot} title="Capture PNG"><Camera size={15} /></button>
        <input ref={fileRef} type="file" accept=".obj,.glb,.gltf,.fbx,.asset" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importModel(f); }} />
        <input ref={hdrRef} type="file" accept=".hdr" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importHdr(f); }} />
      </div>
      {vs.model === "gamecard" && cardData && (
        <div className="v3d-bar v3d-cardbar">
          <select value={cardOpt.expansion} onChange={(e) => setCard({ expansion: +e.target.value, monster: monstersOf(cardData, +e.target.value).findIndex(isRealMonster) })} title="Extension">
            {EXPANSIONS.map((n, i) => (
              <option key={n} value={i} disabled={i >= (cardData.m_CardUISettingList?.length ?? 0)}>
                {n}
              </option>
            ))}
          </select>
          <select value={cardOpt.monster} onChange={(e) => setCard({ monster: +e.target.value })} title="Monstre (illustration, nom, statistiques)">
            {monstersOf(cardData, cardOpt.expansion).map((m, i) =>
              isRealMonster(m) ? (
                <option key={i} value={i}>
                  {m.Name}
                </option>
              ) : null,
            )}
          </select>
          <select value={cardOpt.border} onChange={(e) => setCard({ border: +e.target.value })} title="Bordure">
            {BORDERS.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
          <select value={cardOpt.element} onChange={(e) => setCard({ element: +e.target.value })} title="Élément (fond et cadre)">
            <option value={-1}>Élément du monstre</option>
            {ELEMENTS.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
          <select value={cardOpt.rarity} onChange={(e) => setCard({ rarity: +e.target.value })} title="Rareté">
            <option value={-1}>Rareté du monstre</option>
            {RARITIES.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
          <label className="check" title="Reflet holographique qui bouge avec la caméra">
            <input type="checkbox" checked={cardOpt.foil} onChange={(e) => setCard({ foil: e.target.checked })} /> Foil
          </label>
          <button className={cardOpt.back ? "active-btn" : ""} onClick={() => setCard({ back: !cardOpt.back })} title="Retourner la carte">
            {cardOpt.back ? "Voir la face" : "Voir le dos"}
          </button>
        </div>
      )}
      <div className="v3d-body">
      <div
        ref={hostRef}
        className={`v3d-canvas ${vs.paint && PAINTABLE.includes(tool) ? "painting" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={(e) => {
          onPointerMove(e);
          onHover(e);
        }}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHoverFace(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      />
      {labelFaces.length > 0 && (
        <div className="v3d-labels" ref={labelsRef}>
          {labelFaces.map((f) => (
            <span key={f.name} data-face className={f.name === activeFace ? "on" : ""}>
              {f.name} {UP_ARROW[f.info!.up]}
              {f.info!.mirrored ? "⇋" : ""}
            </span>
          ))}
        </div>
      )}
      {vs.paint && !PAINTABLE.includes(tool) && <div className="v3d-hint">Choisis un pinceau, la gomme, le clone, le flou, le remplissage… pour peindre en 3D.</div>}
      <div className="v3d-info">{vs.model === "gamecard" ? cardInfo : `${gameStatus ? `${gameStatus} · ` : ""}${triangles.toLocaleString("fr-FR")} triangles${lodStats && quality !== "high" ? ` · ${t(quality === "low" ? "allégé à {0}" : "allégé à {0} en mouvement", lodStats.light.toLocaleString("fr-FR"))}` : ""}`}{vs.paint ? " · clic gauche peint, clic droit tourne, molette zoome" : ""}
        {hoverFace ? ` · face : ${hoverFace}${hoverFace === activeFace ? " (choisie)" : " · double-clic pour la choisir"}` : activeFace ? ` · face choisie : ${activeFace}` : ""}</div>

      {panel && (
        <div className="v3d-panel">
          {panel === "scene" && (
            <>
              <h3>Modèles du jeu</h3>
              <p className="muted small" title={effectiveAssetsDir ?? ""}>
                {effectiveAssetsDir ? `Export AssetRipper : ${effectiveAssetsDir}` : "Indique le dossier exporté par AssetRipper."}
              </p>
              <div className="btn-grid">
                <button onClick={chooseAssetsDir}>Choisir le dossier…</button>
                <button onClick={() => reindex()} disabled={!effectiveAssetsDir || indexing}>
                  {indexing ? "Indexation…" : "Réindexer"}
                </button>
              </div>
              {check("autoGame", "Prendre automatiquement le modèle du jeu")}
              <h3>Environnement</h3>
              <select value={vs.env} onChange={(e) => set({ env: e.target.value as ViewerSettings["env"] })}>
                <option value="studio">Studio (HDR intégré)</option>
                <option value="custom" disabled={!three.current?.customEnv}>HDR importé</option>
                <option value="none">Aucun</option>
              </select>
              <button onClick={() => hdrRef.current?.click()}>Importer un HDR…</button>
              {range("envIntensity", "Intensité", 0, 3, 0.05)}
              {range("exposure", "Exposition", 0.2, 3, 0.05)}
              <div className="row gap-s">
                <select value={vs.background} onChange={(e) => set({ background: e.target.value as ViewerSettings["background"] })}>
                  <option value="color">Fond uni</option>
                  <option value="env">Fond HDR</option>
                </select>
                <input type="color" value={vs.bgColor} onChange={(e) => set({ bgColor: e.target.value })} />
              </div>
              <h3>Soleil</h3>
              {range("sunAzimuth", "Direction", 0, 360, 1, "°")}
              {range("sunElevation", "Hauteur", 5, 90, 1, "°")}
              {range("sunIntensity", "Intensité", 0, 5, 0.05)}
              <label className="te-color">
                <input type="color" value={vs.sunColor} onChange={(e) => set({ sunColor: e.target.value })} /> Couleur du soleil
              </label>
              {range("ambient", "Lumière ambiante", 0, 2, 0.05)}
              {check("shadows", "Ombres")}
              {check("grid", "Grille")}
              {check("autoRotate", "Rotation automatique")}
            </>
          )}
          {panel === "material" && (
            <>
              <h3>Matériau</h3>
              {range("roughness", "Rugosité", 0, 1, 0.01)}
              {range("metalness", "Métal", 0, 1, 0.01)}
              <label className="te-color">
                <input type="color" value={vs.tint} onChange={(e) => set({ tint: e.target.value })} /> Teinte
              </label>
              {check("doubleSide", "Afficher les deux faces")}
              {check("wireframe", "Fil de fer")}
              <h3>Cartes PBR</h3>
              <p className="muted small" data-no-i18n>
                {pbrOn.length ? t("Actives : {0}", pbrOn.map((k) => PBR_KINDS.find((x) => x.kind === k)!.name).join(", ")) : tr("Aucune carte : rugosité et métal ci-dessus s'appliquent partout.")}
              </p>
              {onOpenPbr && (
                <button onClick={onOpenPbr} title="Normal, height, roughness, metallic et AO générées depuis la texture">
                  Éditeur de matériau PBR…
                </button>
              )}
              <h3>Cuisson</h3>
              <div className="btn-grid">
                <button onClick={() => bake("light")} disabled={vs.model === "gamecard"} title="La lumière et les ombres de la scène, dans un calque en mode Produit">
                  Cuire la lumière
                </button>
                <button onClick={() => bake("full")} disabled={vs.model === "gamecard"} title="L'image finale vue en 3D, aplatie dans la texture">
                  Cuire le rendu
                </button>
              </div>
              <button onClick={exportGltf} disabled={vs.model === "gamecard"}>
                Exporter en glTF (.glb)…
              </button>
            </>
          )}
          {panel === "uv" && (
            <>
              <h3>UV</h3>
              {check("seams", "Afficher les coutures sur le modèle")}
              <p className="muted small">Le maillage UV s'affiche sur l'image 2D (menu Affichage &gt; UV).</p>
              {range("uvOffsetX", "Décalage U", -1, 1, 0.01)}
              {range("uvOffsetY", "Décalage V", -1, 1, 0.01)}
              {range("uvScale", "Échelle", 0.1, 4, 0.01)}
              {range("uvRotation", "Rotation", -180, 180, 1, "°")}
              <div className="btn-grid">
                <button onClick={() => set({ uvOffsetX: 0, uvOffsetY: 0, uvScale: 1, uvRotation: 0 })}>Réinitialiser</button>
                <button onClick={bakeUv}>Appliquer aux UV</button>
              </div>
              <button onClick={makeTemplate} title="Ajoute un calque qui montre où se trouve chaque face dans l'image">Créer un calque gabarit des faces</button>
              <button onClick={exportObj}>Exporter le modèle en OBJ…</button>
              <button onClick={exportGltf}>Exporter le modèle en glTF (.glb)…</button>
              <p className="muted small">L'OBJ exporté peut être placé dans objects_meshes (nom de l'asset + « _Mesh »).</p>
            </>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
