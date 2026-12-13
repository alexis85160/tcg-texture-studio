import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Contrast, Copy, CornerDownRight, Eye, EyeOff, Folder, FolderOpen, FolderPlus, Grid3x3, IndentDecrease, IndentIncrease, Lock, Merge, Plus, Sparkles, SquarePen, Trash2 } from "lucide-react";
import type { BlendMode, DocNode, EditorDocument, LayerEffects } from "../lib/editor";

const BLENDS: [BlendMode, string][] = [
  ["source-over", "Normal"],
  ["darken", "Obscurcir"],
  ["multiply", "Produit"],
  ["color-burn", "Densité couleur +"],
  ["linear-burn", "Densité linéaire +"],
  ["lighten", "Éclaircir"],
  ["screen", "Superposition"],
  ["color-dodge", "Densité couleur −"],
  ["lighter", "Densité linéaire − (Ajout)"],
  ["overlay", "Incrustation"],
  ["soft-light", "Lumière tamisée"],
  ["hard-light", "Lumière crue"],
  ["vivid-light", "Lumière vive"],
  ["linear-light", "Lumière linéaire"],
  ["pin-light", "Lumière ponctuelle"],
  ["hard-mix", "Mélange maximal"],
  ["difference", "Différence"],
  ["exclusion", "Exclusion"],
  ["subtract", "Soustraction"],
  ["divide", "Division"],
  ["hue", "Teinte"],
  ["saturation", "Saturation"],
  ["color", "Couleur"],
  ["luminosity", "Luminosité"],
];

