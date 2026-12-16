import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { tr } from "../lib/i18n";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { Download, PackageOpen, Power, Upload, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  exportPack,
  fileUrl,
  inspectPack,
  installPack,
  thumbnail,
  toggleTexture,
  storePack,
  deleteAppFile,
  type PackInfo,
  type PackManifest,
  type TextureEntry,
} from "../lib/api";
import { Modal } from "./Dialogs";
import { Thumb } from "./TextureBrowser";

const PREFS_KEY = "ttsu.pack";
type Tab = "export" | "import" | "installed";

/** Pack installé, retenu pour pouvoir l'activer ou le désactiver d'un coup. */
export interface InstalledPack {
  id: string;
  name: string;
  author?: string;
  version?: string;
  installed: number;
  /** Chemins relatifs à objects_textures, avec des `/`. */
  files: string[];
  /** Copie de l'archive gardée par l'appli (pour réappliquer le pack en priorité). */
  archive?: string;
}
const INSTALLED_KEY = "ttsu.installedPacks";
export function installedPacks(): InstalledPack[] {
  try {
    const v = JSON.parse(localStorage.getItem(INSTALLED_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function saveInstalled(list: InstalledPack[]) {
  localStorage.setItem(INSTALLED_KEY, JSON.stringify(list));
}
const relKey = (rel: string) => rel.replace(/\\/g, "/").replace(/\.off$/i, "").toLowerCase();

/** État d'un pack d'après les fichiers présents dans le mod. */
/** Textures partagées avec d'autres packs installés : nom du pack → nombre. */
export function packConflicts(p: InstalledPack, all: InstalledPack[]) {
  const mine = new Set(p.files.map(relKey));
  const out: { name: string; count: number; above: boolean }[] = [];
  const me = all.findIndex((o) => o.id === p.id);
  all.forEach((o, i) => {
    if (o.id === p.id) return;
    const n = o.files.filter((f) => mine.has(relKey(f))).length;
    if (n) out.push({ name: o.name, count: n, above: i < me });
  });
  return out;
}

export function packState(p: InstalledPack, textures: TextureEntry[]) {
  const byRel = new Map(textures.map((t) => [relKey(t.relPath), t]));
  const files = p.files.map((f) => byRel.get(relKey(f))).filter((t): t is TextureEntry => !!t);
  const off = files.filter((t) => t.disabled).length;
  return { files, on: files.length - off, off, missing: p.files.length - files.length };
}

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((ok, ko) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = ko;
    i.src = src;
  });
}

/** Planche d'aperçu 3×3 (512 px) à partir des premières textures du pack. */
async function contactSheet(paths: string[], title: string): Promise<Uint8Array | null> {
  if (!paths.length) return null;
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#17121f";
  g.fillRect(0, 0, S, S);
  const n = Math.min(9, paths.length);
  const cols = n === 1 ? 1 : n <= 4 ? 2 : 3;
  const cell = S / cols;
  for (let k = 0; k < n; k++) {
    try {
      let src = paths[k];
      try {
        src = await thumbnail(src, 256);
      } catch {
        /* original */
      }
      const img = await loadImg(fileUrl(src));
      const x = (k % cols) * cell;
      const y = Math.floor(k / cols) * cell;
      const r = Math.min((cell - 8) / img.width, (cell - 8) / img.height);
      const w = img.width * r;
      const h = img.height * r;
      g.drawImage(img, x + (cell - w) / 2, y + (cell - h) / 2, w, h);
    } catch {
      /* image illisible : case vide */
    }
  }
  g.fillStyle = "rgba(0,0,0,.65)";
  g.fillRect(0, S - 44, S, 44);
  g.fillStyle = "#f5b301";
  g.font = "bold 22px system-ui, sans-serif";
  g.textBaseline = "middle";
  g.fillText(title.slice(0, 36), 14, S - 22);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

const fmtSize = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1e3))} Ko`);

/** Partager ses textures : exporter le mod en pack .zip, installer le pack de quelqu'un d'autre. */
export function PackDialog({
  texturesDir,
  textures: allTextures,
  initialTab = "export",
  initialZip,
  onInstalled,
  onClose,
  notify,
}: {
  texturesDir: string;
  textures: TextureEntry[];
  initialTab?: Tab;
  /** Pack glissé dans la fenêtre : on l'ouvre directement. */
  initialZip?: string | null;
  onInstalled: () => void;
  onClose: () => void;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  // Les textures désactivées ne partent pas dans un pack exporté.
  const textures = useMemo(() => allTextures.filter((t) => !t.disabled), [allTextures]);
  const [installed, setInstalled] = useState<InstalledPack[]>(installedPacks);
  const updateInstalled = (list: InstalledPack[]) => {
    saveInstalled(list);
    setInstalled(list);
  };
  /** Réinstalle un pack par-dessus les autres : ses textures gagnent les conflits. */
  const prioritize = async (p: InstalledPack) => {
    if (!p.archive) return;
    setBusy(true);
    try {
      const done = await installPack(p.archive, texturesDir, []);
      updateInstalled([{ ...p, installed: Date.now(), files: done.map((f) => f.replace(/\\/g, "/")) }, ...installed.filter((x) => x.id !== p.id)]);
      notify(`${p.name} passe en priorité : ${done.length} texture(s) réappliquées (les remplacées sont sauvegardées). F5 dans le jeu.`);
      onInstalled();
    } catch (e) {
      notify(`Impossible : ${e}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const setPackEnabled = async (p: InstalledPack, enable: boolean) => {
    const { files } = packState(p, allTextures);
    setBusy(true);
    let n = 0;
    const failed: string[] = [];
    for (const t of files) {
      if (!!t.disabled !== enable) continue;
      try {
        await toggleTexture(texturesDir, t.path, enable);
        n++;
      } catch (e) {
        failed.push(`${t.name} (${e})`);
      }
    }
    setBusy(false);
    onInstalled();
    if (failed.length) notify(`${n} OK, ${failed.length} échec(s) : ${failed.slice(0, 3).join(", ")}`, "error");
    else notify(`${p.name} ${enable ? "activé" : "désactivé"} (${n} texture(s)). F5 dans le jeu.`);
  };
  const [busy, setBusy] = useState(false);

  // ----- export -----
  const [meta, setMeta] = useState<PackManifest>(() => {
    try {
      return { name: "Mon pack de textures", version: "1.0", ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") };
    } catch {
      return { name: "Mon pack de textures", version: "1.0" };
    }
  });
  const [picked, setPicked] = useState<Set<string>>(() => new Set(textures.map((t) => t.relPath)));
  const [query, setQuery] = useState("");
  const shown = textures.filter((t) => !query || t.relPath.toLowerCase().includes(query.toLowerCase()));
  const total = useMemo(() => textures.filter((t) => picked.has(t.relPath)).reduce((a, t) => a + t.size, 0), [textures, picked]);

  const toggle = (rel: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(rel)) n.delete(rel);
      else n.add(rel);
      return n;
    });

  const doExport = async () => {
    const files = textures.filter((t) => picked.has(t.relPath));
    if (!files.length) return;
    const safe = (meta.name || "pack").replace(/[\\/:*?"<>|]+/g, "_");
    const dest = await saveDialog({ title: tr("Exporter le pack"), defaultPath: `${safe}.zip`, filters: [{ name: tr("Pack de textures"), extensions: ["zip"] }] });
    if (typeof dest !== "string") return;
    setBusy(true);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ author: meta.author, version: meta.version }));
      const preview = await contactSheet(
        files.map((f) => f.path),
        meta.name || "Pack",
      );
      const manifest: PackManifest = {
        ...meta,
        game: "TCG Card Shop Simulator",
        app: `TCG Texture Studio ${__APP_VERSION__}`,
        created: new Date().toISOString(),
        count: files.length,
      };
      const n = await exportPack(
        texturesDir,
        dest,
        files.map((f) => f.relPath),
        manifest,
        preview,
      );
      notify(`Pack créé : ${n} texture(s) dans ${dest.split(/[\\/]/).pop()}.`);
      revealItemInDir(dest).catch(() => {});
      onClose();
    } catch (e) {
      notify(`Export impossible : ${e}`, "error");
    } finally {
      setBusy(false);
    }
  };

  // ----- import -----
  const [zip, setZip] = useState<string | null>(null);
  const [info, setInfo] = useState<PackInfo | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());

  const pickZip = async () => {
    const p = await openDialog({ title: tr("Installer un pack"), filters: [{ name: tr("Pack de textures"), extensions: ["zip", "7z"] }] });
    if (typeof p === "string") loadZip(p);
  };

  useEffect(() => {
    if (initialZip) loadZip(initialZip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialZip]);

  async function loadZip(p: string) {
    setBusy(true);
    try {
      const i = await inspectPack(p, texturesDir);
      setZip(p);
      setInfo(i);
      setChosen(new Set(i.entries.map((e) => e.zipPath)));
      if (!i.entries.length) notify("Cette archive ne contient aucune texture PNG.", "warn");
    } catch (e) {
      notify(String(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const doInstall = async () => {
    if (!zip || !info) return;
    setBusy(true);
    try {
      const all = chosen.size === info.entries.length;
      const done = await installPack(zip, texturesDir, all ? [] : [...chosen]);
      const replaced = info.entries.filter((e) => e.exists && chosen.has(e.zipPath)).length;
      const name = info.manifest?.name || zip.split(/[\\/]/).pop()!.replace(/^\d+_/, "").replace(/\.(zip|7z)$/i, "");
      const old = installed.find((p) => p.name === name);
      if (old?.archive) deleteAppFile(old.archive).catch(() => {});
      const others = installed.filter((p) => p.name !== name);
      const archive = await storePack(zip).catch(() => undefined);
      updateInstalled([
        {
          id: String(Date.now()),
          name,
          author: info.manifest?.author,
          version: info.manifest?.version,
          installed: Date.now(),
          files: done.map((f) => f.replace(/\\/g, "/")),
          archive,
        },
        ...others,
      ]);
      notify(
        `${done.length} texture(s) installée(s)${replaced ? `, ${replaced} remplacée(s) (anciennes versions sauvegardées)` : ""}. Appuie sur F5 dans le jeu.`,
      );
      onInstalled();
      onClose();
    } catch (e) {
      notify(`Installation impossible : ${e}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const m = info?.manifest;
  const replacing = info ? info.entries.filter((e) => e.exists && chosen.has(e.zipPath)).length : 0;

  return (
    <Modal title="Packs de textures" onClose={onClose} wide>
      <div className="pack-tabs">
        <button className={tab === "export" ? "on" : ""} onClick={() => setTab("export")}>
          <Upload size={15} /> Partager mon mod
        </button>
        <button className={tab === "import" ? "on" : ""} onClick={() => setTab("import")}>
          <Download size={15} /> Installer un pack
        </button>
        <button className={tab === "installed" ? "on" : ""} onClick={() => setTab("installed")}>
          <Power size={15} /> Packs installés{installed.length ? ` (${installed.length})` : ""}
        </button>
      </div>

      {tab === "export" && (
        <>
          <div className="pack-form">
            <label>
              Nom du pack
              <input value={meta.name ?? ""} onChange={(e) => setMeta({ ...meta, name: e.target.value })} />
            </label>
            <label>
              Auteur
              <input value={meta.author ?? ""} placeholder="Ton pseudo" onChange={(e) => setMeta({ ...meta, author: e.target.value })} />
            </label>
            <label className="narrow">
              Version
              <input value={meta.version ?? ""} onChange={(e) => setMeta({ ...meta, version: e.target.value })} />
            </label>
            <label className="full">
              Description
              <textarea
                rows={2}
                value={meta.description ?? ""}
                placeholder="Ce que change le pack, crédits…"
                onChange={(e) => setMeta({ ...meta, description: e.target.value })}
              />
            </label>
          </div>
          <div className="row gap-s">
            <input className="search grow" placeholder="Filtrer…" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button onClick={() => setPicked(new Set(textures.map((t) => t.relPath)))}>Tout</button>
            <button onClick={() => setPicked(new Set())}>Aucune</button>
          </div>
          <div className="pack-grid">
            {shown.map((t) => (
              <label key={t.path} className={`pack-item ${picked.has(t.relPath) ? "on" : ""}`} title={t.relPath}>
                <input type="checkbox" checked={picked.has(t.relPath)} onChange={() => toggle(t.relPath)} />
                <Thumb path={t.path} version={t.modified} />
                <span className="ellipsis">{t.name}</span>
              </label>
            ))}
            {!textures.length && <p className="muted small">Le mod ne contient encore aucune texture.</p>}
          </div>
          <div className="modal-actions">
            <span className="muted small">
              {picked.size} texture(s) · {fmtSize(total)} · le pack contient aussi pack.json et une image d'aperçu
            </span>
            <span className="grow" />
            <button onClick={onClose}>Fermer</button>
            <button className="primary" disabled={!picked.size || busy} onClick={doExport}>
              <Upload size={15} /> {busy ? "Création…" : "Exporter le pack…"}
            </button>
          </div>
        </>
      )}

      {tab === "import" && (
        <>
          {!info && (
            <button className="pack-drop" onClick={pickZip} disabled={busy}>
              <PackageOpen size={40} />
              <strong>{busy ? "Lecture du pack…" : "Choisir un pack .zip ou .7z"}</strong>
              <span className="muted small">
                Pack créé avec TCG Texture Studio, ou n'importe quel .zip ou .7z de PNG (dossier objects_textures ou PNG à la racine).
              </span>
            </button>
          )}
          {!info && (
            <div className="modal-actions">
              <button onClick={onClose}>Fermer</button>
            </div>
          )}
          {info && (
            <>
              <div className="pack-head">
                {info.preview ? (
                  <img className="pack-preview" src={`data:image/png;base64,${info.preview}`} alt="" />
                ) : (
                  <div className="pack-preview empty">
                    <PackageOpen size={36} />
                  </div>
                )}
                <div className="grow backup-info">
                  <strong className="pack-name">{m?.name || zip?.split(/[\\/]/).pop()}</strong>
                  <span className="muted small">
                    {[m?.author && `par ${m.author}`, m?.version && `v${m.version}`, m?.app].filter(Boolean).join(" · ") || "Pack sans fiche"}
                  </span>
                  {m?.description && <span className="small">{m.description}</span>}
                  <span className="small">
                    {info.entries.length} texture(s) · <b className="pack-new">{info.entries.filter((e) => !e.exists).length} nouvelle(s)</b> ·{" "}
                    <b className="pack-rep">{info.entries.filter((e) => e.exists).length} remplace(nt) une texture du mod</b>
                  </span>
                </div>
                <button onClick={pickZip} disabled={busy}>
                  Autre pack…
                </button>
              </div>
              <div className="row gap-s">
                <button onClick={() => setChosen(new Set(info.entries.map((e) => e.zipPath)))}>Tout</button>
                <button onClick={() => setChosen(new Set(info.entries.filter((e) => !e.exists).map((e) => e.zipPath)))}>
                  Seulement les nouvelles
                </button>
              </div>
              <div className="pack-list">
                {info.entries.map((e) => (
                  <label key={e.zipPath} className="pack-row">
                    <input
                      type="checkbox"
                      checked={chosen.has(e.zipPath)}
                      onChange={() =>
                        setChosen((s) => {
                          const n = new Set(s);
                          if (n.has(e.zipPath)) n.delete(e.zipPath);
                          else n.add(e.zipPath);
                          return n;
                        })
                      }
                    />
                    <span className="grow ellipsis">{e.relPath}</span>
                    <span className="muted small">{fmtSize(e.size)}</span>
                    <span className={`pack-badge ${e.exists ? "rep" : "new"}`}>{e.exists ? "Remplace" : "Nouvelle"}</span>
                  </label>
                ))}
              </div>
              <div className="modal-actions">
                <span className="muted small">
                  {replacing > 0 ? `${replacing} texture(s) du mod seront remplacées (copie de sauvegarde avant).` : "Rien ne sera écrasé."}
                </span>
                <span className="grow" />
                <button onClick={onClose}>Fermer</button>
                <button className="primary" disabled={!chosen.size || busy} onClick={doInstall}>
                  <Download size={15} /> Installer ({chosen.size})
                </button>
              </div>
            </>
          )}
        </>
      )}
      {tab === "installed" && (
        <>
          <p className="muted small">
            Les packs installés depuis l'appli sont retenus ici. Désactiver un pack met toutes ses textures en pause (fichiers
            <code>.png.off</code>) : le jeu reprend les originaux, et tu peux le réactiver quand tu veux.
          </p>
          <div className="pack-list installed-packs">
            {installed.map((p, i) => {
              const st = packState(p, allTextures);
              const conflicts = packConflicts(p, installed);
              const state = !st.files.length ? "missing" : st.off === 0 ? "on" : st.on === 0 ? "off" : "partial";
              return (
                <div key={p.id} className={`pack-row installed ${state}`}>
                  <span className={`pack-dot ${state}`} />
                  <span className="grow backup-info">
                    <strong>{p.name}</strong>
                    <span className="muted small">
                      {[p.author && `par ${p.author}`, p.version && `v${p.version}`, new Date(p.installed).toLocaleDateString("fr-FR")]
                        .filter(Boolean)
                        .join(" · ")}
                      {" · "}
                      {st.on} active(s){st.off ? `, ${st.off} désactivée(s)` : ""}
                      {st.missing ? `, ${st.missing} absente(s) du mod` : ""}
                    </span>
                    {conflicts.length > 0 && (
                      <span className="small pack-conflict">
                        ⚠ En commun avec {conflicts.map((c) => `${c.name} (${c.count})`).join(", ")}
                        {conflicts.some((c) => c.above)
                          ? ` · ${conflicts.filter((c) => c.above).map((c) => c.name).join(", ")} l'emporte`
                          : " · ce pack l'emporte"}
                      </span>
                    )}
                    <span className="muted tiny">Priorité {i + 1}</span>
                  </span>
                  {p.archive && conflicts.some((c) => c.above) && (
                    <button disabled={busy} onClick={() => prioritize(p)} title="Réinstaller ce pack par-dessus les autres : ses versions des textures en commun gagnent.">
                      Mettre en priorité
                    </button>
                  )}
                  {state !== "on" && st.files.length > 0 && (
                    <button disabled={busy} onClick={() => setPackEnabled(p, true)}>
                      Activer
                    </button>
                  )}
                  {state !== "off" && st.files.length > 0 && (
                    <button disabled={busy} onClick={() => setPackEnabled(p, false)}>
                      Désactiver
                    </button>
                  )}
                  <button
                    className="icon"
                    title="Oublier ce pack (les fichiers restent dans le mod)"
                    onClick={() => {
                      if (p.archive) deleteAppFile(p.archive).catch(() => {});
                      updateInstalled(installed.filter((x) => x.id !== p.id));
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })}
            {!installed.length && (
              <p className="muted small" style={{ padding: 12 }}>
                Aucun pack installé depuis l'appli pour l'instant. Onglet « Installer un pack » ou glisse un .zip dans la fenêtre.
              </p>
            )}
          </div>
          <div className="modal-actions">
            <span className="grow" />
            <button onClick={onClose}>Fermer</button>
          </div>
        </>
      )}
    </Modal>
  );
}
