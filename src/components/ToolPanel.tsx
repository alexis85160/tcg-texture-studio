import { ArrowLeftRight, Blend, Brush, Circle, CircleDashed, Copy, Droplet, Eraser, Flame, Hexagon, Lasso, LassoSelect, Move, PaintBucket, PenTool, Pencil, Pipette, Redo2, Slash, SprayCan, Square, SquareDashed, Stamp, Sun, Triangle, Type, Undo2, WandSparkles, type LucideIcon } from "lucide-react";
import type { Adjustments, EditorDocument, Tool, ToolSettings } from "../lib/editor";
import { useEffect, useRef } from "react";
import { BRUSH_TIPS, brushTip, TIP_PRESETS, type BrushTip } from "../lib/brushes";

export interface ToolDef {
  id: Tool;
  icon: LucideIcon;
  label: string;
  key: string;
  group: "select" | "paint" | "shape" | "retouch" | "misc";
}

export const TOOLS: ToolDef[] = [
  { id: "move", icon: Move, label: "Déplacer", key: "V", group: "select" },
  { id: "selRect", icon: SquareDashed, label: "Sélection rectangulaire", key: "M", group: "select" },
  { id: "selEllipse", icon: CircleDashed, label: "Sélection elliptique", key: "Q", group: "select" },
  { id: "lasso", icon: Lasso, label: "Lasso", key: "F", group: "select" },
  { id: "polyLasso", icon: LassoSelect, label: "Lasso polygonal", key: "Z", group: "select" },
  { id: "wand", icon: WandSparkles, label: "Baguette magique", key: "W", group: "select" },
  { id: "brush", icon: Brush, label: "Pinceau", key: "B", group: "paint" },
  { id: "pencil", icon: Pencil, label: "Crayon", key: "N", group: "paint" },
  { id: "airbrush", icon: SprayCan, label: "Aérographe", key: "A", group: "paint" },
  { id: "eraser", icon: Eraser, label: "Gomme", key: "E", group: "paint" },
  { id: "fill", icon: PaintBucket, label: "Pot de peinture", key: "G", group: "paint" },
  { id: "gradient", icon: Blend, label: "Dégradé", key: "D", group: "paint" },
  { id: "text", icon: Type, label: "Texte", key: "T", group: "shape" },
  { id: "line", icon: Slash, label: "Ligne", key: "L", group: "shape" },
  { id: "rect", icon: Square, label: "Rectangle", key: "U", group: "shape" },
  { id: "ellipse", icon: Circle, label: "Ellipse", key: "O", group: "shape" },
  { id: "polygon", icon: Hexagon, label: "Polygone", key: "Y", group: "shape" },
  { id: "pen", icon: PenTool, label: "Plume (courbes)", key: "P", group: "shape" },
  { id: "stamp", icon: Stamp, label: "Tampon", key: "S", group: "retouch" },
  { id: "clone", icon: Copy, label: "Clone", key: "C", group: "retouch" },
  { id: "blur", icon: Droplet, label: "Flou", key: "R", group: "retouch" },
  { id: "sharpen", icon: Triangle, label: "Netteté", key: "H", group: "retouch" },
  { id: "dodge", icon: Sun, label: "Densité − (éclaircir)", key: "J", group: "retouch" },
  { id: "burn", icon: Flame, label: "Densité + (assombrir)", key: "K", group: "retouch" },
  { id: "picker", icon: Pipette, label: "Pipette", key: "I", group: "misc" },
];

const SWATCHES = ["#000000", "#ffffff", "#e63946", "#f4a261", "#ffd166", "#06d6a0", "#118ab2", "#7b2cbf", "#ff70a6", "#8d6e63"];
const FONTS = ["Arial", "Segoe UI", "Impact", "Georgia", "Times New Roman", "Courier New", "Comic Sans MS", "Trebuchet MS", "Verdana"];

