// Fenêtre des paramètres : catégories à gauche, recherche, aperçus des thèmes.

import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  Check,
  Download,
  FolderOpen,
  Gamepad2,
  Gauge,
  Keyboard,
  Users,
  Globe,
  HardDrive,
  Info,
  Languages,
  Palette,
  PenTool,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { appDataDir, isDesktop, pruneBackups, readFile, writeTexture, type PruneResult } from "../lib/api";
import { coverage, type Language, systemLanguage, t, TOTAL_STRINGS, tr } from "../lib/i18n";
import { ShortcutEditor, type ToolKeyDef } from "./ShortcutEditor";
import { DEFAULT_API_PORT, newToken } from "../lib/localApi";
import type { ShortcutItem } from "../lib/shortcuts";
import { applyProfile, currentProfile, deleteProfile, loadProfiles, profileFromJson, profileToJson, saveProfile, type Profile } from "../lib/profiles";
import { benchmark, ENGINE_LABEL, WORKER_COUNT, type Engine } from "../lib/compute";
import { gpuInfo, type GpuInfo } from "../lib/gpu";
import { MOTION_LEVELS } from "../lib/motion";
import { ACCENTS, DEFAULT_SETTINGS, settingsFromJson, settingsToJson, THEMES, type Settings, type Theme } from "../lib/settings";

declare const __APP_VERSION__: string;

type SectionId = "appearance" | "language" | "editor" | "shortcuts" | "profiles" | "files" | "game" | "updates" | "performance" | "about";

interface Row {
  /** Texte cherché (français ; la traduction affichée est cherchée aussi). */
  label: string;
  hint?: string;
  render: () => ReactNode;
}

interface Section {
  id: SectionId;
  title: string;
  icon: ReactNode;
  rows: Row[];
}

const fmtBytes = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} Go` : n > 1e6 ? `${(n / 1e6).toFixed(1)} Mo` : `${Math.round(n / 1e3)} Ko`);

/** Mini fenêtre aux couleurs du thème. */
function ThemePreview({ theme, accent }: { theme: Theme; accent: string }) {
  const c = theme.colors;
  const a = c.accent ?? accent;
  return (
    <span className="theme-mini" style={{ background: c.bg, borderColor: c.line }}>
      <span className="tm-top" style={{ background: c.panel, borderColor: c.line }}>
        <i style={{ background: a }} />
        <i style={{ background: c.muted }} />
        <i style={{ background: c.muted }} />
      </span>
      <span className="tm-body">
        <span className="tm-side" style={{ background: c.panel, borderColor: c.line }}>
          <i style={{ background: c["panel-2"] ?? c.panel }} />
          <i style={{ background: c["panel-2"] ?? c.panel }} />
        </span>
        <span className="tm-work" style={{ background: c.workspace ?? c.bg }}>
          <b style={{ background: `linear-gradient(135deg, ${c["accent-2"] ?? a}, ${a})` }} />
        </span>
        <span className="tm-side" style={{ background: c.panel, borderColor: c.line }}>
          <i style={{ background: c.text, opacity: 0.5 }} />
          <i style={{ background: a, opacity: 0.8 }} />
        </span>
      </span>
    </span>
  );
}

function ThemeGrid({ themes, value, accent, onPick }: { themes: Theme[]; value: string; accent: string; onPick: (id: string) => void }) {
  return (
    <div className="theme-grid2">
      {themes.map((t) => (
        <button key={t.id} className={`theme-card ${value === t.id ? "active" : ""}`} onClick={() => onPick(t.id)} title={t.author ? `${t.name} · ${t.author}` : t.name}>
          <ThemePreview theme={t} accent={accent} />
          <span className="theme-card-name">
            {value === t.id && <Check size={13} />}
            <span>{t.name}</span>
            {t.user && <Star size={11} className="inline-icon" />}
          </span>
        </button>
      ))}
    </div>
  );
}

const motionOf = (s: Settings) => (s.animations === false ? "off" : (s.motion ?? "max"));

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={checked} className={`toggle ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