export default function LayersPanel({ doc }: { doc: EditorDocument }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [fxOpen, setFxOpen] = useState(false);
  const active = doc.active;
  const list = doc.displayList();

  return (
    <section className="section">
      <div className="layer-toolbar">
        <button className="icon" title="Nouveau calque" onClick={() => doc.addLayer()}><Plus size={16} /></button>
        <button className="icon" title="Nouveau groupe (contenant le calque actif)" onClick={() => doc.addGroup()}><FolderPlus size={16} /></button>
        <button className="icon" title="Dupliquer" onClick={() => doc.duplicateNode()}><Copy size={16} /></button>
        <button className="icon" title="Monter" onClick={() => doc.moveNode(1)}><ArrowUp size={16} /></button>
        <button className="icon" title="Descendre" onClick={() => doc.moveNode(-1)}><ArrowDown size={16} /></button>
        <button className="icon" title="Mettre dans le groupe voisin" onClick={() => doc.moveIntoGroup()}><IndentIncrease size={16} /></button>
        <button className="icon" title="Sortir du groupe" disabled={!active?.parentId} onClick={() => doc.moveOutOfGroup()}><IndentDecrease size={16} /></button>
        <button className="icon" title={active?.type === "group" ? "Aplatir le groupe" : "Fusionner vers le bas"} onClick={() => doc.mergeDown()}><Merge size={16} /></button>
        <button className="icon danger" title="Supprimer" onClick={() => doc.deleteNode()}><Trash2 size={16} /></button>
      </div>

      {active && (
        <div className="layer-props">
          <select value={active.blend} onChange={(e) => doc.updateNode(active.id, { blend: e.target.value as BlendMode }, "Mode de fusion")}>
            {BLENDS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          <label className="slider">
            <span>Opacité {Math.round(active.opacity * 100)} %</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(active.opacity * 100)}
              onChange={(e) => doc.previewNode(active.id, { opacity: Number(e.target.value) / 100 })}
              onPointerUp={(e) => doc.updateNode(active.id, { opacity: Number((e.target as HTMLInputElement).value) / 100 }, "Opacité du calque")}
            />
          </label>
          <div className="row gap-s wrap">
            <button
              className={`chip ${active.locked ? "on" : ""}`}
              title="Verrouiller tout"
              onClick={() => doc.updateNode(active.id, { locked: !active.locked }, active.locked ? "Déverrouiller" : "Verrouiller")}
            >
              <Lock size={13} /> Verrou
            </button>
            <button
              className={`chip ${active.lockAlpha ? "on" : ""}`}
              title="Verrouiller la transparence : on ne peint que sur les pixels existants"
              disabled={active.type === "group"}
              onClick={() => doc.updateNode(active.id, { lockAlpha: !active.lockAlpha }, "Verrou de transparence")}
            >
              <Grid3x3 size={13} /> Transparence
            </button>
            <button className={`chip ${active.clip ? "on" : ""}`} title="Masque d'écrêtage sur le calque du dessous" onClick={() => doc.toggleClip()}>
              <CornerDownRight size={13} /> Écrêtage
            </button>
            <button className={`chip ${fxOpen ? "on" : ""}`} title="Effets : ombre, contour, lueur" onClick={() => setFxOpen(!fxOpen)}>
              <Sparkles size={13} /> Effets
            </button>
          </div>
          <div className="row gap-s wrap">
            {!active.mask ? (
              <>
                <button className="chip" onClick={() => doc.addMask(false)}><Contrast size={13} /> Ajouter un masque</button>
                {doc.selection && <button className="chip" onClick={() => doc.addMask(true)}><Contrast size={13} /> Masque depuis la sélection</button>}
              </>
            ) : (
              <>
                <button className={`chip ${doc.editingMask ? "on" : ""}`} onClick={() => doc.setEditingMask(!doc.editingMask)}>
                  <SquarePen size={13} /> {doc.editingMask ? "Édition du masque" : "Éditer le masque"}
                </button>
                <button
                  className="chip"
                  onClick={() => doc.updateNode(active.id, { maskEnabled: !active.maskEnabled }, active.maskEnabled ? "Désactiver le masque" : "Activer le masque")}
                >
                  {active.maskEnabled ? "Désactiver" : "Activer"}
                </button>
                {active.type === "layer" && <button className="chip" onClick={() => doc.deleteMask(true)}>Appliquer</button>}
                <button className="chip danger" onClick={() => doc.deleteMask(false)}>Supprimer le masque</button>
              </>
            )}
          </div>
          {fxOpen && <EffectsEditor node={active} doc={doc} />}
        </div>
      )}

      <ul className="layers">
        {list.map((n) => (
          <li
            key={n.id}
            className={`${n.id === doc.activeId ? "active" : ""} ${n.clip ? "clipped" : ""}`}
            style={{ paddingLeft: 4 + doc.depth(n) * 16 }}
            onClick={() => doc.setActive(n.id)}
            onDoubleClick={() => setRenaming(n.id)}
          >
            <button
              className="icon eye"
              title={n.visible ? "Masquer" : "Afficher"}
              onClick={(e) => {
                e.stopPropagation();
                doc.updateNode(n.id, { visible: !n.visible }, n.visible ? "Masquer" : "Afficher");
              }}
            >
              {n.visible ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
            {n.type === "group" ? (
              <button
                className="icon eye"
                title={n.collapsed ? "Déplier" : "Replier"}
                onClick={(e) => {
                  e.stopPropagation();
                  doc.previewNode(n.id, { collapsed: !n.collapsed });
                }}
              >
                {n.collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
              </button>
            ) : (
              n.clip && <span className="clip-arrow"><CornerDownRight size={14} /></span>
            )}
            {n.type === "group" ? <span className="group-icon">{n.collapsed ? <Folder size={22} /> : <FolderOpen size={22} />}</span> : <Thumb canvas={n.canvas} version={n.version} />}
            {n.mask && (
              <span
                className={`mask-thumb-wrap ${doc.editingMask && n.id === doc.activeId ? "editing" : ""} ${n.maskEnabled ? "" : "disabled"}`}
                title="Cliquer pour éditer le masque"
                onClick={(e) => {
                  e.stopPropagation();
                  doc.setActive(n.id);
                  doc.setEditingMask(true);
                }}
              >
                <Thumb canvas={n.mask} version={n.maskVersion} mask />
              </span>
            )}
            {renaming === n.id ? (
              <input
                autoFocus
                defaultValue={n.name}
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => {
                  doc.updateNode(n.id, { name: e.target.value || n.name }, "Renommer");
                  setRenaming(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  if (e.key === "Escape") setRenaming(null);
                }}
              />
            ) : (
              <span className="layer-name">{n.name}</span>
            )}
            <span className="layer-badges">
              {n.locked && <Lock size={12} />}
              {n.lockAlpha && <Grid3x3 size={12} />}
              {Object.values(n.effects).some((f) => f?.enabled) && <Sparkles size={12} />}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Thumb({ canvas, version, mask }: { canvas: HTMLCanvasElement; version: ImageData | null; mask?: boolean }) {
  return (
    <canvas
      className={`layer-thumb ${mask ? "mask-thumb" : "checker"}`}
      width={48}
      height={48}
      data-v={version ? 1 : 0}
      ref={(el) => {
        if (!el) return;
        const c = el.getContext("2d")!;
        c.clearRect(0, 0, 48, 48);
        const k = Math.min(48 / canvas.width, 48 / canvas.height);
        const w = canvas.width * k;
        const h = canvas.height * k;
        if (mask) {
          // Masque : blanc = visible, noir = caché.
          c.fillStyle = "#000";
          c.fillRect(0, 0, 48, 48);
          const tmp = document.createElement("canvas");
          tmp.width = 48;
          tmp.height = 48;
          const t = tmp.getContext("2d")!;
          t.drawImage(canvas, (48 - w) / 2, (48 - h) / 2, w, h);
          t.globalCompositeOperation = "source-in";
          t.fillStyle = "#fff";
          t.fillRect(0, 0, 48, 48);
          c.drawImage(tmp, 0, 0);
        } else {
          c.drawImage(canvas, (48 - w) / 2, (48 - h) / 2, w, h);
        }
      }}
    />
  );
}

const DEFAULT_FX: Required<LayerEffects> = {
  shadow: { enabled: false, color: "#000000", opacity: 0.6, dx: 6, dy: 6, blur: 8 },
  stroke: { enabled: false, color: "#ffffff", size: 4, opacity: 1 },
  glow: { enabled: false, color: "#ffd166", size: 12, opacity: 0.8 },
};

function EffectsEditor({ node, doc }: { node: DocNode; doc: EditorDocument }) {
  const fx: Required<LayerEffects> = {
    shadow: { ...DEFAULT_FX.shadow, ...node.effects.shadow },
    stroke: { ...DEFAULT_FX.stroke, ...node.effects.stroke },
    glow: { ...DEFAULT_FX.glow, ...node.effects.glow },
  };
  const set = <K extends keyof LayerEffects>(key: K, patch: Partial<Required<LayerEffects>[K]>, commit: boolean) =>
    doc.setEffects(node.id, { ...fx, [key]: { ...fx[key], ...patch } }, commit);

  const range = <K extends keyof LayerEffects>(key: K, field: string, label: string, min: number, max: number, scale = 1) => {
    const value = (fx[key] as unknown as Record<string, number>)[field];
    return (
      <label className="slider">
        <span>
          {label} {Math.round(value * scale)}
        </span>
        <input
          type="range"
          min={min}
          max={max}
          value={Math.round(value * scale)}
          onChange={(e) => set(key, { [field]: Number(e.target.value) / scale } as never, false)}
          onPointerUp={(e) => set(key, { [field]: Number((e.target as HTMLInputElement).value) / scale } as never, true)}
        />
      </label>
    );
  };

  const head = <K extends keyof LayerEffects>(key: K, label: string) => (
    <div className="fx-head">
      <label className="check">
        <input type="checkbox" checked={fx[key].enabled} onChange={(e) => set(key, { enabled: e.target.checked } as never, true)} /> {label}
      </label>
      <input type="color" value={fx[key].color} onChange={(e) => set(key, { color: e.target.value } as never, true)} />
    </div>
  );

  return (
    <div className="fx-editor">
      {head("shadow", "Ombre portée")}
      {fx.shadow.enabled && (
        <>
          {range("shadow", "opacity", "Opacité %", 0, 100, 100)}
          {range("shadow", "dx", "Décalage X", -100, 100)}
          {range("shadow", "dy", "Décalage Y", -100, 100)}
          {range("shadow", "blur", "Flou", 0, 60)}
        </>
      )}
      {head("stroke", "Contour")}
      {fx.stroke.enabled && (
        <>
          {range("stroke", "size", "Épaisseur", 1, 40)}
          {range("stroke", "opacity", "Opacité %", 0, 100, 100)}
        </>
      )}
      {head("glow", "Lueur externe")}
      {fx.glow.enabled && (
        <>
          {range("glow", "size", "Taille", 1, 80)}
          {range("glow", "opacity", "Opacité %", 0, 100, 100)}
        </>
      )}
    </div>
  );
}