export function Toolbar({
  tool,
  setTool,
  settings,
  set,
}: {
  tool: Tool;
  setTool: (t: Tool) => void;
  settings: ToolSettings;
  set: (patch: Partial<ToolSettings>) => void;
}) {
  const groups = ["select", "paint", "shape", "retouch", "misc"] as const;
  return (
    <nav className="toolbar">
      {groups.map((g) => (
        <div key={g} className="tool-group">
          {TOOLS.filter((t) => t.group === g).map((t) => (
            <button
              key={t.id}
              className={`tool ${tool === t.id ? "active" : ""}`}
              title={`${t.label} (${t.key})`}
              onClick={() => setTool(t.id)}
            >
              <t.icon size={18} strokeWidth={1.9} />
            </button>
          ))}
        </div>
      ))}
      <div className="color-pair" title="Couleur principale et secondaire (X pour les échanger)">
        <input type="color" className="c1" value={settings.color} onChange={(e) => set({ color: e.target.value })} />
        <input type="color" className="c2" value={settings.color2} onChange={(e) => set({ color2: e.target.value })} />
        <button className="swap" title="Échanger (X)" onClick={() => set({ color: settings.color2, color2: settings.color })}>
          <ArrowLeftRight size={12} />
        </button>
      </div>
    </nav>
  );
}

interface OptionsProps {
  tool: Tool;
  settings: ToolSettings;
  set: (patch: Partial<ToolSettings>) => void;
  doc: EditorDocument | null;
  onLoadStamp: () => void;
}

