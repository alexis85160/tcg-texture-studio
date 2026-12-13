import { open } from "@tauri-apps/plugin-dialog";
import { coverage, type Language, systemLanguage, TOTAL_STRINGS, tr } from "../lib/i18n";
import { FileText, Palette, Star, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { detectGame, isDesktop } from "../lib/api";
import { ACCENTS, THEMES, type Settings } from "../lib/settings";
import { fileUrl, listBackups, pruneBackups, restoreBackup, deleteAppFile, type BackupEntry, type FileEntry } from "../lib/api";
import { revealItemInDir } from "@tauri-apps/plugin-opener";

export function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose?: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={wide ? "modal wide" : "modal"}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export const DEFAULT_MOD_PATH = String.raw`F:\SteamLibrary\steamapps\common\TCG Card Shop Simulator\BepInEx\plugins\TextureReplacer`;

export function SetupDialog({
  initial,
  error,
  onSubmit,
  onClose,
}: {
  initial: string;
  error: string | null;
  onSubmit: (path: string) => void;
  onClose?: () => void;
}) {
  const [path, setPath] = useState(initial || DEFAULT_MOD_PATH);
  const [found, setFound] = useState<string[]>([]);

  useEffect(() => {
    if (isDesktop) detectGame().then(setFound).catch(() => setFound([]));
  }, []);

  const browse = async () => {
    const picked = await open({ directory: true, title: tr("Choisis le dossier du jeu ou de TextureReplacer") });
    if (typeof picked === "string") setPath(picked);
  };

  return (
    <Modal title="Où se trouve le mod TextureReplacer ?" onClose={onClose}>
      <p className="muted">
        Indique le dossier du jeu, ou directement <code>BepInEx\plugins\TextureReplacer</code>. Les textures seront
        enregistrées dans son sous-dossier <code>objects_textures</code>.
      </p>
      {found.length > 0 && (
        <div className="found">
          <span className="small muted">Jeu détecté :</span>
          {found.map((f) => (
            <button key={f} className="link" onClick={() => setPath(f)}>
              {f}
            </button>
          ))}
        </div>
      )}
      <div className="row gap-s">
        <input className="grow" value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false} />
        <button onClick={browse}>Parcourir…</button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="modal-actions">
        {onClose && <button onClick={onClose}>Annuler</button>}
        <button className="primary" onClick={() => onSubmit(path)}>
          Valider
        </button>
      </div>
    </Modal>
  );
}

const PRESETS: { label: string; w: number; h: number }[] = [
  { label: "Illustration de carte (819 × 1024)", w: 819, h: 1024 },
  { label: "Carré 512", w: 512, h: 512 },
  { label: "Carré 1024", w: 1024, h: 1024 },
  { label: "Carré 2048", w: 2048, h: 2048 },
  { label: "Paysage 2048 × 1024", w: 2048, h: 1024 },
];

