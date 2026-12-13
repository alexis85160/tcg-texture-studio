import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { AlertTriangle, CheckCircle2, FolderOpen, Info, RefreshCw, Wand2, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { checkMod, fixTexture, renameTexture, type ModIssue, type ModReport } from "../lib/api";
import { Modal } from "./Dialogs";
import { Thumb } from "./TextureBrowser";

type Filter = "all" | ModIssue["severity"];

const KIND_LABEL: Record<ModIssue["kind"], string> = {
  unknown: "Nom inconnu",
  size: "Taille",
  duplicate: "Doublon",
  format: "Format",
  case: "Majuscules",
  unreadable: "Illisible",
  empty: "Vide",
};

const SEV_ICON = {
  error: <XCircle size={15} />,
  warning: <AlertTriangle size={15} />,
  info: <Info size={15} />,
};

/** Vérification du mod : tout ce qui empêchera une texture de s'afficher correctement en jeu. */
export function ModCheckDialog({
  texturesDir,
  assetsRoot,
  onOpen,
  onOpenOriginal,
  onChanged,
  onClose,
  notify,
}: {
  texturesDir: string;
  assetsRoot: string | null;
  onOpen: (path: string) => void;
  onOpenOriginal: (path: string, name: string) => void;
  onChanged: () => void;
  onClose: () => void;
  notify: (text: string, kind?: "ok" | "error") => void;
}) {
  const [report, setReport] = useState<ModReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const run = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setReport(await checkMod(texturesDir, assetsRoot));
    } catch (e) {
      // Sans l'export du jeu on vérifie quand même formats et doublons.
      try {
        const r = await checkMod(texturesDir, null);
        setReport(r);
        setError(`Export du jeu introuvable (${e}). Seuls les formats et les doublons ont été vérifiés.`);
      } catch (e2) {
        setError(String(e2));
      }
    } finally {
      setBusy(false);
    }
  }, [texturesDir, assetsRoot]);

  useEffect(() => {
    run();
  }, [run]);

  const counts = useMemo(() => {
    const c = { error: 0, warning: 0, info: 0 };
    for (const i of report?.issues ?? []) c[i.severity]++;
    return c;
  }, [report]);

  const shown = (report?.issues ?? []).filter(
    (i) => (filter === "all" || i.severity === filter) && (!query || i.path.toLowerCase().includes(query.toLowerCase())),
  );

  const rel = (p: string) => {
    const r = p.slice(texturesDir.length).replace(/^[\\/]+/, "");
    return r.replace(/\\/g, "/");
  };

  /** Correction automatique possible pour ce problème (sans risque de se tromper). */
  const autoFix = (i: ModIssue): { label: string; run: () => Promise<unknown> } | null => {
    if (i.kind === "size" && i.originalSize) {
      const [w, h] = i.originalSize;
      return { label: `Mettre en ${w}×${h}`, run: () => fixTexture(texturesDir, i.path, "resize", w, h) };
    }
    if (i.kind === "format") return { label: "Convertir en PNG", run: () => fixTexture(texturesDir, i.path, "png") };
    if (i.kind === "case") {
      // Nom écrit autrement que dans le jeu, ou extension .PNG en majuscules.
      const to = i.suggestions[0] ?? i.name;
      return { label: i.suggestions[0] ? `Renommer en ${to}` : "Passer en .png", run: () => renameTexture(texturesDir, i.path, to) };
    }
    return null;
  };
  const fixable = (report?.issues ?? []).filter((i) => autoFix(i));

  const fixOne = async (i: ModIssue) => {
    const f = autoFix(i);
    if (!f) return;
    try {
      await f.run();
      notify(`« ${i.name} » corrigée (l'ancienne version est dans les sauvegardes).`);
      onChanged();
      run();
    } catch (e) {
      notify(String(e), "error");
    }
  };

  const fixAll = async () => {
    setBusy(true);
    let ok = 0;
    const failed: string[] = [];
    // Un même fichier peut avoir deux problèmes (format puis taille) : une passe à la fois.
    const seen = new Set<string>();
    for (const i of fixable) {
      if (seen.has(i.path)) continue;
      seen.add(i.path);
      try {
        await autoFix(i)!.run();
        ok++;
      } catch (e) {
        failed.push(`${i.name} (${e})`);
      }
    }
    notify(
      failed.length ? `${ok} corrigée(s), ${failed.length} échec(s) : ${failed.join(", ")}` : `${ok} texture(s) corrigée(s). Les anciennes versions sont dans les sauvegardes.`,
      failed.length ? "error" : "ok",
    );
    onChanged();
    await run();
  };

  const rename = async (i: ModIssue, name: string) => {
    try {
      await renameTexture(texturesDir, i.path, name);
      notify(`« ${i.name} » renommée en « ${name} ».`);
      onChanged();
      run();
    } catch (e) {
      notify(String(e), "error");
    }
  };

  return (
    <Modal title="Vérifier le mod" onClose={onClose} wide>
      <div className="check-summary">
        {busy && !report && <span className="muted">Analyse du dossier du mod…</span>}
        {report && (
          <>
            <div className="check-stat ok">
              <CheckCircle2 size={18} />
              <b>{report.ok}</b>
              <span>sur {report.files} sans souci</span>
            </div>
            {(["error", "warning", "info"] as const).map((s) => (
              <button
                key={s}
                className={`check-stat ${s} ${filter === s ? "active" : ""}`}
                onClick={() => setFilter(filter === s ? "all" : s)}
                title="Filtrer"
              >
                {SEV_ICON[s]}
                <b>{counts[s]}</b>
                <span>{s === "error" ? "erreurs" : s === "warning" ? "avertissements" : "infos"}</span>
              </button>
            ))}
          </>
        )}
        <span className="grow" />
        {fixable.length > 0 && (
          <button className="primary" onClick={fixAll} disabled={busy} title="Tailles du jeu, conversion en PNG, majuscules">
            <Wand2 size={15} /> Tout corriger ({fixable.length})
          </button>
        )}
        <button onClick={run} disabled={busy} title="Relancer la vérification">
          <RefreshCw size={15} className={busy ? "spin" : ""} /> Relancer
        </button>
      </div>
      {error && <p className="check-note">{error}</p>}
      {report && !report.withGame && !error && (
        <p className="check-note">Sans l'export du jeu, les noms et les tailles ne peuvent pas être comparés.</p>
      )}
      {report && report.issues.length > 0 && (
        <input className="search" placeholder="Filtrer par nom ou dossier…" value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      <div className="check-list">
        {report && report.issues.length === 0 && (
          <div className="check-empty">
            <CheckCircle2 size={34} />
            <strong>Tout est bon !</strong>
            <span className="muted small">
              {report.files} texture{report.files > 1 ? "s" : ""} vérifiée{report.files > 1 ? "s" : ""}. Chaque nom existe dans le jeu et
              les tailles correspondent.
            </span>
          </div>
        )}
        {shown.map((i, n) => (
          <div key={`${i.path}-${i.kind}-${n}`} className={`check-row ${i.severity}`}>
            <span className={`check-sev ${i.severity}`}>{SEV_ICON[i.severity]}</span>
            {i.kind === "format" || i.kind === "unreadable" || i.kind === "empty" ? (
              <div className="thumb checker small-thumb" />
            ) : (
              <div className="small-thumb">
                <Thumb path={i.path} />
              </div>
            )}
            <div className="grow backup-info">
              <span className="row gap-s">
                <strong className="ellipsis">{i.name}</strong>
                <span className="check-kind">{KIND_LABEL[i.kind]}</span>
              </span>
              <span className="muted small ellipsis" title={i.path}>
                {rel(i.path)}
              </span>
              <span className="small">{i.message}</span>
              {i.suggestions.length > 0 && (
                <span className="row gap-s check-sugs">
                  <span className="muted small">Renommer en :</span>
                  {i.suggestions.map((s) => (
                    <button key={s} className="chip" onClick={() => rename(i, s)}>
                      {s}
                    </button>
                  ))}
                </span>
              )}
            </div>
            <div className="row gap-s">
              {autoFix(i) && (
                <button className="fix-btn" onClick={() => fixOne(i)} disabled={busy}>
                  <Wand2 size={13} /> {autoFix(i)!.label}
                </button>
              )}
              {i.original && (
                <button onClick={() => onOpenOriginal(i.original!, i.name)} title="Ouvrir l'original du jeu comme nouveau projet">
                  Original
                </button>
              )}
              {i.kind !== "format" && i.kind !== "unreadable" && i.kind !== "empty" && (
                <button onClick={() => onOpen(i.path)}>Ouvrir</button>
              )}
              <button className="icon" title="Afficher dans l'Explorateur" onClick={() => revealItemInDir(i.path)}>
                <FolderOpen size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="modal-actions">
        <span className="muted small">Le mod ne charge que les PNG dont le nom est exactement celui d'une texture du jeu.</span>
        <span className="grow" />
        <button className="primary" onClick={onClose}>
          Fermer
        </button>
      </div>
    </Modal>
  );
}