function Slider({
  label,
  value,
  min,
  max,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="slider">
      <span>
        {label} {value}
        {unit}
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** Aperçu d'une pointe procédurale. */
function TipPreview({ tip }: { tip: BrushTip }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    const draw = () => {
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(brushTip(tip, 28, 0.7), 2, 2, 28, 28);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = getComputedStyle(c).color || "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = "source-over";
    };
    draw();
    // Redessine quand le thème change : sinon les pointes restaient blanches (invisibles) en thème clair.
    // (second passage après les transitions de couleur).
    let timer = 0;
    const obs = new MutationObserver(() => {
      requestAnimationFrame(draw);
      clearTimeout(timer);
      timer = window.setTimeout(draw, 450);
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class", "data-theme"] });
    return () => {
      obs.disconnect();
      clearTimeout(timer);
    };
  }, [tip]);
  return <canvas ref={ref} width={32} height={32} />;
}

const SIZED: Tool[] = ["brush", "pencil", "airbrush", "eraser", "line", "rect", "ellipse", "polygon", "pen", "clone", "blur", "sharpen", "dodge", "burn"];
const HARD: Tool[] = ["brush", "eraser", "airbrush", "clone", "blur", "sharpen", "dodge", "burn"];
const OPAQUE: Tool[] = ["brush", "pencil", "airbrush", "eraser", "fill", "gradient", "text", "line", "rect", "ellipse", "polygon", "pen", "stamp", "clone"];
const SELECTION: Tool[] = ["selRect", "selEllipse", "lasso", "polyLasso", "wand", "pen"];
const SHAPES: Tool[] = ["rect", "ellipse", "polygon"];

export function ToolOptions({ tool, settings: s, set, doc, onLoadStamp }: OptionsProps) {
  const pct = (v: number) => Math.round(v * 100);
  return (
    <section className="section">
      <div className="color-row">
        <input type="color" value={s.color} onChange={(e) => set({ color: e.target.value })} title="Couleur principale" />
        <input className="hex" value={s.color} onChange={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && set({ color: e.target.value })} />
        <input type="color" value={s.color2} onChange={(e) => set({ color2: e.target.value })} title="Couleur secondaire" />
      </div>
      <div className="swatches">
        {SWATCHES.map((c) => (
          <button key={c} className="swatch" style={{ background: c }} onClick={() => set({ color: c })} title={c} />
        ))}
      </div>

      {SIZED.includes(tool) && <Slider label="Taille" value={s.size} min={1} max={500} unit=" px" onChange={(v) => set({ size: v })} />}
      {HARD.includes(tool) && <Slider label="Dureté" value={pct(s.hardness)} min={0} max={100} unit=" %" onChange={(v) => set({ hardness: v / 100 })} />}
      {(tool === "brush" || tool === "eraser") && (
        <>
          <div className="tip-grid" title="Pointe du pinceau">
            {BRUSH_TIPS.map((b) => (
              <button key={b.id} className={(s.brushTip ?? "round") === b.id ? "on" : ""} onClick={() => set({ brushTip: b.id, ...TIP_PRESETS[b.id] })} title={`${b.name} : ${b.desc}`} data-tip={b.id}>
                <TipPreview tip={b.id} />
                <span>{b.name}</span>
              </button>
            ))}
          </div>
          {s.brushTip && s.brushTip !== "round" && (
            <>
              <Slider label="Espacement" value={s.brushSpacing ?? 25} min={5} max={200} unit=" %" onChange={(v) => set({ brushSpacing: v })} />
              <Slider label="Variation de taille" value={s.brushSizeJitter ?? 0} min={0} max={100} unit=" %" onChange={(v) => set({ brushSizeJitter: v })} />
              <Slider label="Dispersion" value={s.brushScatter ?? 0} min={0} max={200} unit=" %" onChange={(v) => set({ brushScatter: v })} />
              <Slider label="Rotation aléatoire" value={s.brushAngleJitter ?? 0} min={0} max={100} unit=" %" onChange={(v) => set({ brushAngleJitter: v })} />
              {tool === "brush" && <Slider label="Variation de couleur" value={s.brushColorJitter ?? 0} min={0} max={100} unit=" %" onChange={(v) => set({ brushColorJitter: v })} />}
            </>
          )}
        </>
      )}
      {OPAQUE.includes(tool) && <Slider label="Opacité" value={pct(s.opacity)} min={1} max={100} unit=" %" onChange={(v) => set({ opacity: v / 100 })} />}
      {tool === "airbrush" && <Slider label="Débit" value={pct(s.flow)} min={1} max={100} unit=" %" onChange={(v) => set({ flow: v / 100 })} />}
      {(tool === "dodge" || tool === "burn" || tool === "blur" || tool === "sharpen") && (
        <Slider label="Intensité" value={pct(s.strength)} min={1} max={100} unit=" %" onChange={(v) => set({ strength: v / 100 })} />
      )}

      {tool === "wand" && (
        <>
          <Slider label="Tolérance" value={s.tolerance} min={0} max={255} onChange={(v) => set({ tolerance: v })} />
          <p className="muted small">Astuce : clique puis glisse à droite ou à gauche pour régler la tolérance en direct.</p>
          <label className="field">
            <span>Comparer</span>
            <select value={s.wandMode ?? "lab"} onChange={(e) => set({ wandMode: e.target.value as ToolSettings["wandMode"] })}>
              <option value="lab">Couleur perçue (recommandé)</option>
              <option value="rgb">Couleur RVB</option>
              <option value="hue">Teinte seulement</option>
              <option value="luma">Luminosité seulement</option>
              <option value="alpha">Transparence seulement</option>
            </select>
          </label>
          <label className="field">
            <span>Échantillon</span>
            <select value={s.wandSample ?? 1} onChange={(e) => set({ wandSample: Number(e.target.value) })}>
              <option value={1}>Point (1 px)</option>
              <option value={3}>Moyenne 3 × 3</option>
              <option value={5}>Moyenne 5 × 5</option>
              <option value={11}>Moyenne 11 × 11</option>
              <option value={31}>Moyenne 31 × 31</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={s.contiguous} onChange={(e) => set({ contiguous: e.target.checked })} /> Pixels contigus
          </label>
          <label className="check">
            <input type="checkbox" checked={s.wandDiagonal ?? false} disabled={!s.contiguous} onChange={(e) => set({ wandDiagonal: e.target.checked })} /> Passer
            aussi par les diagonales
          </label>
          <label className="check">
            <input type="checkbox" checked={s.wandAntialias ?? true} onChange={(e) => set({ wandAntialias: e.target.checked })} /> Bords lissés
          </label>
          <label className="check">
            <input type="checkbox" checked={s.wandFillHoles ?? false} onChange={(e) => set({ wandFillHoles: e.target.checked })} /> Boucher les trous
          </label>
          <label className="check">
            <input type="checkbox" checked={s.sampleAll} onChange={(e) => set({ sampleAll: e.target.checked })} /> Échantillonner tous les calques
          </label>
          {doc?.selection && (
            <div className="btn-grid">
              <button onClick={() => doc.modifySelection("grow", 2)}>Agrandir 2 px</button>
              <button onClick={() => doc.modifySelection("shrink", 2)}>Réduire 2 px</button>
              <button onClick={() => doc.modifySelection("smooth", 3)}>Lisser</button>
              <button onClick={() => doc.modifySelection("fill")}>Boucher les trous</button>
            </div>
          )}
        </>
      )}
      {tool === "fill" && (
        <>
          <Slider label="Tolérance" value={s.tolerance} min={0} max={255} onChange={(v) => set({ tolerance: v })} />
          <label className="check">
            <input type="checkbox" checked={s.contiguous} onChange={(e) => set({ contiguous: e.target.checked })} /> Pixels contigus
          </label>
          <label className="check">
            <input type="checkbox" checked={s.sampleAll} onChange={(e) => set({ sampleAll: e.target.checked })} /> Échantillonner tous les calques
          </label>
        </>
      )}

      {SHAPES.includes(tool) && (
        <label className="check">
          <input type="checkbox" checked={s.fillShape} onChange={(e) => set({ fillShape: e.target.checked })} /> Forme pleine
          {tool !== "polygon" && <span className="muted small"> (Maj : proportions égales)</span>}
        </label>
      )}
      {tool === "polygon" && <p className="muted small">Clique pour poser les sommets. Double-clic, Entrée ou clic sur le premier point pour terminer. Échap annule.</p>}

      {tool === "gradient" && (
        <>
          <div className="row gap-s">
            <button className={s.gradientType === "linear" ? "active-btn" : ""} onClick={() => set({ gradientType: "linear" })}>Linéaire</button>
            <button className={s.gradientType === "radial" ? "active-btn" : ""} onClick={() => set({ gradientType: "radial" })}>Radial</button>
          </div>
          <label className="check">
            <input type="checkbox" checked={s.gradientToTransparent} onChange={(e) => set({ gradientToTransparent: e.target.checked })} /> Vers
            transparent (sinon vers la couleur secondaire)
          </label>
          <p className="muted small">Glisse sur l'image pour tracer le dégradé. Maj : angle par pas de 45°.</p>
        </>
      )}

      {SELECTION.includes(tool) && (
        <>
          <div className="seg">
            {(
              [
                ["replace", "Nouvelle"],
                ["add", "Ajouter"],
                ["subtract", "Soustraire"],
                ["intersect", "Intersection"],
              ] as const
            ).map(([v, l]) => (
              <button key={v} className={s.selectionMode === v ? "active-btn" : ""} onClick={() => set({ selectionMode: v })}>
                {l}
              </button>
            ))}
          </div>
          <Slider label="Contour progressif" value={s.feather} min={0} max={100} unit=" px" onChange={(v) => set({ feather: v })} />
          <p className="muted small">Ctrl ou Maj maintenu : cumuler les sélections · Alt : soustraire · Ctrl+Alt : intersection.</p>
        </>
      )}
      {tool === "polyLasso" && <p className="muted small">Clique pour poser les points, double-clic ou Entrée pour fermer.</p>}

      {tool === "pen" && doc && (
        <>
          <p className="muted small">Clique pour poser un point, clique-glisse pour une courbe. Clique sur le premier point pour fermer le tracé.</p>
          <div className="btn-grid">
            <button disabled={doc.penPath.length < 2} onClick={() => doc.penAction("stroke", s)}>Tracer le contour</button>
            <button disabled={doc.penPath.length < 2} onClick={() => doc.penAction("fill", s)}>Remplir</button>
            <button disabled={doc.penPath.length < 2} onClick={() => doc.penAction("select", s)}>En sélection</button>
            <button disabled={!doc.penPath.length} onClick={() => doc.penAction("clear", s)}>Effacer le tracé</button>
          </div>
        </>
      )}

      {tool === "stamp" && (
        <>
          <Slider label="Échelle" value={s.stampScale} min={5} max={400} unit=" %" onChange={(v) => set({ stampScale: v })} />
          <div className="row gap-s">
            <button onClick={onLoadStamp}>Choisir une image…</button>
            <button disabled={!doc} onClick={() => doc?.stampFromSelection()} title="Utilise la sélection (ou le calque) actuelle comme tampon">
              Depuis la sélection
            </button>
          </div>
          {doc?.stampImage ? <p className="muted small">Tampon prêt ({Math.round(doc.stampImage.width)} × {Math.round(doc.stampImage.height)} px). Clique ou glisse pour tamponner.</p> : <p className="muted small">Aucune image de tampon.</p>}
        </>
      )}
      {tool === "clone" && (
        <p className="muted small">
          {doc?.cloneSource ? "Source définie. Peins pour copier. Alt + clic pour changer de source." : "Alt + clic sur la zone à copier, puis peins ailleurs."}
        </p>
      )}

      {tool === "text" && (
        <>
          <textarea rows={3} placeholder="Écris ton texte puis clique sur l'image pour le poser" value={s.text} onChange={(e) => set({ text: e.target.value })} />
          <div className="row gap-s">
            <select value={s.font} onChange={(e) => set({ font: e.target.value })}>
              {FONTS.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {f}
                </option>
              ))}
            </select>
            <input type="number" min={6} max={600} value={s.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) || 12 })} style={{ width: 70 }} />
            <button className={`icon ${s.bold ? "active" : ""}`} onClick={() => set({ bold: !s.bold })} title="Gras">
              <b>G</b>
            </button>
          </div>
        </>
      )}
      {tool === "picker" && <p className="muted small">Clique sur l'image pour prendre une couleur. Alt + clic marche avec la plupart des outils.</p>}
      {tool === "move" && <p className="muted small">Glisse pour déplacer le calque actif, ou seulement la sélection s'il y en a une.</p>}
      {doc?.editingMask && <p className="mask-hint small">Tu peins sur le masque : blanc révèle, noir cache.</p>}
    </section>
  );
}