/** Nettoie un nom de fichier saisi par l'utilisateur. */
export function cleanName(name: string) {
  return name.trim().replace(/\.png$/i, "").replace(/[<>:"\\|?*]/g, "_");
}

export function NewTextureDialog({
  onCreate,
  onClose,
}: {
  onCreate: (o: { name: string; width: number; height: number; background: string | null }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [w, setW] = useState(1024);
  const [h, setH] = useState(1024);
  const [bg, setBg] = useState<"transparent" | "white" | "black">("transparent");
  const valid = cleanName(name).length > 0 && w > 0 && h > 0 && w <= 8192 && h <= 8192;

  return (
    <Modal title="Nouvelle texture" onClose={onClose}>
      <label className="field">
        <span>Nom de l'asset du jeu à remplacer</span>
        <input autoFocus placeholder="ex. T_PaperBagAlbedoClosed" value={name} onChange={(e) => setName(e.target.value)} />
        <span className="small muted">
          TextureReplacer remplace la texture qui porte exactement ce nom (majuscules ignorées). Ajoute un suffixe comme
          <code>_2</code> pour créer une variante aléatoire.
        </span>
      </label>
      <label className="field">
        <span>Format</span>
        <select
          onChange={(e) => {
            const p = PRESETS[Number(e.target.value)];
            if (p) {
              setW(p.w);
              setH(p.h);
            }
          }}
          defaultValue={2}
        >
          {PRESETS.map((p, i) => (
            <option key={p.label} value={i}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <div className="row gap-s">
        <label className="field grow">
          <span>Largeur</span>
          <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} />
        </label>
        <label className="field grow">
          <span>Hauteur</span>
          <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
        </label>
        <label className="field grow">
          <span>Fond</span>
          <select value={bg} onChange={(e) => setBg(e.target.value as typeof bg)}>
            <option value="transparent">Transparent</option>
            <option value="white">Blanc</option>
            <option value="black">Noir</option>
          </select>
        </label>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>Annuler</button>
        <button
          className="primary"
          disabled={!valid}
          onClick={() =>
            onCreate({
              name: cleanName(name),
              width: w,
              height: h,
              background: bg === "transparent" ? null : bg === "white" ? "#ffffff" : "#000000",
            })
          }
        >
          Créer
        </button>
      </div>
    </Modal>
  );
}

export function SaveAsDialog({
  initialName,
  folders,
  onSave,
  onClose,
}: {
  initialName: string;
  folders: string[];
  onSave: (relPath: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [folder, setFolder] = useState("");
  const clean = cleanName(name);
  const sub = folder.trim().replace(/^[\\/]+|[\\/]+$/g, "").replace(/\\/g, "/");
  return (
    <Modal title="Enregistrer dans le mod" onClose={onClose}>
      <label className="field">
        <span>Nom de l'asset</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Sous-dossier (facultatif, pour ranger tes textures)</span>
        <input list="ttsu-folders" placeholder="ex. cartes/fire" value={folder} onChange={(e) => setFolder(e.target.value)} />
        <datalist id="ttsu-folders">
          {folders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </label>
      <p className="small muted">
        Fichier : <code>objects_textures/{sub ? `${sub}/` : ""}{clean || "…"}.png</code>
      </p>
      <div className="modal-actions">
        <button onClick={onClose}>Annuler</button>
        <button className="primary" disabled={!clean} onClick={() => onSave(`${sub ? sub + "/" : ""}${clean}.png`)}>
          Enregistrer
        </button>
      </div>
    </Modal>
  );
}

export function ResizeDialog({
  width,
  height,
  onResize,
  onClose,
}: {
  width: number;
  height: number;
  onResize: (w: number, h: number) => void;
  onClose: () => void;
}) {
  const [w, setW] = useState(width);
  const [h, setH] = useState(height);
  const [keep, setKeep] = useState(true);
  return (
    <Modal title="Redimensionner l'image" onClose={onClose}>
      <div className="row gap-s">
        <label className="field grow">
          <span>Largeur</span>
          <input
            type="number"
            value={w}
            onChange={(e) => {
              const v = Number(e.target.value);
              setW(v);
              if (keep) setH(Math.round((v * height) / width));
            }}
          />
        </label>
        <label className="field grow">
          <span>Hauteur</span>
          <input
            type="number"
            value={h}
            onChange={(e) => {
              const v = Number(e.target.value);
              setH(v);
              if (keep) setW(Math.round((v * width) / height));
            }}
          />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Garder les proportions
      </label>
      <div className="modal-actions">
        <button onClick={onClose}>Annuler</button>
        <button className="primary" disabled={w < 1 || h < 1 || w > 8192 || h > 8192} onClick={() => onResize(w, h)}>
          Redimensionner
        </button>
      </div>
    </Modal>
  );
}

// ---------- paramètres ----------


export function SettingsDialog({
  value,
  onChange,
  onResetLayout,
  onOpenThemeEditor,
  onClose,
  languages = [],
  languageCode = "fr",
  onReloadLanguages,
  onOpenLanguagesFolder,
  onExportLanguageTemplate,
}: {
  value: Settings;
  onChange: (s: Settings) => void;
  onResetLayout: () => void;
  onOpenThemeEditor: () => void;
  onClose: () => void;
  languages?: Language[];
  languageCode?: string;
  onReloadLanguages?: () => void;
  onOpenLanguagesFolder?: () => void;
  onExportLanguageTemplate?: () => void;
}) {
  const set = (patch: Partial<Settings>) => onChange({ ...value, ...patch });
  const autoName = languages.find((l) => l.code === systemLanguage(languages))?.name ?? "";
  return (
    <Modal title="Paramètres" onClose={onClose}>
      <div className="field">
        <span>Langue</span>
        <div className="lang-row">
          <select value={value.language || "auto"} onChange={(e) => set({ language: e.target.value })} data-no-i18n>
            <option value="auto">Auto · {autoName}</option>
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
                {l.code !== "fr" ? ` · ${coverage(l, TOTAL_STRINGS)} %` : ""}
                {l.user ? " ★" : ""}
              </option>
            ))}
          </select>
          {onExportLanguageTemplate && (
            <button onClick={onExportLanguageTemplate} title="Crée un fichier JSON avec toutes les phrases de l'appli, à traduire dans ta langue">
              Créer une traduction
            </button>
          )}
          {onOpenLanguagesFolder && <button onClick={onOpenLanguagesFolder}>Dossier des langues</button>}
          {onReloadLanguages && <button onClick={onReloadLanguages}>Recharger</button>}
        </div>
        <small className="muted">
          {(() => {
            const l = languages.find((x) => x.code === languageCode);
            return l?.user && l.author ? `${l.author} · ` : "";
          })()}
          Une phrase sans traduction reste en français. Langues perso : fichiers JSON dans le dossier des langues.
        </small>
      </div>
      <div className="field">
        <span>Mode d'apparence</span>
        <div className="seg two">
          <button className={value.themeMode === "fixed" ? "active-btn" : ""} onClick={() => set({ themeMode: "fixed" })}>
            Thème fixe
          </button>
          <button className={value.themeMode === "system" ? "active-btn" : ""} onClick={() => set({ themeMode: "system" })}>
            Auto (suit Windows)
          </button>
        </div>
      </div>
      {value.themeMode === "fixed" ? (
        <div className="field">
          <span>Thème</span>
          <div className="theme-grid">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`theme-tile ${value.theme === t.id ? "active" : ""}`}
                onClick={() => set({ theme: t.id })}
                style={{ background: t.colors.panel, color: t.colors.text, borderColor: value.theme === t.id ? value.accent : t.colors.line }}
              >
                <span className="theme-swatch" style={{ background: t.colors.bg }} />
                {t.name}
                {t.user && <Star size={12} className="inline-icon" />}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="row gap-s">
          <label className="field grow">
            <span>Quand Windows est en mode sombre</span>
            <select value={value.systemDarkTheme} onChange={(e) => set({ systemDarkTheme: e.target.value })}>
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field grow">
            <span>Quand Windows est en mode clair</span>
            <select value={value.systemLightTheme} onChange={(e) => set({ systemLightTheme: e.target.value })}>
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="row gap-s">
        <button onClick={onOpenThemeEditor}><Palette size={15} /> Éditeur de thèmes (JSON)…</button>
        <label className="check">
          <input type="checkbox" checked={value.themeAccent} onChange={(e) => set({ themeAccent: e.target.checked })} /> Utiliser
          l'accent du thème s'il en a un
        </label>
      </div>
      <div className="field">
        <span>Couleur d'accent</span>
        <div className="row gap-s">
          {ACCENTS.map((c) => (
            <button
              key={c}
              className={`swatch big ${value.accent === c ? "active" : ""}`}
              style={{ background: c }}
              onClick={() => set({ accent: c })}
              title={c}
            />
          ))}
          <input type="color" value={value.accent} onChange={(e) => set({ accent: e.target.value })} title="Couleur personnalisée" />
        </div>
      </div>
      <label className="slider">
        <span>Taille de l'interface {value.uiScale} %</span>
        <input type="range" min={75} max={150} step={5} value={value.uiScale} onChange={(e) => set({ uiScale: Number(e.target.value) })} />
      </label>
      <label className="field">
        <span>Sauvegarde automatique</span>
        <select value={value.autosaveMinutes} onChange={(e) => set({ autosaveMinutes: Number(e.target.value) })}>
          <option value={0}>Désactivée</option>
          <option value={1}>Toutes les minutes</option>
          <option value={2}>Toutes les 2 minutes</option>
          <option value={5}>Toutes les 5 minutes</option>
          <option value={10}>Toutes les 10 minutes</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={value.backups} onChange={(e) => set({ backups: e.target.checked })} /> Garder une copie de
        l'ancienne version avant d'écraser un fichier
      </label>
      <label className="check">
        <input type="checkbox" checked={value.restoreSession !== false} onChange={(e) => set({ restoreSession: e.target.checked })} />{" "}
        Rouvrir la dernière texture au lancement
      </label>
      <div className="row gap-s">
        <label className="field grow">
          <span>Versions gardées par texture</span>
          <select value={value.backupKeep ?? 20} onChange={(e) => set({ backupKeep: Number(e.target.value) })}>
            {[5, 10, 20, 50].map((n) => (
              <option key={n} value={n}>
                {n} dernières
              </option>
            ))}
            <option value={0}>Toutes</option>
          </select>
        </label>
        <label className="field grow">
          <span>Supprimer les sauvegardes de plus de</span>
          <select value={value.backupMaxDays ?? 0} onChange={(e) => set({ backupMaxDays: Number(e.target.value) })}>
            <option value={0}>Jamais</option>
            <option value={30}>30 jours</option>
            <option value={90}>3 mois</option>
            <option value={365}>1 an</option>
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={value.autoUpdate !== false} onChange={(e) => set({ autoUpdate: e.target.checked })} /> Chercher
        les mises à jour au lancement
      </label>
      <label className="check">
        <input type="checkbox" checked={!!value.autoReloadGame} onChange={(e) => set({ autoReloadGame: e.target.checked })} />{" "}
        Recharger dans le jeu après chaque Ctrl+S (expérimental : le jeu passe un instant au premier plan)
      </label>
      <label className="field">
        <span>Touche de rechargement du mod</span>
        <select value={value.gameReloadKey || "F5"} onChange={(e) => set({ gameReloadKey: e.target.value })}>
          {Array.from({ length: 12 }, (_, i) => `F${i + 1}`).map((k) => (
            <option key={k} value={k}>
              {k}
              {k === "F5" ? " (par défaut de TextureReplacer)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={value.splash} onChange={(e) => set({ splash: e.target.checked })} /> Afficher l'écran de
        démarrage
      </label>
      <label className="check">
        <input type="checkbox" checked={value.animations !== false} onChange={(e) => set({ animations: e.target.checked })} /> Animations
        de l'interface
      </label>
      <div className="modal-actions">
        <button onClick={onResetLayout}>Réinitialiser la disposition des panneaux</button>
        <span className="grow" />
        <button className="primary" onClick={onClose}>
          Fermer
        </button>
      </div>
    </Modal>
  );
}

// ---------- sauvegardes (backups) ----------


function formatDate(ms: number) {
  return new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" });
}

export function BackupsDialog({
  onOpen,
  onRestored,
  onClose,
  notify,
  forTexture,
  keep = 20,
  maxDays = 0,
}: {
  /** Seulement les versions précédentes de cette texture du mod. */
  forTexture?: { path: string; name: string; modified?: number } | null;
  /** Règles de nettoyage (paramètres). */
  keep?: number;
  maxDays?: number;
  onOpen: (b: BackupEntry) => void;
  onRestored: () => void;
  onClose: () => void;
  notify: (text: string, kind?: "ok" | "error") => void;
}) {
  const [items, setItems] = useState<BackupEntry[] | null>(null);
  const [query, setQuery] = useState("");
  const [usage, setUsage] = useState<{ total: number; bytes: number; removable: number; freeable: number } | null>(null);
  const load = () => {
    listBackups().then(setItems).catch((e) => notify(String(e), "error"));
    Promise.all([pruneBackups(0, 0, true), pruneBackups(keep, maxDays, true)])
      .then(([all, plan]) => setUsage({ total: all.kept, bytes: all.keptBytes, removable: plan.removed, freeable: plan.freed }))
      .catch(() => {});
  };
  const mb = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1e3))} Ko`);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const norm = (p: string) => p.toLowerCase().replace(/\.off$/, "");
  const target = forTexture ? norm(forTexture.path) : null;
  const filtered = (items ?? []).filter(
    (b) => (!target || norm(b.original) === target) && (!query || b.name.toLowerCase().includes(query.toLowerCase())),
  );
  const [picked, setPicked] = useState<BackupEntry | null>(null);
  const shownPick = picked && filtered.includes(picked) ? picked : (forTexture ? filtered[0] : null) ?? null;

  return (
    <Modal title={forTexture ? `Versions précédentes de ${forTexture.name}` : "Sauvegardes des fichiers écrasés"} onClose={onClose} wide={!!forTexture}>
      <p className="muted small">
        {forTexture
          ? "Chaque Ctrl+S garde l'ancienne version. Clique une version pour la comparer à l'actuelle, puis « Restaurer » pour la remettre dans le mod (la version actuelle est sauvegardée avant)."
          : "Chaque fois qu'un fichier est remplacé, son ancienne version est copiée ici. « Restaurer » la remet à sa place (la version actuelle est elle-même sauvegardée avant)."}
      </p>
      {forTexture && (
        <div className="version-compare">
          <figure>
            <div className="checker">
              <img src={fileUrl(forTexture.path, forTexture.modified)} alt="" />
            </div>
            <figcaption>Actuelle</figcaption>
          </figure>
          <figure>
            <div className="checker">{shownPick ? <img src={fileUrl(shownPick.path)} alt="" /> : <span className="muted small">Aucune ancienne version</span>}</div>
            <figcaption>{shownPick ? formatDate(shownPick.created) : "—"}</figcaption>
          </figure>
        </div>
      )}
      {!forTexture && <input className="search" placeholder="Filtrer par nom…" value={query} onChange={(e) => setQuery(e.target.value)} />}
      <div className="backup-list">
        {items === null && <p className="muted small">Chargement…</p>}
        {items !== null && filtered.length === 0 && (
          <p className="muted small">{forTexture ? "Pas encore d'ancienne version : elles apparaissent après un Ctrl+S qui remplace la texture." : "Aucune sauvegarde."}</p>
        )}
        {filtered.map((b) => (
          <div key={b.path} className={`backup-row ${forTexture && shownPick === b ? "on" : ""}`} onClick={() => setPicked(b)}>
            <div className="thumb checker small-thumb">
              {/\.png$/i.test(b.name) ? <img src={fileUrl(b.path)} alt="" loading="lazy" /> : <FileText size={22} />}
            </div>
            <div className="grow backup-info">
              <strong>{b.name}</strong>
              <span className="muted small">{formatDate(b.created)}</span>
              <span className="muted small ellipsis" title={b.original}>
                {b.original || "Emplacement d'origine inconnu"}
              </span>
            </div>
            <div className="row gap-s">
              <button onClick={() => onOpen(b)}>Ouvrir</button>
              <button
                disabled={!b.original}
                onClick={async () => {
                  try {
                    await restoreBackup(b.path, b.original);
                    notify(`${b.name} restauré. Appuie sur F5 dans le jeu.`);
                    onRestored();
                    load();
                  } catch (e) {
                    notify(String(e), "error");
                  }
                }}
              >
                Restaurer
              </button>
              <button
                className="icon danger"
                title="Supprimer cette sauvegarde"
                onClick={async () => {
                  await deleteAppFile(b.dir).catch((e) => notify(String(e), "error"));
                  load();
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="modal-actions">
        {items && items[0] && <button onClick={() => revealItemInDir(items[0].dir)}>Ouvrir le dossier</button>}
        {!forTexture && usage && (
          <>
            <span className="muted small">
              {usage.total} sauvegarde(s), {mb(usage.bytes)}
            </span>
            <button
              disabled={!usage.removable}
              title={`Applique les règles des paramètres : ${keep ? `${keep} versions par texture` : "toutes les versions"}${maxDays ? `, ${maxDays} jours au plus` : ""}.`}
              onClick={async () => {
                try {
                  const r = await pruneBackups(keep, maxDays);
                  notify(`${r.removed} vieille(s) sauvegarde(s) supprimée(s), ${mb(r.freed)} libérés.`);
                  load();
                } catch (e) {
                  notify(String(e), "error");
                }
              }}
            >
              Nettoyer{usage.removable ? ` (${usage.removable}, ${mb(usage.freeable)})` : ""}
            </button>
          </>
        )}
        <span className="grow" />
        <button className="primary" onClick={onClose}>
          Fermer
        </button>
      </div>
    </Modal>
  );
}

// ---------- récupération des sauvegardes automatiques ----------

export function RecoveryDialog({
  items,
  onRecover,
  onDiscard,
  onClose,
}: {
  items: FileEntry[];
  onRecover: (f: FileEntry) => void;
  onDiscard: (f: FileEntry) => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Travail non enregistré retrouvé" onClose={onClose}>
      <p className="muted">
        L'appli s'est fermée alors que ces documents avaient des modifications non enregistrées. Tu peux les récupérer.
      </p>
      <div className="backup-list">
        {items.length === 0 && <p className="muted small">Rien à récupérer.</p>}
        {items.map((f) => (
          <div key={f.path} className="backup-row">
            <div className="grow backup-info">
              <strong>{f.name.replace(/__[a-z0-9]+$/i, "")}</strong>
              <span className="muted small">Sauvegardé automatiquement le {formatDate(f.modified)}</span>
            </div>
            <div className="row gap-s">
              <button className="primary" onClick={() => onRecover(f)}>
                Récupérer
              </button>
              <button className="icon danger" title="Supprimer" onClick={() => onDiscard(f)}>
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>Plus tard</button>
      </div>
    </Modal>
  );
}
