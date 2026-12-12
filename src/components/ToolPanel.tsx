import type { Adjustments, EditorDocument, Tool, ToolSettings } from "../lib/editor";

export const TOOLS: { id: Tool; icon: string; label: string; key: string }[] = [
  { id: "brush", icon: "🖌", label: "Pinceau", key: "B" },
  { id: "eraser", icon: "🩹", label: "Gomme", key: "E" },
  { id: "fill", icon: "🪣", label: "Pot de peinture", key: "G" },
  { id: "picker", icon: "💧", label: "Pipette", key: "I" },
  { id: "rect", icon: "▭", label: "Rectangle", key: "U" },
  { id: "text", icon: "T", label: "Texte", key: "T" },
  { id: "move", icon: "✥", label: "Déplacer le calque", key: "V" },
];

const SWATCHES = ["#000000", "#ffffff", "#e63946", "#f4a261", "#ffd166", "#06d6a0", "#118ab2", "#7b2cbf", "#ff70a6", "#8d6e63"];
const FONTS = ["Arial", "Segoe UI", "Impact", "Georgia", "Times New Roman", "Courier New", "Comic Sans MS", "Trebuchet MS", "Verdana"];

export function Toolbar({ tool, setTool }: { tool: Tool; setTool: (t: Tool) => void }) {
  return (
    <nav className="toolbar">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          className={`tool ${tool === t.id ? "active" : ""}`}
          title={`${t.label} (${t.key})`}
          onClick={() => setTool(t.id)}
        >
          {t.icon}
        </button>
      ))}
    </nav>
  );
}

interface OptionsProps {
  tool: Tool;
  settings: ToolSettings;
  set: (patch: Partial<ToolSettings>) => void;
}

export function ToolOptions({ tool, settings: s, set }: OptionsProps) {
  const label = TOOLS.find((t) => t.id === tool)?.label;
  return (
    <section className="section">
      <div className="section-head">
        <h3>{label}</h3>
      </div>
      <div className="color-row">
        <input type="color" value={s.color} onChange={(e) => set({ color: e.target.value })} title="Couleur" />
        <input className="hex" value={s.color} onChange={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && set({ color: e.target.value })} />
      </div>
      <div className="swatches">
        {SWATCHES.map((c) => (
          <button key={c} className="swatch" style={{ background: c }} onClick={() => set({ color: c })} title={c} />
        ))}
      </div>

      {(tool === "brush" || tool === "eraser" || tool === "rect") && (
        <label className="slider">
          <span>Taille {s.size} px</span>
          <input type="range" min={1} max={400} value={s.size} onChange={(e) => set({ size: Number(e.target.value) })} />
        </label>
      )}
      {(tool === "brush" || tool === "eraser") && (
        <label className="slider">
          <span>Dureté {Math.round(s.hardness * 100)} %</span>
          <input type="range" min={0} max={100} value={Math.round(s.hardness * 100)} onChange={(e) => set({ hardness: Number(e.target.value) / 100 })} />
        </label>
      )}
      {tool !== "picker" && tool !== "move" && (
        <label className="slider">
          <span>Opacité {Math.round(s.opacity * 100)} %</span>
          <input type="range" min={1} max={100} value={Math.round(s.opacity * 100)} onChange={(e) => set({ opacity: Number(e.target.value) / 100 })} />
        </label>
      )}
      {tool === "fill" && (
        <label className="slider">
          <span>Tolérance {s.tolerance}</span>
          <input type="range" min={0} max={255} value={s.tolerance} onChange={(e) => set({ tolerance: Number(e.target.value) })} />
        </label>
      )}
      {tool === "rect" && (
        <label className="check">
          <input type="checkbox" checked={s.fillShape} onChange={(e) => set({ fillShape: e.target.checked })} /> Rectangle plein
          <span className="muted small"> (Maj pour un carré)</span>
        </label>
      )}
      {tool === "text" && (
        <>
          <textarea
            rows={3}
            placeholder="Écris ton texte puis clique sur l'image pour le poser"
            value={s.text}
            onChange={(e) => set({ text: e.target.value })}
          />
          <div className="row gap-s">
            <select value={s.font} onChange={(e) => set({ font: e.target.value })}>
              {FONTS.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {f}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={6}
              max={600}
              value={s.fontSize}
              onChange={(e) => set({ fontSize: Number(e.target.value) || 12 })}
              style={{ width: 70 }}
            />
            <button className={`icon ${s.bold ? "active" : ""}`} onClick={() => set({ bold: !s.bold })} title="Gras">
              <b>G</b>
            </button>
          </div>
        </>
      )}
      {tool === "picker" && <p className="muted small">Clique sur l'image pour prendre une couleur. Astuce : Alt + clic marche avec tous les outils.</p>}
      {tool === "move" && <p className="muted small">Fais glisser pour déplacer le contenu du calque actif.</p>}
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
          <button className="icon" title="Annuler (Ctrl+Z)" disabled={!doc.canUndo} onClick={() => doc.undo()}>↶</button>
          <button className="icon" title="Rétablir (Ctrl+Y)" disabled={!doc.canRedo} onClick={() => doc.redo()}>↷</button>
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
