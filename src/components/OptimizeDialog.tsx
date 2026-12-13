import { Minimize2 } from "lucide-react";
import { useState } from "react";
import { readFile, writeTexture, type TextureEntry } from "../lib/api";
import { optimizePngAsync } from "../lib/compute";
import { t, tr } from "../lib/i18n";
import { PNG_KIND_LABEL } from "../lib/png";
import { Modal } from "./Dialogs";

const kb = (n: number) => `${(n / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} Ko`;

interface Row {
  name: string;
  before: number;
  after: number;
  note: string;
}

/**
 * Phase 15 : compression intelligente. Recompresse les PNG du mod sans perte
 * (palette, gris, RVB sans alpha, meilleurs filtres, deflate 9), vérifiés
 * pixel par pixel avant d'être réécrits.
 */
export function OptimizeDialog({ textures, onDone, onClose }: { textures: TextureEntry[]; onDone: () => void; onClose: () => void }) {
  const pngs = textures.filter((x) => /\.png(\.off)?$/i.test(x.path));
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [finished, setFinished] = useState(false);

  const run = async () => {
    setRunning(true);
    setRows([]);
    setDone(0);
    const out: Row[] = [];
    for (const tex of pngs) {
      try {
        const bytes = await readFile(tex.path);
        const r = await optimizePngAsync(bytes);
        if (r.bytes) {
          await writeTexture(tex.path, r.bytes, false);
          out.push({ name: tex.name, before: r.before, after: r.after, note: tr(PNG_KIND_LABEL[r.kind!]) });
        } else out.push({ name: tex.name, before: r.before, after: r.before, note: r.skipped === "format" ? tr("format laissé tel quel") : tr("déjà optimisée") });
      } catch (e) {
        out.push({ name: tex.name, before: 0, after: 0, note: t("erreur : {0}", e instanceof Error ? e.message : String(e)) });
      }
      setDone((n) => n + 1);
      setRows([...out]);
    }
    setRunning(false);
    setFinished(true);
    onDone();
  };

  const before = rows.reduce((n, r) => n + r.before, 0);
  const after = rows.reduce((n, r) => n + r.after, 0);

  return (
    <Modal title="Optimiser les PNG du mod" onClose={running ? undefined : onClose}>
      <p className="muted small">
        Chaque texture est recompressée sans aucune perte : palette quand il y a peu de couleurs, niveaux de gris, pas de canal alpha s'il ne sert pas,
        meilleur filtre ligne par ligne et compression maximale. Le résultat est vérifié pixel par pixel avant d'être écrit. Le jeu charge les textures
        plus vite et le mod prend moins de place.
      </p>
      <p data-no-i18n>
        <b>{t("{0} PNG dans le mod", pngs.length)}</b>
        {rows.length > 0 && ` · ${t("{0} / {1} traitées", done, pngs.length)} · ${kb(before)} → ${kb(after)} (${before ? Math.round((1 - after / before) * 100) : 0} %)`}
      </p>
      {running && <progress max={pngs.length} value={done} style={{ width: "100%" }} />}
      {rows.length > 0 && (
        <div className="optimize-list" data-no-i18n>
          {rows.map((r, i) => (
            <div key={i} className="optimize-row">
              <span className="grow">{r.name}</span>
              <span className="muted">{r.note}</span>
              <span>{r.after < r.before ? `${kb(r.before)} → ${kb(r.after)}` : kb(r.before)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="modal-actions">
        <span className="grow" />
        <button onClick={onClose} disabled={running}>
          {finished ? "Fermer" : "Annuler"}
        </button>
        {!finished && (
          <button className="primary" onClick={run} disabled={running || !pngs.length}>
            <Minimize2 size={14} /> {running ? "Optimisation…" : "Optimiser"}
          </button>
        )}
      </div>
    </Modal>
  );
}
