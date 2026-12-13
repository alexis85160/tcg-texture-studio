// Aide (1.0) : signaler un bug, à propos, et l'écran de secours si l'appli plante.

import { Bug, Check, Copy, ExternalLink, GitBranch, Heart, RotateCcw } from "lucide-react";
import { Component, useEffect, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { buildReport, logError, openIssue, REPO_URL } from "../lib/diagnostics";
import { tr } from "../lib/i18n";
import { Modal } from "./Dialogs";
import logoUrl from "../assets/logo.webp";

function useReport(extra = "") {
  const [report, setReport] = useState("");
  useEffect(() => {
    buildReport(extra).then(setReport);
  }, [extra]);
  return report;
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      disabled={!text}
      onClick={() =>
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        })
      }
    >
      {done ? <Check size={14} /> : <Copy size={14} />} {done ? "Copié" : "Copier le rapport"}
    </button>
  );
}

export function BugReportDialog({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const report = useReport();
  return (
    <Modal title="Signaler un bug" onClose={onClose} wide>
      <p className="muted">
        Décris le problème en une phrase. Le bouton GitHub ouvre une page préremplie que tu relis avant d'envoyer. Rien n'est envoyé sans toi, et
        les chemins de ton PC sont masqués.
      </p>
      <label className="field">
        <span>Titre</span>
        <input autoFocus value={title} placeholder={tr("Ex. : le pinceau laisse des trous en 3D")} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        <span>Diagnostic joint</span>
        <textarea className="report-box" readOnly value={report || tr("Préparation…")} rows={10} />
      </label>
      <div className="modal-actions">
        <CopyButton text={report} />
        <span className="grow" />
        <button onClick={onClose}>Fermer</button>
        <button className="primary" disabled={!report} onClick={() => openIssue(title || tr("Bug"), report).then(onClose)}>
          <GitBranch size={14} /> Ouvrir sur GitHub
        </button>
      </div>
    </Modal>
  );
}

export function AboutDialog({ onClose, onWhatsNew, onTour }: { onClose: () => void; onWhatsNew: () => void; onTour: () => void }) {
  return (
    <Modal title="À propos" onClose={onClose}>
      <div className="about">
        <img className="about-logo" src={logoUrl} alt="" />
        <div>
          <h3>TCG Texture Studio Ultimate</h3>
          <p className="muted">
            Version {__APP_VERSION__} · {tr("outil communautaire gratuit pour TCG Card Shop Simulator et le mod TextureReplacer.")}
          </p>
        </div>
      </div>
      <p className="muted about-credits">
        <Heart size={13} /> Fait avec Tauri, React, three.js, meshoptimizer et fflate. Merci à la communauté du jeu pour les retours.
      </p>
      <div className="modal-actions">
        <button onClick={() => openUrl(REPO_URL)}>
          <GitBranch size={14} /> Code source
        </button>
        <button onClick={() => openUrl(`${REPO_URL}/releases`)}>
          <ExternalLink size={14} /> Versions
        </button>
        <span className="grow" />
        <button onClick={onWhatsNew}>Quoi de neuf</button>
        <button className="primary" onClick={onTour}>
          Visite guidée
        </button>
      </div>
    </Modal>
  );
}

// ---------- écran de secours ----------

function CrashScreen({ error }: { error: Error }) {
  const report = useReport(`Plantage : ${error.message}\n${(error.stack ?? "").split("\n").slice(0, 8).join("\n")}`);
  return (
    <div className="crash">
      <div className="crash-card">
        <img src={logoUrl} alt="" className="crash-logo" />
        <h1>
          <Bug size={22} /> Oups, l'appli a rencontré un problème
        </h1>
        <p className="muted">
          Ton travail est protégé par la sauvegarde automatique : en relançant, l'appli te proposera de le récupérer. Si ça se reproduit,
          signale-le, ça aide à corriger.
        </p>
        <pre className="crash-error">{error.message}</pre>
        <div className="row crash-actions">
          <button className="primary" onClick={() => location.reload()}>
            <RotateCcw size={14} /> Relancer l'appli
          </button>
          <CopyButton text={report} />
          <button disabled={!report} onClick={() => openIssue(`Plantage : ${error.message.slice(0, 80)}`, report)}>
            <GitBranch size={14} /> Signaler sur GitHub
          </button>
        </div>
      </div>
    </div>
  );
}

export class CrashGuard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    logError(`Plantage de l'interface : ${error.message}`);
  }
  render() {
    return this.state.error ? <CrashScreen error={this.state.error} /> : this.props.children;
  }
}
