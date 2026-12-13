import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  BookOpen,
  Box,

  BrickWall,
  Flag,
  Grid3x3,
  IdCard,
  ImageIcon,
  LayoutPanelTop,
  Package,
  PackageOpen,
  Sparkles,
  Store,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { readFile } from "../lib/api";
import type { EditorDocument } from "../lib/editor";
import { flattenLoaded, IMAGE_EXT, loadImage } from "../lib/formats";
import { flatten, generate, PATTERNS, STYLES, TEMPLATES, type Finish, type GenOptions, type PatternId, type TemplateId } from "../lib/generators";
import type { UvLayout } from "../lib/scene3d";
import { Modal } from "./Dialogs";

const ICONS: Record<TemplateId, React.ReactNode> = {
  card: <IdCard size={22} />,
  booster: <Package size={22} />,
  pack: <PackageOpen size={22} />,
  box: <Box size={22} />,
  display: <Store size={22} />,
  poster: <BookOpen size={22} />,
  banner: <Flag size={22} />,
  shelf: <LayoutPanelTop size={22} />,
  wall: <BrickWall size={22} />,
  floor: <Grid3x3 size={22} />,
};

const PREFS = "ttsu.generator";
type Src = "none" | "doc" | "file";
type Img = CanvasImageSource & { width: number; height: number };

