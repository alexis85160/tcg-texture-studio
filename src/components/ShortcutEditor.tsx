import { Keyboard, RotateCcw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { t, tr } from "../lib/i18n";
import { comboFromEvent, effectiveShortcut, normCombo, type ShortcutItem } from "../lib/shortcuts";

export interface ToolKeyDef {
  id: string;
  label: string;
  key: string;
}

/** Phase 15 : liste des raccourcis, modifiables en appuyant sur la nouvelle touche. */
export function ShortcutEditor({
  items,
  tools,
  custom,
  toolKeys,
  onChange,
}: {
  items: ShortcutItem[];
  tools: ToolKeyDef[];
  custom: Record<string, string>;
  toolKeys: Record<string, string>;
  onChange: (custom: Record<string, string>, toolKeys: Record<string, string>) => void;
}) {
  const [q, setQ] = useState("");
  const [recording, setRecording] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Capture de la prochaine touche (avant tous les autres raccourcis de l'appli).
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") return setRecording(null);
      const isTool = recording.startsWith("tool:");
      if (isTool) {
        if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return setMsg(tr("Une touche d'outil est une seule lettre ou un signe, sans Ctrl ni Alt."));
        const key = e.key.toUpperCase();
        const id = recording.slice(5);
        const next = { ...toolKeys, [id]: key };
        // Un autre outil avait cette touche : il la perd.
        const other = tools.find((x) => x.id !== id && (next[x.id] ?? x.key).toUpperCase() === key);
        if (other) {
          next[other.id] = "";
          setMsg(t("Touche retirée de « {0} ».", tr(other.label)));
        } else setMsg(null);
        onChange(custom, next);
        setRecording(null);
        return;
      }
      const combo = comboFromEvent(e);
      if (!combo) return;
      if (!/^(Ctrl|Alt)\+|^F\d+$/.test(combo) && !combo.includes("+")) {
        // Une lettre seule déclencherait aussi un outil : on demande Ctrl, Alt ou une touche F.
        if (combo.length === 1) return setMsg(tr("Pour une commande, ajoute Ctrl ou Alt (les lettres seules choisissent les outils)."));
      }
      const next = { ...custom, [recording]: combo };
      const n = normCombo(combo);
      const clash = items.find((x) => x.id !== recording && normCombo(effectiveShortcut(x, next)) === n);
      if (clash) {
        next[clash.id] = "";
        setMsg(t("{0} était utilisé par « {1} » : il lui a été retiré.", combo, clash.path.map(tr).join(" › ")));
      } else setMsg(null);
      onChange(next, toolKeys);
      setRecording(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, custom, toolKeys, items, tools, onChange]);

  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const nq = norm(q.trim());
  const shown = useMemo(
    () => items.filter((it) => !nq || norm(it.path.join(" ")).includes(nq) || norm(it.path.map(tr).join(" ")).includes(nq) || norm(effectiveShortcut(it, custom)).includes(nq)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, nq, custom],
  );
  const shownTools = tools.filter((x) => !nq || norm(x.label).includes(nq) || norm(tr(x.label)).includes(nq));
  const changed = Object.keys(custom).length + Object.keys(toolKeys).length;

  const keyCell = (id: string, value: string, isCustom: boolean, onReset: () => void) => (
    <span className="sc-keys">
      <button className={`sc-key ${recording === id ? "rec" : ""} ${isCustom ? "custom" : ""}`} onClick={() => setRecording(recording === id ? null : id)} data-no-i18n>
        {recording === id ? tr("Appuie sur une touche…") : value ? tr(value) : "—"}
      </button>
      {isCustom && (
        <button className="icon-btn" title="Remettre par défaut" onClick={onReset}>
          <RotateCcw size={12} />
        </button>
      )}
    </span>
  );

  return (
    <div className="sc">
      <div className="row gap-s">
        <label className="settings-search sc-search">
          <Search size={14} />
          <input placeholder="Chercher une commande ou une touche…" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && (
            <button className="icon-btn" onClick={() => setQ("")}>
              <X size={13} />
            </button>
          )}
        </label>
        <button disabled={!changed} onClick={() => onChange({}, {})}>
          <RotateCcw size={14} /> Tout remettre par défaut
        </button>
      </div>
      <p className="muted small">
        <Keyboard size={13} /> Clique sur une touche puis appuie sur la nouvelle combinaison. Échap annule. Une combinaison déjà prise est retirée de
        l'autre commande.
      </p>
      {msg && <div className="sc-msg">{msg}</div>}
      <div className="sc-list">
        <h4>Commandes des menus</h4>
        {shown.map((it) => (
          <div key={it.id} className="sc-row">
            <span className="sc-path">
              {it.path.map((p, i) => (
                <span key={i} className={i < it.path.length - 1 ? "muted" : ""}>
                  {p}
                  {i < it.path.length - 1 ? " › " : ""}
                </span>
              ))}
            </span>
            {keyCell(it.id, effectiveShortcut(it, custom), custom[it.id] !== undefined, () => {
              const next = { ...custom };
              delete next[it.id];
              onChange(next, toolKeys);
            })}
          </div>
        ))}
        <h4>Outils (touche seule)</h4>
        {shownTools.map((x) => (
          <div key={x.id} className="sc-row">
            <span className="sc-path">{x.label}</span>
            {keyCell(`tool:${x.id}`, toolKeys[x.id] ?? x.key, toolKeys[x.id] !== undefined, () => {
              const next = { ...toolKeys };
              delete next[x.id];
              onChange(custom, next);
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