/** Ligne de réglage : libellé et explication à gauche, contrôle à droite. */
function Line({ label, hint, children, block }: { label: string; hint?: string; children: ReactNode; block?: boolean }) {
  return (
    <div className={`set-line ${block ? "block" : ""}`}>
      <div className="set-text">
        <span className="set-label">{label}</span>
        {hint && <small className="set-hint">{hint}</small>}
      </div>
      <div className="set-control">{children}</div>
    </div>
  );
}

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
  modPath,
  onChangeMod,
  onCheckUpdates,
  onWhatsNew,
  onOpenBackups,
  notify,
  shortcutItems = [],
  tools = [],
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
  modPath?: string | null;
  onChangeMod?: () => void;
  onCheckUpdates?: () => void;
  onWhatsNew?: () => void;
  onOpenBackups?: () => void;
  notify?: (text: string, kind?: "ok" | "error" | "warn") => void;
  shortcutItems?: ShortcutItem[];
  tools?: ToolKeyDef[];
}) {
  const set = (patch: Partial<Settings>) => onChange({ ...value, ...patch });
  const [gpu, setGpu] = useState<GpuInfo | null>(null);
  const [bench, setBench] = useState<"run" | { engine: Engine; ms: number }[] | null>(null);
  useEffect(() => {
    gpuInfo().then(setGpu);
  }, []);
  const runBench = async () => {
    setBench("run");
    try {
      setBench(await benchmark());
    } catch {
      setBench(null);
    }
  };
  const [section, setSection] = useState<SectionId>(() => (sessionStorage.getItem("ttsu.settingsTab") as SectionId) || "appearance");
  const [query, setQuery] = useState("");
  const [usage, setUsage] = useState<PruneResult | null>(null);
  const say = (t: string, k: "ok" | "error" | "warn" = "ok") => notify?.(t, k);

  useEffect(() => sessionStorage.setItem("ttsu.settingsTab", section), [section]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const loadUsage = () => {
    if (!isDesktop) return;
    pruneBackups(0, 0, true).then(setUsage).catch(() => {});
  };
  useEffect(loadUsage, []);

  const keep = value.backupKeep ?? 20;
  const maxDays = value.backupMaxDays ?? 0;
  const cleanNow = async () => {
    try {
      const r = await pruneBackups(keep, maxDays, false);
      say(r.removed ? `${r.removed} vieille(s) sauvegarde(s) supprimée(s), ${fmtBytes(r.freed)} libérés.` : "Rien à nettoyer : les sauvegardes respectent déjà tes règles.");
      loadUsage();
    } catch (e) {
      say(`Nettoyage impossible : ${e}`, "error");
    }
  };

  const openFolder = async (sub: string) => {
    try {
      revealItemInDir(await appDataDir(sub));
    } catch (e) {
      say(`Dossier introuvable : ${e}`, "error");
    }
  };

  const exportSettings = async () => {
    const path = await saveDialog({ title: tr("Exporter les paramètres"), defaultPath: "ttsu-parametres.json", filters: [{ name: "JSON", extensions: ["json"] }] });
    if (!path) return;
    try {
      await writeTexture(path, new TextEncoder().encode(settingsToJson(value)), false);
      say("Paramètres exportés.");
    } catch (e) {
      say(`Export impossible : ${e}`, "error");
    }
  };
  const importSettings = async () => {
    const path = await openDialog({ title: tr("Importer des paramètres"), filters: [{ name: "JSON", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    try {
      onChange(settingsFromJson(new TextDecoder().decode(await readFile(path)), value));
      say("Paramètres importés.");
    } catch (e) {
      say(`Import impossible : ${e instanceof Error ? e.message : e}`, "error");
    }
  };
  const [profiles, setProfiles] = useState<Profile[]>(() => loadProfiles());
  const [profileName, setProfileName] = useState("");
  const activeProfile = currentProfile();
  const newProfile = () => {
    const name = profileName.trim();
    if (!name) return;
    // Les réglages sont écrits tout de suite : on attend la prochaine image pour les prendre.
    setTimeout(() => {
      saveProfile(name);
      setProfiles(loadProfiles());
      setProfileName("");
      say(tr("Profil enregistré."));
    }, 50);
  };
  const exportProfile = async (p: Profile) => {
    const path = await saveDialog({ title: tr("Exporter le profil"), defaultPath: `ttsu-profil-${p.name}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (!path) return;
    await writeTexture(path, new TextEncoder().encode(profileToJson(p)), false).then(() => say(tr("Profil exporté.")), (e) => say(String(e), "error"));
  };
  const importProfile = async () => {
    const path = await openDialog({ title: tr("Importer un profil"), filters: [{ name: "JSON", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    try {
      profileFromJson(new TextDecoder().decode(await readFile(path)));
      setProfiles(loadProfiles());
      say(tr("Profil importé."));
    } catch (e) {
      say(`Import impossible : ${e instanceof Error ? e.message : e}`, "error");
    }
  };
  const resetAll = () => {
    onChange({ ...DEFAULT_SETTINGS, language: value.language, seenVersion: value.seenVersion });
    say("Paramètres remis par défaut.");
  };

  const autoName = languages.find((l) => l.code === systemLanguage(languages))?.name ?? "";
  const lang = languages.find((x) => x.code === languageCode);
  const dark = THEMES.filter((t) => t.base !== "light");
  const light = THEMES.filter((t) => t.base === "light");

  const sections: Section[] = [
    {
      id: "appearance",
      title: "Apparence",
      icon: <Palette size={16} />,
      rows: [
        {
          label: "Mode d'apparence",
          hint: "Un thème fixe, ou un thème sombre et un thème clair qui suivent Windows.",
          render: () => (
            <Line label="Mode d'apparence" hint="Un thème fixe, ou un thème sombre et un thème clair qui suivent Windows.">
              <div className="seg two">
                <button className={value.themeMode === "fixed" ? "active-btn" : ""} onClick={() => set({ themeMode: "fixed" })}>
                  Thème fixe
                </button>
                <button className={value.themeMode === "system" ? "active-btn" : ""} onClick={() => set({ themeMode: "system" })}>
                  Auto (suit Windows)
                </button>
              </div>
            </Line>
          ),
        },
        {
          label: "Thème",
          render: () =>
            value.themeMode === "fixed" ? (
              <div className="set-block">
                <span className="set-label">Thème</span>
                <ThemeGrid themes={THEMES} value={value.theme} accent={value.accent} onPick={(id) => set({ theme: id })} />
              </div>
            ) : (
              <>
                <div className="set-block">
                  <span className="set-label">Quand Windows est en mode sombre</span>
                  <ThemeGrid themes={dark} value={value.systemDarkTheme} accent={value.accent} onPick={(id) => set({ systemDarkTheme: id })} />
                </div>
                <div className="set-block">
                  <span className="set-label">Quand Windows est en mode clair</span>
                  <ThemeGrid themes={light} value={value.systemLightTheme} accent={value.accent} onPick={(id) => set({ systemLightTheme: id })} />
                </div>
              </>
            ),
        },
        {
          label: "Éditeur de thèmes",
          hint: "Crée ou modifie un thème (fichier JSON partageable).",
          render: () => (
            <Line label="Éditeur de thèmes" hint="Crée ou modifie un thème (fichier JSON partageable).">
              <button onClick={onOpenThemeEditor}>
                <Palette size={14} /> Ouvrir…
              </button>
            </Line>
          ),
        },
        {
          label: "Couleur d'accent",
          hint: "Boutons, sélection et éléments actifs.",
          render: () => (
            <Line label="Couleur d'accent" hint="Boutons, sélection et éléments actifs." block>
              <div className="accent-row">
                {ACCENTS.map((c) => (
                  <button key={c} className={`swatch big ${value.accent === c ? "active" : ""}`} style={{ background: c }} onClick={() => set({ accent: c })} title={c} />
                ))}
                <input type="color" value={value.accent} onChange={(e) => set({ accent: e.target.value })} title="Couleur personnalisée" />
              </div>
            </Line>
          ),
        },
        {
          label: "Utiliser l'accent du thème s'il en a un",
          render: () => (
            <Line label="Utiliser l'accent du thème s'il en a un" hint="Sinon, ta couleur d'accent est utilisée avec tous les thèmes.">
              <Toggle checked={value.themeAccent} onChange={(v) => set({ themeAccent: v })} />
            </Line>
          ),
        },
        {
          label: "Taille de l'interface",
          render: () => (
            <Line label={`Taille de l'interface ${value.uiScale} %`} hint="Agrandit ou réduit tous les textes et boutons.">
              <div className="scale-row">
                <input type="range" min={75} max={150} step={5} value={value.uiScale} onChange={(e) => set({ uiScale: Number(e.target.value) })} />
                {value.uiScale !== 100 && (
                  <button className="icon-btn" title="100 %" onClick={() => set({ uiScale: 100 })}>
                    <RotateCcw size={13} />
                  </button>
                )}
              </div>
            </Line>
          ),
        },
        {
          label: "Animations de l'interface",
          render: () => (
            <Line label="Animations de l'interface" hint={MOTION_LEVELS.find((m) => m.id === motionOf(value))?.hint}>
              <div className="seg motion-seg">
                {MOTION_LEVELS.map((m) => (
                  <button key={m.id} className={motionOf(value) === m.id ? "chip on" : "chip"} onClick={() => set({ motion: m.id, animations: m.id !== "off" })}>
                    {m.label}
                  </button>
                ))}
              </div>
            </Line>
          ),
        },
        {
          label: "Afficher l'écran de démarrage",
          render: () => (
            <Line label="Afficher l'écran de démarrage">
              <Toggle checked={value.splash} onChange={(v) => set({ splash: v })} />
            </Line>
          ),
        },
        {
          label: "Durée des messages",
          render: () => (
            <Line label="Durée des messages" hint="Les messages d'erreur restent deux fois plus longtemps.">
              <select value={value.toastSeconds ?? 3.5} onChange={(e) => set({ toastSeconds: Number(e.target.value) })}>
                {[2, 3.5, 5, 8, 12].map((n) => (
                  <option key={n} value={n}>
                    {String(n).replace(".", ",")} s
                  </option>
                ))}
              </select>
            </Line>
          ),
        },
        {
          label: "Disposition des panneaux",
          render: () => (
            <Line label="Disposition des panneaux" hint="Remet les panneaux à leur place d'origine.">
              <button onClick={onResetLayout}>
                <RotateCcw size={14} /> Réinitialiser
              </button>
            </Line>
          ),
        },
      ],
    },
    {
      id: "language",
      title: "Langue",
      icon: <Languages size={16} />,
      rows: [
        {
          label: "Langue de l'interface",
          render: () => (
            <Line label="Langue de l'interface" hint="Auto : la langue de Windows. Une phrase sans traduction reste en français.">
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
            </Line>
          ),
        },
        {
          label: "Traduire l'appli dans ta langue",
          render: () => (
            <div className="set-card">
              <Globe size={18} />
              <div className="grow">
                <b>Traduire l'appli dans ta langue</b>
                <p className="muted">
                  « Créer une traduction » écrit un fichier JSON avec toutes les phrases. Renomme-le avec le code de ta langue (it.json, pl.json…),
                  traduis, puis « Recharger ». Un fichier en.json corrige ou complète l'anglais.
                </p>
                {lang?.user && lang.author && <p className="muted">{`${lang.name} · ${lang.author}`}</p>}
                <div className="row gap-s wrap">
                  {onExportLanguageTemplate && <button onClick={onExportLanguageTemplate}>Créer une traduction</button>}
                  {onOpenLanguagesFolder && (
                    <button onClick={onOpenLanguagesFolder}>
                      <FolderOpen size={14} /> Dossier des langues
                    </button>
                  )}
                  {onReloadLanguages && (
                    <button onClick={onReloadLanguages}>
                      <RotateCcw size={14} /> Recharger
                    </button>
                  )}
                </div>
              </div>
            </div>
          ),
        },
      ],
    },
    {
      id: "editor",
      title: "Éditeur",
      icon: <PenTool size={16} />,
      rows: [
        {
          label: "Fond de la zone de travail",
          render: () => (
            <Line label="Fond de la zone de travail" hint="Autour de la texture. Un fond neutre aide à juger les couleurs.">
              <div className="bg-row">
                {[
                  ["", "Thème"],
                  ["#0b0b0e", "Noir"],
                  ["#2a2a2e", "Gris foncé"],
                  ["#7a7a7a", "Gris"],
                  ["#e6e6e6", "Clair"],
                ].map(([c, n]) => (
                  <button
                    key={n}
                    className={`bg-chip ${(value.workspaceBg ?? "") === c ? "active" : ""}`}
                    title={n}
                    style={c ? { background: c } : undefined}
                    onClick={() => set({ workspaceBg: c })}
                  >
                    {!c && <Palette size={13} />}
                  </button>
                ))}
                <input type="color" value={value.workspaceBg || "#16121f"} onChange={(e) => set({ workspaceBg: e.target.value })} title="Couleur personnalisée" />
              </div>
            </Line>
          ),
        },
        {
          label: "Damier de transparence",
          render: () => (
            <Line label="Damier de transparence" hint="Montré sous les zones transparentes de la texture.">
              <div className="row gap-s">
                <select value={value.checker ?? "theme"} onChange={(e) => set({ checker: e.target.value as Settings["checker"] })}>
                  <option value="theme">Couleurs du thème</option>
                  <option value="light">Clair (blanc et gris)</option>
                  <option value="dark">Sombre</option>
                </select>
                <select value={value.checkerSize ?? 16} onChange={(e) => set({ checkerSize: Number(e.target.value) })}>
                  <option value={8}>Petites cases</option>
                  <option value={16}>Cases moyennes</option>
                  <option value={32}>Grandes cases</option>
                </select>
              </div>
              <span className="checker-demo canvas-stage">
                <canvas width={1} height={1} />
              </span>
            </Line>
          ),
        },
        {
          label: "Rouvrir la dernière texture au lancement",
          render: () => (
            <Line label="Rouvrir la dernière texture au lancement">
              <Toggle checked={value.restoreSession !== false} onChange={(v) => set({ restoreSession: v })} />
            </Line>
          ),
        },
        {
          label: "Demander avant de quitter",
          render: () => (
            <Line label="Demander avant de quitter" hint="Quand une texture a des modifications non enregistrées.">
              <Toggle checked={value.confirmQuit !== false} onChange={(v) => set({ confirmQuit: v })} />
            </Line>
          ),
        },
      ],
    },
    {
      id: "files",
      title: "Sauvegardes",
      icon: <HardDrive size={16} />,
      rows: [
        {
          label: "Compression intelligente des PNG",
          render: () => (
            <Line label="Compression intelligente des PNG" hint="Textures plus légères, sans aucune perte : palette, gris ou RVB quand c'est possible, compression maximale. Outils › Optimiser les PNG du mod traite les textures déjà là.">
              <Toggle checked={value.smartPng !== false} onChange={(v) => set({ smartPng: v })} />
            </Line>
          ),
        },
        {
          label: "Sauvegarde automatique",
          render: () => (
            <Line label="Sauvegarde automatique" hint="Ton travail en cours, récupérable après un plantage.">
              <select value={value.autosaveMinutes} onChange={(e) => set({ autosaveMinutes: Number(e.target.value) })}>
                <option value={0}>Désactivée</option>
                <option value={1}>Toutes les minutes</option>
                <option value={2}>Toutes les 2 minutes</option>
                <option value={5}>Toutes les 5 minutes</option>
                <option value={10}>Toutes les 10 minutes</option>
              </select>
            </Line>
          ),
        },
        {
          label: "Garder une copie de l'ancienne version avant d'écraser un fichier",
          render: () => (
            <Line label="Garder une copie de l'ancienne version" hint="Avant d'écraser un fichier du mod. Restaurable depuis Fichier › Sauvegardes.">
              <Toggle checked={value.backups} onChange={(v) => set({ backups: v })} />
            </Line>
          ),
        },
        {
          label: "Versions gardées par texture",
          render: () => (
            <Line label="Versions gardées par texture">
              <select value={keep} onChange={(e) => set({ backupKeep: Number(e.target.value) })}>
                {[5, 10, 20, 50].map((n) => (
                  <option key={n} value={n}>
                    {n} dernières
                  </option>
                ))}
                <option value={0}>Toutes</option>
              </select>
            </Line>
          ),
        },
        {
          label: "Supprimer les sauvegardes de plus de",
          render: () => (
            <Line label="Supprimer les sauvegardes de plus de" hint="La version la plus récente de chaque texture est toujours gardée.">
              <select value={maxDays} onChange={(e) => set({ backupMaxDays: Number(e.target.value) })}>
                <option value={0}>Jamais</option>
                <option value={30}>30 jours</option>
                <option value={90}>3 mois</option>
                <option value={365}>1 an</option>
              </select>
            </Line>
          ),
        },
        {
          label: "Place occupée par les sauvegardes",
          render: () => (
            <Line label="Place occupée par les sauvegardes" hint={usage ? `${usage.kept} sauvegarde(s), ${fmtBytes(usage.keptBytes)}` : undefined}>
              <div className="row gap-s">
                {onOpenBackups && <button onClick={onOpenBackups}>Voir…</button>}
                <button onClick={cleanNow}>Nettoyer maintenant</button>
              </div>
            </Line>
          ),
        },
        {
          label: "Dossiers de l'appli",
          render: () => (
            <Line label="Dossiers de l'appli" hint="Ouvre le dossier dans l'explorateur Windows." block>
              <div className="row gap-s wrap">
                {[
                  ["backups", "Sauvegardes"],
                  ["autosave", "Travail en cours"],
                  ["themes", "Thèmes"],
                  ["languages", "Langues"],
                  ["packs", "Packs installés"],
                  ["library", "Bibliothèque perso"],
                ].map(([sub, name]) => (
                  <button key={sub} onClick={() => openFolder(sub)}>
                    <FolderOpen size={14} /> {name}
                  </button>
                ))}
              </div>
            </Line>
          ),
        },
      ],
    },
    {
      id: "game",
      title: "Jeu et mod",
      icon: <Gamepad2 size={16} />,
      rows: [
        {
          label: "Dossier du mod TextureReplacer",
          render: () => (
            <Line label="Dossier du mod TextureReplacer" block>
              <div className="path-row">
                <code title={modPath ?? ""}>{modPath || "Non configuré"}</code>
                {modPath && (
                  <button className="icon-btn" title="Ouvrir le dossier" onClick={() => revealItemInDir(modPath)}>
                    <FolderOpen size={14} />
                  </button>
                )}
                {onChangeMod && <button onClick={onChangeMod}>Changer…</button>}
              </div>
            </Line>
          ),
        },
        {
          label: "Touche de rechargement du mod",
          render: () => (
            <Line label="Touche de rechargement du mod" hint="La touche que TextureReplacer écoute dans le jeu.">
              <select value={value.gameReloadKey || "F5"} onChange={(e) => set({ gameReloadKey: e.target.value })}>
                {Array.from({ length: 12 }, (_, i) => `F${i + 1}`).map((k) => (
                  <option key={k} value={k}>
                    {k}
                    {k === "F5" ? " (par défaut de TextureReplacer)" : ""}
                  </option>
                ))}
              </select>
            </Line>
          ),
        },
        {
          label: "Recharger dans le jeu après chaque Ctrl+S",
          render: () => (
            <Line label="Recharger dans le jeu après chaque Ctrl+S" hint="Expérimental : le jeu passe un instant au premier plan.">
              <Toggle checked={!!value.autoReloadGame} onChange={(v) => set({ autoReloadGame: v })} />
            </Line>
          ),
        },
        {
          label: "Surveiller si le jeu est lancé",
          render: () => (
            <Line label="Surveiller si le jeu est lancé" hint="Pastille « Jeu ouvert » dans la barre d'état.">
              <Toggle checked={value.watchGame !== false} onChange={(v) => set({ watchGame: v })} />
            </Line>
          ),
        },
      ],
    },
    {
      id: "updates",
      title: "Mises à jour",
      icon: <Download size={16} />,
      rows: [
        {
          label: "Chercher les mises à jour au lancement",
          render: () => (
            <Line label="Chercher les mises à jour au lancement">
              <Toggle checked={value.autoUpdate !== false} onChange={(v) => set({ autoUpdate: v })} />
            </Line>
          ),
        },
        {
          label: "Rechercher des mises à jour",
          render: () => (
            <Line label="Rechercher des mises à jour" hint={`Version installée : ${__APP_VERSION__}`}>
              <div className="row gap-s">
                {onCheckUpdates && (
                  <button onClick={onCheckUpdates}>
                    <Download size={14} /> Rechercher
                  </button>
                )}
                {onWhatsNew && (
                  <button onClick={onWhatsNew}>
                    <Sparkles size={14} /> Quoi de neuf
                  </button>
                )}
              </div>
            </Line>
          ),
        },
      ],
    },
    {
      id: "shortcuts",
      title: "Raccourcis",
      icon: <Keyboard size={16} />,
      rows: [
        {
          label: "Raccourcis clavier",
          hint: "Ctrl Maj Alt touche commande outil",
          render: () => (
            <ShortcutEditor
              items={shortcutItems}
              tools={tools}
              custom={value.shortcuts ?? {}}
              toolKeys={value.toolKeys ?? {}}
              onChange={(shortcuts, toolKeys) => set({ shortcuts, toolKeys })}
            />
          ),
        },
      ],
    },
    {
      id: "profiles",
      title: "Profils",
      icon: <Users size={16} />,
      rows: [
        {
          label: "Profils utilisateur",
          hint: "profil utilisateur personne",
          render: () => (
            <div className="profiles">
              <p className="muted small">
                Un profil garde tous tes réglages : paramètres, thème, raccourcis, disposition des panneaux, vue 3D, réglages des effets et du PBR.
                Pratique à plusieurs sur un même PC, ou pour passer d'un poste « peinture » à un poste « 3D ».
              </p>
              <div className="row gap-s">
                <input placeholder="Nom du nouveau profil" value={profileName} onChange={(e) => setProfileName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && newProfile()} />
                <button className="primary" disabled={!profileName.trim()} onClick={newProfile}>
                  Enregistrer les réglages actuels
                </button>
                <button onClick={importProfile}>
                  <Download size={14} /> Importer…
                </button>
              </div>
              {profiles.length === 0 ? (
                <p className="muted small">Aucun profil pour l'instant.</p>
              ) : (
                <div className="profile-list">
                  {profiles.map((p) => (
                    <div key={p.id} className={`profile-row ${p.name === activeProfile ? "on" : ""}`}>
                      <Users size={14} />
                      <b className="grow" data-no-i18n>
                        {p.name}
                      </b>
                      {p.name === activeProfile && <span className="chip on">Actuel</span>}
                      <button disabled={p.name === activeProfile} onClick={() => applyProfile(p)}>
                        Utiliser
                      </button>
                      <button onClick={() => { saveProfile(p.name); setProfiles(loadProfiles()); say(tr("Profil mis à jour.")); }} title="Remplacer par les réglages actuels">
                        Mettre à jour
                      </button>
                      <button className="icon-btn" title="Exporter" onClick={() => exportProfile(p)}>
                        <Upload size={13} />
                      </button>
                      <button className="icon-btn" title="Supprimer" onClick={() => { deleteProfile(p.id); setProfiles(loadProfiles()); }}>
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ),
        },
      ],
    },
    {
      id: "performance",
      title: "Performances",
      icon: <Gauge size={16} />,
      rows: [
        {
          label: "Calcul en arrière-plan (multithread)",
          hint: "Effets et filtres calculés dans des Web Workers : l'interface ne fige plus.",
          render: () => (
            <Line label="Calcul en arrière-plan (multithread)" hint={t("Effets et filtres calculés sur {0} cœurs en parallèle : l'interface ne fige plus.", WORKER_COUNT)}>
              <Toggle checked={value.useWorkers !== false} onChange={(v) => set({ useWorkers: v })} />
            </Line>
          ),
        },
        {
          label: "Accélération par la carte graphique (WebGPU)",
          render: () => (
            <Line
              label="Accélération par la carte graphique (WebGPU)"
              hint={gpu === null ? t("Recherche de la carte graphique…") : gpu.ok ? t("Disponible : {0}", gpu.name) : t("Indisponible sur ce PC : les filtres passent par le processeur.")}
            >
              <Toggle checked={value.useGpu !== false} onChange={(v) => set({ useGpu: v })} />
            </Line>
          ),
        },
        {
          label: "Qualité de la vue 3D",
          render: () => (
            <Line label="Qualité de la vue 3D" hint="Auto : les gros modèles sont allégés pendant que tu tournes autour, puis affichés en entier.">
              <select value={value.quality3d ?? "auto"} onChange={(e) => set({ quality3d: e.target.value as Settings["quality3d"] })}>
                <option value="auto">Auto</option>
                <option value="high">Haute (toujours tout le modèle)</option>
                <option value="low">Économie (modèle allégé, moins de pixels)</option>
              </select>
            </Line>
          ),
        },
        {
          label: "Tester la vitesse",
          render: () => (
            <Line label="Tester la vitesse" hint="Flou de 16 px sur une image de 1024 × 1024, avec chaque moteur.">
              <div className="row gap-s">
                <button disabled={bench === "run"} onClick={runBench}>
                  <Gauge size={14} /> {bench === "run" ? "Test en cours…" : "Lancer le test"}
                </button>
                {Array.isArray(bench) && (
                  <span className="bench" data-no-i18n>
                    {bench.map((b) => `${tr(ENGINE_LABEL[b.engine])} : ${Math.round(b.ms)} ms`).join(" · ")}
                  </span>
                )}
              </div>
            </Line>
          ),
        },
      ],
    },
    {
      id: "about",
      title: "Avancé",
      icon: <Info size={16} />,
      rows: [
        {
          label: "API locale (REST)",
          hint: "api rest http curl python automatisation",
          render: () => {
            const port = value.apiPort ?? DEFAULT_API_PORT;
            const token = value.apiToken ?? "";
            return (
              <div className="api-card">
                <Line label="API locale (REST)" hint="Pilote l'appli depuis un script, Python, curl ou un autre logiciel : ouvrir une texture, écrire dans le mod, lancer une macro, recharger le jeu. Seulement depuis ce PC (127.0.0.1), avec un jeton.">
                  <Toggle checked={!!value.apiEnabled} onChange={(v) => set({ apiEnabled: v, apiToken: value.apiToken || newToken() })} />
                </Line>
                {value.apiEnabled && (
                  <>
                    <div className="row gap-s api-row">
                      <span className="muted small">Port</span>
                      <input type="number" min={1024} max={65535} value={port} onChange={(e) => set({ apiPort: Math.min(65535, Math.max(1024, Number(e.target.value) || DEFAULT_API_PORT)) })} style={{ width: 90 }} />
                      <span className="muted small">Jeton</span>
                      <code className="api-token" data-no-i18n>{token}</code>
                      <button onClick={() => navigator.clipboard?.writeText(token).then(() => say(tr("Jeton copié.")))}>Copier</button>
                      <button onClick={() => set({ apiToken: newToken() })} title="Les scripts qui utilisent l'ancien jeton ne marcheront plus">
                        Nouveau jeton
                      </button>
                    </div>
                    <pre className="api-example" data-no-i18n>{`curl -H "Authorization: Bearer ${token}" http://127.0.0.1:${port}/api/status
curl -X PUT -H "Authorization: Bearer ${token}" -H "Content-Type: image/png" --data-binary @CardBG_Fire.png http://127.0.0.1:${port}/api/textures/CardBG_Fire`}</pre>
                    <p className="muted small">Toutes les routes : GET /api, ou le guide docs/API.md du projet.</p>
                  </>
                )}
              </div>
            );
          },
        },
        {
          label: "Exporter ou importer les paramètres",
          render: () => (
            <Line label="Exporter ou importer les paramètres" hint="Pour retrouver tes réglages sur un autre PC.">
              <div className="row gap-s">
                <button onClick={exportSettings}>
                  <Upload size={14} /> Exporter
                </button>
                <button onClick={importSettings}>
                  <Download size={14} /> Importer
                </button>
              </div>
            </Line>
          ),
        },
        {
          label: "Remettre les paramètres par défaut",
          render: () => (
            <Line label="Remettre les paramètres par défaut" hint="La langue est gardée. Tes thèmes, packs et sauvegardes ne sont pas touchés.">
              <button className="danger" onClick={resetAll}>
                <RotateCcw size={14} /> Réinitialiser
              </button>
            </Line>
          ),
        },
        {
          label: "À propos",
          render: () => (
            <div className="set-card about">
              <img src="/favicon.png" alt="" onError={(e) => (e.currentTarget.style.display = "none")} />
              <div>
                <b>TCG Texture Studio Ultimate</b>
                <p className="muted">{`Version ${__APP_VERSION__}`}</p>
                <p className="muted">Éditeur de textures pour TCG Card Shop Simulator et le mod TextureReplacer.</p>
              </div>
            </div>
          ),
        },
      ],
    },
  ];

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => {
    if (!q) return null;
    const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    const nq = norm(q);
    return sections
      .map((s) => ({
        ...s,
        rows: s.rows.filter((r) => [r.label, r.hint ?? "", s.title].some((t) => norm(t).includes(nq) || norm(tr(t)).includes(nq))),
      }))
      .filter((s) => s.rows.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, sections.length, value, usage, languages]);

  const current = sections.find((s) => s.id === section) ?? sections[0];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal settings-modal">
        <header className="settings-head">
          <h2>Paramètres</h2>
          <label className="settings-search">
            <Search size={14} />
            <input autoFocus placeholder="Chercher un réglage…" value={query} onChange={(e) => setQuery(e.target.value)} />
            {query && (
              <button className="icon-btn" onClick={() => setQuery("")} title="Effacer">
                <X size={13} />
              </button>
            )}
          </label>
          <button className="icon-btn" onClick={onClose} title="Fermer (Échap)">
            <X size={16} />
          </button>
        </header>
        <div className="settings-body">
          <nav className="settings-nav">
            {sections.map((s) => (
              <button
                key={s.id}
                className={!visible && s.id === current.id ? "active" : visible && !visible.some((v) => v.id === s.id) ? "dim" : ""}
                onClick={() => {
                  setQuery("");
                  setSection(s.id);
                }}
              >
                {s.icon}
                <span>{s.title}</span>
              </button>
            ))}
          </nav>
          <div className="settings-content" key={visible ? "search" : current.id}>
            {visible ? (
              visible.length ? (
                visible.map((s) => (
                  <section key={s.id}>
                    <h3>
                      {s.icon} {s.title}
                    </h3>
                    {s.rows.map((r) => (
                      <div key={r.label}>{r.render()}</div>
                    ))}
                  </section>
                ))
              ) : (
                <p className="muted empty-search">Aucun réglage ne correspond à cette recherche.</p>
              )
            ) : (
              <section>
                <h3>
                  {current.icon} {current.title}
                </h3>
                {current.rows.map((r) => (
                  <div key={r.label}>{r.render()}</div>
                ))}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
