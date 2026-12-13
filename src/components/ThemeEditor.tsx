import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { tr } from "../lib/i18n";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo, useRef, useState } from "react";
import { deleteAppFile, joinPath, writeTexture } from "../lib/api";
import {
  applyTheme,
  COLOR_KEYS,
  COLOR_LABELS,
  parseTheme,
  THEMES,
  themeToJson,
  type Settings,
  type Theme,
  type ThemeColors,
} from "../lib/settings";

const FONTS = ["Segoe UI", "Arial", "Verdana", "Tahoma", "Trebuchet MS", "Georgia", "Consolas", "Comic Sans MS"];

interface Props {
  settings: Settings;
  setSettings: (s: Settings) => void;
  themesDir: string | null;
  /** Relit les thèmes perso depuis le disque. */
  reload: () => Promise<void>;
  notify: (text: string, kind?: "ok" | "error") => void;
  onClose: () => void;
}

export default function ThemeEditor({ settings, setSettings, themesDir, reload, notify, onClose }: Props) {
  const [selectedId, setSelectedId] = useState(settings.theme);
  const selected = THEMES.find((t) => t.id === selectedId) ?? THEMES[0];
  const [draft, setDraft] = useState<Theme>(selected);
  const [json, setJson] = useState(themeToJson(selected));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [tab, setTab] = useState<"visual" | "json">("visual");
  const importRef = useRef<HTMLInputElement>(null);

  // Aperçu en direct du brouillon, puis retour au thème choisi en quittant.
  useEffect(() => applyTheme(settings, draft), [draft, settings]);
  useEffect(() => () => applyTheme(settings), [settings]);

  const select = (t: Theme) => {
    setSelectedId(t.id);
    setDraft(t);
    setJson(themeToJson(t));
    setJsonError(null);
  };

  const update = (patch: Partial<Theme>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    setJson(themeToJson(next));
    setJsonError(null);
  };
  const setColor = (k: keyof ThemeColors, v: string | undefined) => update({ colors: { ...draft.colors, [k]: v } as ThemeColors });

  const changed = useMemo(() => themeToJson(draft) !== themeToJson(selected), [draft, selected]);

  const uniqueId = (base: string) => {
    let id = base;
    let i = 2;
    while (THEMES.some((t) => t.id === id)) id = `${base}-${i++}`;
    return id;
  };

  const writeTheme = async (t: Theme) => {
    if (!themesDir) throw new Error("Dossier des thèmes indisponible.");
    const path = joinPath(themesDir, `${t.id}.json`);
    await writeTexture(path, new TextEncoder().encode(themeToJson(t)), false);
    await reload();
    return path;
  };

  const saveDraft = async () => {
    try {
      const t = selected.user ? { ...draft, id: selected.id } : { ...draft, id: uniqueId(draft.id || "mon-theme") };
      await writeTheme(t);
      select({ ...t, user: true });
      notify(selected.user ? "Thème enregistré." : `Thème « ${t.name} » créé dans tes thèmes perso.`);
    } catch (e) {
      notify(String(e), "error");
    }
  };

  const duplicate = async () => {
    const t: Theme = { ...draft, id: uniqueId(`${draft.id}-perso`), name: `${draft.name} (perso)`, user: true };
    try {
      await writeTheme(t);
      select(t);
    } catch (e) {
      notify(String(e), "error");
    }
  };

  const remove = async () => {
    if (!selected.user || !selected.path) return;
    await deleteAppFile(selected.path).catch((e) => notify(String(e), "error"));
    await reload();
    if (settings.theme === selected.id) setSettings({ ...settings, theme: "dark" });
    select(THEMES.find((t) => t.id === "dark")!);
  };

  const exportJson = async () => {
    const path = await saveDialog({ title: tr("Exporter le thème"), defaultPath: `${draft.id}.json`, filters: [{ name: tr("Thème JSON"), extensions: ["json"] }] });
    if (!path) return;
    await writeTexture(path, new TextEncoder().encode(themeToJson(draft)), false)
      .then(() => notify("Thème exporté."))
      .catch((e) => notify(String(e), "error"));
  };

  const importJson = async (file: File) => {
    try {
      const t = parseTheme(await file.text(), file.name.replace(/\.json$/i, ""));
      t.id = uniqueId(t.id);
      await writeTheme(t);
      select({ ...t, user: true });
      notify(`Thème « ${t.name} » importé.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), "error");
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal theme-editor">
        <div className="row">
          <h2 className="grow">Éditeur de thèmes</h2>
          <button onClick={onClose}>Fermer</button>
        </div>
        <div className="te-body">
          <div className="te-list">
            <h3>Intégrés</h3>
            {THEMES.filter((t) => !t.user).map((t) => (
              <ThemeRow key={t.id} t={t} active={t.id === selectedId} current={settings.theme === t.id} onClick={() => select(t)} />
            ))}
            <h3>Mes thèmes</h3>
            {THEMES.filter((t) => t.user).map((t) => (
              <ThemeRow key={t.id} t={t} active={t.id === selectedId} current={settings.theme === t.id} onClick={() => select(t)} />
            ))}
            {!THEMES.some((t) => t.user) && <p className="muted small">Aucun thème perso pour l'instant.</p>}
            <div className="te-actions">
              <button onClick={duplicate}>Dupliquer</button>
              <button onClick={() => importRef.current?.click()}>Importer un JSON…</button>
              <button disabled={!themesDir} onClick={() => themesDir && revealItemInDir(joinPath(themesDir, "exemple.json"))}>
                Ouvrir le dossier
              </button>
            </div>
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) importJson(f);
              }}
            />
          </div>

          <div className="te-edit">
            <div className="seg two">
              <button className={tab === "visual" ? "active-btn" : ""} onClick={() => setTab("visual")}>Visuel</button>
              <button className={tab === "json" ? "active-btn" : ""} onClick={() => setTab("json")}>JSON</button>
            </div>
            {!selected.user && <p className="muted small">Thème intégré : tes modifications seront enregistrées comme un nouveau thème perso.</p>}

            {tab === "visual" ? (
              <div className="te-fields">
                <label className="field">
                  <span>Nom</span>
                  <input value={draft.name} onChange={(e) => update({ name: e.target.value })} />
                </label>
                <div className="row gap-s">
                  <label className="field grow">
                    <span>Base</span>
                    <select value={draft.base} onChange={(e) => update({ base: e.target.value as Theme["base"] })}>
                      <option value="dark">Sombre</option>
                      <option value="light">Clair</option>
                    </select>
                  </label>
                  <label className="field grow">
                    <span>Police</span>
                    <select value={draft.font ?? "Segoe UI"} onChange={(e) => update({ font: e.target.value })}>
                      {FONTS.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="slider">
                  <span>Arrondi {draft.radius ?? 6} px</span>
                  <input type="range" min={0} max={16} value={draft.radius ?? 6} onChange={(e) => update({ radius: Number(e.target.value) })} />
                </label>
                <label className="slider">
                  <span>Taille du texte {draft.fontSize ?? 13} px</span>
                  <input type="range" min={11} max={16} value={draft.fontSize ?? 13} onChange={(e) => update({ fontSize: Number(e.target.value) })} />
                </label>
                <div className="te-colors">
                  {COLOR_KEYS.map((k) => (
                    <label key={k} className="te-color">
                      <input
                        type="color"
                        value={draft.colors[k] ?? settings.accent}
                        onChange={(e) => setColor(k, e.target.value)}
                      />
                      <span>{COLOR_LABELS[k]}</span>
                      {k === "accent" && draft.colors.accent && (
                        <button className="link small" onClick={() => setColor("accent", undefined)}>
                          retirer
                        </button>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <textarea
                  className="json-area"
                  spellCheck={false}
                  value={json}
                  onChange={(e) => {
                    setJson(e.target.value);
                    try {
                      const t = parseTheme(e.target.value, draft.id);
                      setDraft({ ...t, user: draft.user, path: draft.path });
                      setJsonError(null);
                    } catch (err) {
                      setJsonError(err instanceof Error ? err.message : String(err));
                    }
                  }}
                />
                {jsonError ? <p className="error small">{jsonError}</p> : <p className="muted small">JSON valide, aperçu appliqué.</p>}
              </>
            )}

            <div className="modal-actions">
              {selected.user && (
                <button className="danger" onClick={remove}>
                  Supprimer
                </button>
              )}
              <button onClick={exportJson}>Exporter…</button>
              <span className="grow" />
              <button disabled={!changed || !!jsonError} onClick={() => select(selected)}>
                Annuler les modifs
              </button>
              <button disabled={!!jsonError || (!changed && !!selected.user)} onClick={saveDraft}>
                {selected.user ? "Enregistrer" : "Enregistrer comme thème perso"}
              </button>
              <button
                className="primary"
                disabled={changed}
                title={changed ? "Enregistre d'abord tes modifications" : ""}
                onClick={() => setSettings({ ...settings, themeMode: "fixed", theme: selected.id })}
              >
                Utiliser ce thème
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ThemeRow({ t, active, current, onClick }: { t: Theme; active: boolean; current: boolean; onClick: () => void }) {
  return (
    <button className={`te-row ${active ? "active" : ""}`} onClick={onClick}>
      <span className="te-swatches">
        {[t.colors.bg, t.colors.panel, t.colors.text, t.colors.accent ?? "transparent"].map((c, i) => (
          <span key={i} style={{ background: c }} />
        ))}
      </span>
      <span className="grow">{t.name}</span>
      {current && <span className="small muted">actuel</span>}
    </button>
  );
}