interface AdjustProps {
  doc: EditorDocument;
  value: Adjustments;
  set: (a: Adjustments) => void;
}

export const NEUTRAL: Adjustments = { brightness: 100, contrast: 100, saturation: 100, hue: 0 };

export function AdjustPanel({ doc, value, set }: AdjustProps) {
  const row = (key: keyof Adjustments, label: string, min: number, max: number, unit: string) => (
    <label className="slider">
      <span>
        {label} {value[key]}
        {unit}
      </span>
      <input type="range" min={min} max={max} value={value[key]} onChange={(e) => set({ ...value, [key]: Number(e.target.value) })} />
    </label>
  );
  const changed = JSON.stringify(value) !== JSON.stringify(NEUTRAL);
  return (
    <section className="section">
      <div className="section-head">
        <h3>Couleurs du calque</h3>
      </div>
      {row("brightness", "Luminosité", 0, 200, " %")}
      {row("contrast", "Contraste", 0, 200, " %")}
      {row("saturation", "Saturation", 0, 300, " %")}
      {row("hue", "Teinte", -180, 180, "°")}
      <div className="row gap-s">
        <button
          disabled={!changed}
          onClick={() => {
            doc.applyAdjustments(value);
            set(NEUTRAL);
          }}
        >
          Appliquer
        </button>
        <button disabled={!changed} onClick={() => set(NEUTRAL)}>
          Annuler
        </button>
      </div>
    </section>
  );
}

