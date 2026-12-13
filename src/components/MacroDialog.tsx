// Macros : liste, enregistrement en cours, lecture, partage.

import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { ChevronDown, ChevronRight, Download, Play, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { readFile, writeTexture } from "../lib/api";
import { tr } from "../lib/i18n";
import { describeStep, macroFromJson, macroToJson, type Macro, type MacroStep } from "../lib/macros";
import { Modal } from "./Dialogs";

export function MacroDialog({
  macros,
  setMacros,
  pending,
  onDiscardPending,
  canRun,
  onRun,
  notify,
  onClose,
}: {
  macros: Macro[];
  setMacros: (m: Macro[]) => void;
  /** Étapes qui viennent d'être enregistrées, à nommer. */
  pending: MacroStep[] | null;
  onDiscardPending: () => void;
  canRun: boolean;
  onRun: (m: Macro) => void;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(() => `Macro ${macros.length + 1}`);
  const [open, setOpen] = useState<string | null>(null);

  const savePending = () => {
    if (!pending?.length) return;
    const m: Macro = { id: `m${Date.now()}`, name: name.trim() || "Macro", steps: pending, created: Date.now(), resizeMode: "scale" };
    setMacros([m, ...macros]);
    onDiscardPending();
    setOpen(m.id);
    notify(`Macro « ${m.name} » enregistrée (${m.steps.length} action(s)).`);
  };

  const update = (id: string, patch: Partial<Macro>) => setMacros(macros.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const remove = (id: string) => setMacros(macros.filter((m) => m.id !== id));
  const removeStep = (m: Macro, i: number) => update(m.id, { steps: m.steps.filter((_, k) => k !== i) });

  const exportMacro = async (m: Macro) => {
    const path = await saveDialog({ title: tr("Exporter la macro"), defaultPath: `${m.name}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (!path) return;
    try {
      await writeTexture(path, new TextEncoder().encode(macroToJson(m)), false);
      notify("Macro exportée.");
    } catch (e) {
      notify(`Export impossible : ${e}`, "error");
    }
  };
  const importMacro = async () => {
    const path = await openDialog({ title: tr("Importer une macro"), filters: [{ name: "JSON", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    try {
      const m = macroFromJson(new TextDecoder().decode(await readFile(path)));
      setMacros([m, ...macros]);
      notify(`Macro « ${m.name} » importée.`);
    } catch (e) {
      notify(`Import impossible : ${e instanceof Error ? e.message : e}`, "error");
    }
  };

  return (
    <Modal title="Macros" onClose={onClose} wide>
      <p className="muted">
        Une macro enregistre tes actions (couleurs, miroir, taille, effets, filtres de plugins, aplatir) pour les rejouer sur une autre texture, ou sur
        beaucoup d'un coup avec Outils › Traitement par lot › Macro.
      </p>
      {pending && (
        <div className="macro-pending">
          <b>{pending.length ? `${pending.length} action(s) enregistrée(s)` : "Aucune action enregistrée."}</b>
          <ol>
            {pending.map((s, i) => (
              <li key={i}>{describeStep(s)}</li>
            ))}
          </ol>
          <div className="row gap-s">
            <input className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de la macro" />
            <button onClick={onDiscardPending}>Jeter</button>
            <button className="primary" disabled={!pending.length} onClick={savePending}>
              Enregistrer la macro
            </button>
          </div>
        </div>
      )}
      <div className="macro-list">
        {!macros.length && !pending && <p className="muted">Aucune macro. Outils › Enregistrer une macro, fais tes réglages, puis Arrêter l'enregistrement.</p>}
        {macros.map((m) => (
          <div key={m.id} className="macro-row">
            <div className="macro-head">
              <button className="icon-btn" onClick={() => setOpen(open === m.id ? null : m.id)}>
                {open === m.id ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>
              <input className="macro-name grow" value={m.name} onChange={(e) => update(m.id, { name: e.target.value })} data-no-i18n />
              <span className="muted small">{`${m.steps.length} action(s)`}</span>
              <button className="icon-btn" title="Exporter" onClick={() => exportMacro(m)}>
                <Upload size={14} />
              </button>
              <button className="icon-btn" title="Supprimer" onClick={() => remove(m.id)}>
                <Trash2 size={14} />
              </button>
              <button className="primary" disabled={!canRun || !m.steps.length} onClick={() => onRun(m)} title={canRun ? undefined : "Ouvre une texture d'abord."}>
                <Play size={14} /> Lancer
              </button>
            </div>
            {open === m.id && (
              <div className="macro-steps">
                <ol>
                  {m.steps.map((s, i) => (
                    <li key={i}>
                      <span className="grow">{describeStep(s)}</span>
                      <button className="icon-btn" title="Retirer cette action" onClick={() => removeStep(m, i)}>
                        <Trash2 size={12} />
                      </button>
                    </li>
                  ))}
                </ol>
                {m.steps.some((s) => s.type === "resize") && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={m.resizeMode !== "exact"}
                      onChange={(e) => update(m.id, { resizeMode: e.target.checked ? "scale" : "exact" })}
                    />{" "}
                    Redimensionner en proportion (sinon : toujours la taille enregistrée)
                  </label>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="modal-actions">
        <button onClick={importMacro}>
          <Download size={14} /> Importer…
        </button>
        <span className="grow" />
        <button className="primary" onClick={onClose}>
          Fermer
        </button>
      </div>
    </Modal>
  );
}
