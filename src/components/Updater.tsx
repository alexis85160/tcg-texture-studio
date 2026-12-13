import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { Download, RefreshCw } from "lucide-react";
import { useState } from "react";
import { isDesktop } from "../lib/api";
import { Modal } from "./Dialogs";

/** Cherche une nouvelle version publiée. `null` : l'appli est à jour. */
export async function findUpdate(): Promise<Update | null> {
  if (!isDesktop) return null;
  return await check({ timeout: 15000 });
}

/** Nouvelle version disponible : notes, téléchargement avec progression, redémarrage. */
export function UpdateDialog({ update, onClose, notify }: { update: Update; onClose: () => void; notify: (t: string, k?: "ok" | "error" | "warn") => void }) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [ready, setReady] = useState(false);

  const install = async () => {
    setProgress({ done: 0, total: 0 });
    try {
      let done = 0;
      let total = 0;
      await update.downloadAndInstall((e) => {
        if (e.event === "Started") total = e.data.contentLength ?? 0;
        else if (e.event === "Progress") done += e.data.chunkLength;
        else if (e.event === "Finished") setReady(true);
        setProgress({ done, total });
      });
      setReady(true);
      // Sous Windows l'installateur ferme l'appli tout seul ; ailleurs on redémarre.
      await relaunch();
    } catch (e) {
      setProgress(null);
      notify(`Mise à jour impossible : ${e}`, "error");
    }
  };

  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : null;
  const mb = (b: number) => `${(b / 1e6).toFixed(1)} Mo`;

  return (
    <Modal title={`Nouvelle version : ${update.version}`} onClose={progress ? undefined : onClose}>
      <p className="small">
        Tu utilises la {update.currentVersion}. La mise à jour se télécharge, s'installe, puis l'appli redémarre. Pense à enregistrer
        ton travail avant (la récupération automatique le garde aussi).
      </p>
      {update.body && <pre className="update-notes">{update.body}</pre>}
      {progress && (
        <div className="batch-progress">
          <div style={{ width: `${pct ?? 5}%` }} />
          <span>
            {ready ? "Installation…" : pct !== null ? `${pct} % · ${mb(progress.done)} / ${mb(progress.total)}` : "Téléchargement…"}
          </span>
        </div>
      )}
      <div className="modal-actions">
        <span className="grow" />
        {!progress && <button onClick={onClose}>Plus tard</button>}
        <button className="primary" disabled={!!progress} onClick={install}>
          {progress ? <RefreshCw size={14} /> : <Download size={14} />} Installer et redémarrer
        </button>
      </div>
    </Modal>
  );
}