export function HistoryPanel({ doc }: { doc: EditorDocument }) {
  const past = doc.historyLabels;
  const future = doc.redoLabels;
  const mb = doc.historyBytes / 1024 / 1024;
  return (
    <section className="section">
      <div className="section-head">
        <span className="muted small">
          {past.length + future.length} étape{past.length + future.length > 1 ? "s" : ""} · {mb < 1 ? "<1" : Math.round(mb)} Mo
        </span>
        <div className="row gap-s">
          <button className="icon" title="Annuler (Ctrl+Z)" disabled={!doc.canUndo} onClick={() => doc.undo()}><Undo2 size={15} /></button>
          <button className="icon" title="Rétablir (Ctrl+Y)" disabled={!doc.canRedo} onClick={() => doc.redo()}><Redo2 size={15} /></button>
        </div>
      </div>
      <ol className="history">
        {past.map((l, i) => (
          <li key={`p${i}`} className={i === past.length - 1 ? "active" : ""} onClick={() => doc.jumpTo(i)} title="Revenir à cette étape">
            {l}
          </li>
        ))}
        {future.map((l, i) => (
          <li key={`f${i}`} className="future" onClick={() => doc.jumpTo(past.length + i)} title="Rétablir jusqu'à cette étape">
            {l}
          </li>
        ))}
      </ol>
    </section>
  );
}
