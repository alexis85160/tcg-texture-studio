import { useState } from "react";
import type { BlendMode, EditorDocument } from "../lib/editor";

const BLENDS: [BlendMode, string][] = [
  ["source-over", "Normal"],
  ["multiply", "Produit"],
  ["screen", "Superposition claire"],
  ["overlay", "Incrustation"],
  ["darken", "Obscurcir"],
  ["lighten", "Éclaircir"],
  ["color-dodge", "Densité couleur −"],
  ["color-burn", "Densité couleur +"],
  ["hard-light", "Lumière crue"],
  ["soft-light", "Lumière tamisée"],
  ["difference", "Différence"],
  ["hue", "Teinte"],
  ["saturation", "Saturation"],
  ["color", "Couleur"],
  ["luminosity", "Luminosité"],
];

export default function LayersPanel({ doc }: { doc: EditorDocument }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const active = doc.active;
  // Affichage du calque du haut en premier, comme dans les logiciels de dessin.
  const ordered = [...doc.layers].reverse();

  return (
    <section className="section">
      <div className="section-head">
        <h3>Calques</h3>
        <div className="row gap-s">
          <button className="icon" title="Nouveau calque" onClick={() => doc.addLayer()}>＋</button>
          <button className="icon" title="Dupliquer" onClick={() => doc.duplicateLayer()}>⧉</button>
          <button className="icon" title="Monter" onClick={() => doc.moveLayer(1)}>↑</button>
          <button className="icon" title="Descendre" onClick={() => doc.moveLayer(-1)}>↓</button>
          <button className="icon" title="Fusionner vers le bas" onClick={() => doc.mergeDown()}>⤓</button>
          <button className="icon danger" title="Supprimer" onClick={() => doc.deleteLayer()} disabled={doc.layers.length <= 1}>
            🗑
          </button>
        </div>
      </div>

      {active && (
        <div className="layer-props">
          <select
            value={active.blend}
            onChange={(e) => doc.updateLayer(active.id, { blend: e.target.value as BlendMode }, "Mode de fusion")}
          >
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
              onChange={(e) => doc.previewLayer(active.id, { opacity: Number(e.target.value) / 100 })}
              onPointerUp={(e) =>
                doc.updateLayer(active.id, { opacity: Number((e.target as HTMLInputElement).value) / 100 }, "Opacité du calque")
              }
            />
          </label>
        </div>
      )}

      <ul className="layers">
        {ordered.map((layer) => (
          <li
            key={layer.id}
            className={layer.id === doc.activeId ? "active" : ""}
            onClick={() => doc.setActive(layer.id)}
            onDoubleClick={() => setRenaming(layer.id)}
          >
            <button
              className="icon eye"
              title={layer.visible ? "Masquer" : "Afficher"}
              onClick={(e) => {
                e.stopPropagation();
                doc.updateLayer(layer.id, { visible: !layer.visible }, layer.visible ? "Masquer le calque" : "Afficher le calque");
              }}
            >
              {layer.visible ? "👁" : "◌"}
            </button>
            <LayerThumb canvas={layer.canvas} version={layer.version} />
            {renaming === layer.id ? (
              <input
                autoFocus
                defaultValue={layer.name}
                onBlur={(e) => {
                  doc.updateLayer(layer.id, { name: e.target.value || layer.name }, "Renommer le calque");
                  setRenaming(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  if (e.key === "Escape") setRenaming(null);
                }}
              />
            ) : (
              <span className="layer-name">{layer.name}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LayerThumb({ canvas, version }: { canvas: HTMLCanvasElement; version: ImageData }) {
  return (
    <canvas
      className="layer-thumb checker"
      width={48}
      height={48}
      data-v={version.width}
      ref={(el) => {
        if (!el) return;
        const c = el.getContext("2d")!;
        c.clearRect(0, 0, 48, 48);
        const k = Math.min(48 / canvas.width, 48 / canvas.height);
        const w = canvas.width * k;
        const h = canvas.height * k;
        c.drawImage(canvas, (48 - w) / 2, (48 - h) / 2, w, h);
      }}
    />
  );
}