export interface GeneratedResult {
  options: GenOptions;
  layers: ReturnType<typeof generate>;
  /** Remplace la texture ouverte (même nom, même fichier) au lieu d'un nouveau projet. */
  replaceOpen: boolean;
  /** Modèle intégré à afficher en 3D. */
  model: string | null;
  name: string;
}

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
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(PREFS) ?? "{}") as Partial<{ template: TemplateId; style: string; title: string; subtitle: string }>;
    } catch {
      return {};
    }
  }, []);
  const [template, setTemplate] = useState<TemplateId>(saved.template ?? "booster");
  const tpl = TEMPLATES.find((t) => t.id === template)!;
  const [styleId, setStyleId] = useState(saved.style ?? "neon");
  const style = STYLES.find((s) => s.id === styleId) ?? STYLES[0];
  const [colors, setColors] = useState<[string, string, string]>(style.colors);
  const [pattern, setPattern] = useState<PatternId>(style.pattern ?? tpl.pattern);
  const [finish, setFinish] = useState<Finish>(style.finish);
  const [title, setTitle] = useState(saved.title ?? "TETRAMON");
  const [subtitle, setSubtitle] = useState(saved.subtitle ?? "10 cartes à collectionner");
  const [frame, setFrame] = useState(true);
  const [src, setSrc] = useState<Src>(doc ? "doc" : "none");
  const [fileImg, setFileImg] = useState<Img | null>(null);
  const [docImg, setDocImg] = useState<Img | null>(null);
  const [size, setSize] = useState(tpl.size[0]);
  // Patron du modèle 3D affiché (modèle du jeu ou importé) : on peint la texture ouverte.
  const can3d = !!(doc && uv && uv.layout.faces.length);
  const [use3d, setUse3d] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null);

  const pickStyle = (id: string) => {
    const s = STYLES.find((x) => x.id === id)!;
    setStyleId(id);
    setColors(s.colors);
    setFinish(s.finish);
    if (s.pattern && !["shelf", "wall", "floor"].includes(template)) setPattern(s.pattern);
  };
  const pickTemplate = (id: TemplateId) => {
    const t = TEMPLATES.find((x) => x.id === id)!;
    setTemplate(id);
    setSize(t.size[0]);
    if (["shelf", "wall", "floor"].includes(id) || !style.pattern) setPattern(t.pattern);
    if (!t.titled && ["shelf", "floor"].includes(id)) setTitle("");
    else if (!title) setTitle("TETRAMON");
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
    const p = await openDialog({ title: "Illustration", filters: [{ name: "Images", extensions: IMAGE_EXT }] });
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
    return [size, Math.round((size * h) / w)];
  };

  const options = (scale = 1): GenOptions => {
    const [w, h] = dims();
    return {
      template,
      width: Math.max(16, Math.round(w * scale)),
      height: Math.max(16, Math.round(h * scale)),
      colors,
      pattern,
      finish,
      font: style.font,
      title,
      subtitle,
      frame,
      image: src === "doc" && !use3d ? docImg : src === "file" ? fileImg : null,
      faces: use3d && uv ? uv.layout.faces : null,
      flipY: use3d && uv ? uv.flipY : true,
    };
  };

  // Aperçu en basse résolution, recalculé à chaque réglage.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const [w, h] = dims();
      const k = Math.min(1, 440 / Math.max(w, h));
      const o = options(k);
      if (use3d && docImg) o.reference = docImg;
      const layers = generate(o);
      const c = preview.current;
      if (!c) return;
      flatten(layers, o.width, o.height, c);
      // Texture d'origine discrète sous le patron pour se repérer.
      if (use3d && docImg) {
        const g = c.getContext("2d")!;
        g.globalCompositeOperation = "destination-over";
        g.globalAlpha = 0.35;
        g.drawImage(docImg, 0, 0, o.width, o.height);
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
      }
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template, colors, pattern, finish, title, subtitle, frame, src, fileImg, docImg, size, use3d, styleId]);

  const create = () => {
    localStorage.setItem(PREFS, JSON.stringify({ template, style: styleId, title, subtitle }));
    const o = options(1);
    if (use3d && docImg) o.reference = docImg;
    onCreate({
      options: o,
      layers: generate(o),
      replaceOpen: use3d,
      model: use3d ? null : tpl.model,
      name: use3d && doc ? doc.name : `${tpl.name} ${title || ""}`.trim(),
    });
  };

  const [w, h] = dims();

  return (
    <Modal title="Générateur de textures" onClose={onClose} wide>
      <div className="gen">
        <div className="gen-templates">
          {TEMPLATES.map((t) => (
            <button key={t.id} className={`gen-tpl ${template === t.id ? "on" : ""}`} onClick={() => pickTemplate(t.id)} title={t.desc}>
              {ICONS[t.id]}
              <span>{t.name}</span>
            </button>
          ))}
        </div>

        <div className="gen-options">
          <p className="muted small gen-desc">{tpl.desc}</p>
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
                {colors.map((c, i) => (
                  <input
                    key={i}
                    type="color"
                    value={c}
                    title={["Principale", "Fond", "Accent (cadres, titre)"][i]}
                    onChange={(e) => setColors(colors.map((x, j) => (j === i ? e.target.value : x)) as [string, string, string])}
                  />
                ))}
              </span>
            </label>
            <label className="gen-field">
              <span>Motif</span>
              <select value={pattern} onChange={(e) => setPattern(e.target.value as PatternId)}>
                {PATTERNS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="gen-field">
              <span>Finition</span>
              <select value={finish} onChange={(e) => setFinish(e.target.value as Finish)}>
                <option value="none">Mate</option>
                <option value="gloss">Brillante</option>
                <option value="foil">Foil</option>
                <option value="holo">Holographique</option>
              </select>
            </label>
          </div>
          <label className="gen-field">
            <span>Titre</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tpl.titled ? "Nom de la série" : "(facultatif)"} />
          </label>
          <label className="gen-field">
            <span>{template === "card" ? "Texte de la carte" : "Sous-titre"}</span>
            <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
          </label>
          <div className="gen-row">
            <label className="gen-field">
              <span>Illustration</span>
              <select value={src} onChange={(e) => (e.target.value === "file" && !fileImg ? chooseFile() : setSrc(e.target.value as Src))}>
                <option value="none">Aucune</option>
                {doc && <option value="doc">Texture ouverte</option>}
                <option value="file">{fileImg ? "Image choisie" : "Choisir une image…"}</option>
              </select>
            </label>
            {src === "file" && (
              <button className="gen-file" onClick={chooseFile}>
                <ImageIcon size={14} /> Changer
              </button>
            )}
            <label className="gen-field">
              <span>Taille</span>
              <select value={size} onChange={(e) => setSize(Number(e.target.value))} disabled={use3d}>
                {[512, 1024, 2048, 4096].map((s) => (
                  <option key={s} value={s}>
                    {s} px
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={frame} onChange={(e) => setFrame(e.target.checked)} /> Cadres et bordures
          </label>
          <label className={`check ${can3d ? "" : "disabled"}`} title={can3d ? "" : "Ouvre une texture et affiche son modèle en 3D pour utiliser son patron"}>
            <input type="checkbox" disabled={!can3d} checked={use3d && can3d} onChange={(e) => setUse3d(e.target.checked)} /> Peindre sur le patron du modèle
            affiché en 3D{can3d ? ` (${uv!.layout.faces.length} faces, remplace « ${doc!.name} »)` : ""}
          </label>
        </div>

        <div className="gen-preview">
          <canvas ref={preview} className="checker" />
          <span className="muted tiny">
            {w} × {h} px · 7 calques modifiables
          </span>
        </div>
      </div>
      <div className="modal-actions">
        <span className="muted small">
          {use3d
            ? "Le résultat remplace la texture ouverte (l'original reste en calque masqué « Original (référence) »)."
            : "Crée un nouveau projet et affiche le modèle 3D correspondant."}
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

