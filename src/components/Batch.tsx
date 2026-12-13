import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { tr } from "../lib/i18n";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { Clapperboard, FileOutput, FolderOpen, Gamepad2, Layers, Package, Palette, PenLine, Play, Power } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  fileUrl,
  joinPath,
  listGameTextures,
  readFile,
  convertImage,
  renameTexture,
  thumbnail,
  toggleTexture,
  writeTexture,
  type GameTexture,
  type TextureEntry,
} from "../lib/api";
import { adjustmentFilter, bytesToImage, EditorDocument, type Adjustments } from "../lib/editor";
import { describeStep, runMacro, type Macro, type MacroContext } from "../lib/macros";
import { EXPORT_FORMATS } from "../lib/formats";
import { Modal } from "./Dialogs";
import { Thumb } from "./TextureBrowser";

export interface BatchSettings extends Adjustments {
  /** Teinter : couleur appliquée en mode « couleur » (garde les ombres et lumières). */
  tint: string;
  tintAmount: number;
}
const NEUTRAL_BATCH: BatchSettings = { brightness: 100, contrast: 100, saturation: 100, hue: 0, tint: "#ff3b3b", tintAmount: 0 };

interface Item {
  key: string;
  name: string;
  path: string;
  /** Chemin d'écriture dans le mod. */
  dest: string;
  exists: boolean;
  /** Chemin relatif sans extension (sous-dossiers gardés à l'export). */
  rel: string;
  disabled?: boolean;
}

type Mode = "color" | "export" | "rename" | "state" | "macro";

interface ExportOpts {
  format: string;
  /** Plus grand côté en pixels (0 = taille d'origine). */
  maxSide: number;
  keepTree: boolean;
  withColors: boolean;
  folder: string;
}

interface RenameOpts {
  prefix: string;
  suffix: string;
  find: string;
  replace: string;
  caseMode: "keep" | "lower" | "upper";
}

const OPTS_KEY = "ttsu.batch";

/** Nouveau nom d'une texture d'après les règles de renommage. */
export function renamed(name: string, r: RenameOpts) {
  let n = r.find ? name.split(r.find).join(r.replace) : name;
  n = `${r.prefix}${n}${r.suffix}`;
  if (r.caseMode === "lower") n = n.toLowerCase();
  else if (r.caseMode === "upper") n = n.toUpperCase();
  return n.replace(/[\\/:*?"<>|]+/g, "_").trim();
}

async function canvasPng(c: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
  if (!blob) throw new Error("encodage PNG");
  return new Uint8Array(await blob.arrayBuffer());
}

function scaled(src: CanvasImageSource & { width: number; height: number }, maxSide: number) {
  const k = maxSide > 0 ? Math.min(1, maxSide / Math.max(src.width, src.height)) : 1;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(src.width * k));
  c.height = Math.max(1, Math.round(src.height * k));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Applique les réglages à une image et renvoie un canvas. */
export function processImage(src: CanvasImageSource & { width: number; height: number }, s: BatchSettings) {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext("2d")!;
  g.filter = adjustmentFilter(s);
  g.drawImage(src, 0, 0);
  g.filter = "none";
  if (s.tintAmount > 0) {
    // Couche de couleur en mode « color », limitée aux pixels opaques de l'image.
    const t = document.createElement("canvas");
    t.width = c.width;
    t.height = c.height;
    const tg = t.getContext("2d")!;
    tg.drawImage(c, 0, 0);
    tg.globalCompositeOperation = "color";
    tg.globalAlpha = s.tintAmount / 100;
    tg.fillStyle = s.tint;
    tg.fillRect(0, 0, t.width, t.height);
    tg.globalAlpha = 1;
    tg.globalCompositeOperation = "destination-in";
    tg.drawImage(c, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(t, 0, 0);
  }
  return c;
}

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((ok, ko) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = ko;
    i.src = src;
  });
}

function PreviewPair({ path, s }: { path: string; s: BatchSettings }) {
  const before = useRef<HTMLCanvasElement>(null);
  const after = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let live = true;
    thumbnail(path, 256)
      .catch(() => path)
      .then((p) => loadImg(fileUrl(p)))
      .then((i) => live && setImg(i))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [path]);
  useEffect(() => {
    if (!img) return;
    for (const [ref, out] of [
      [before, img],
      [after, processImage(img, s)],
    ] as const) {
      const c = ref.current;
      if (!c) continue;
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(out, 0, 0);
    }
  }, [img, s]);
  return (
    <div className="batch-pair">
      <canvas ref={before} className="checker" />
      <canvas ref={after} className="checker" />
    </div>
  );
}

const SLIDERS: { key: keyof Adjustments; label: string; min: number; max: number; unit: string }[] = [
  { key: "hue", label: "Teinte", min: -180, max: 180, unit: "°" },
  { key: "saturation", label: "Saturation", min: 0, max: 300, unit: " %" },
  { key: "brightness", label: "Luminosité", min: 0, max: 200, unit: " %" },
  { key: "contrast", label: "Contraste", min: 0, max: 200, unit: " %" },
];

/** Applique les mêmes réglages de couleur à plusieurs textures et les écrit dans le mod. */
export function BatchDialog({
  texturesDir,
  textures,
  gameRoot,
  onDone,
  onClose,
  notify,
  macros = [],
  macroCtx,
}: {
  texturesDir: string;
  textures: TextureEntry[];
  gameRoot: string | null;
  macros?: Macro[];
  macroCtx?: MacroContext;
  onDone: () => void;
  onClose: () => void;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
}) {
  const [source, setSource] = useState<"mod" | "game">("mod");
  const [game, setGame] = useState<GameTexture[]>([]);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [s, setS] = useState<BatchSettings>(NEUTRAL_BATCH);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const cancel = useRef(false);
  const [mode, setMode] = useState<Mode>("color");
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(OPTS_KEY) ?? "{}");
    } catch {
      return {};
    }
  }, []);
  const [ex, setEx] = useState<ExportOpts>({ format: "png", maxSide: 0, keepTree: true, withColors: false, folder: "", ...saved.ex });
  const [rn, setRn] = useState<RenameOpts>({ prefix: "", suffix: "", find: "", replace: "", caseMode: "keep", ...saved.rn });
  useEffect(() => localStorage.setItem(OPTS_KEY, JSON.stringify({ ex, rn })), [ex, rn]);
  const modOnly = mode === "rename" || mode === "state";
  useEffect(() => {
    if (modOnly && source === "game") {
      setSource("mod");
      setPicked(new Set());
    }
  }, [modOnly, source]);

  useEffect(() => {
    if (source !== "game" || game.length || !gameRoot) return;
    listGameTextures(gameRoot)
      .then(setGame)
      .catch((e) => notify(`Textures du jeu indisponibles : ${e}`, "error"));
  }, [source, game.length, gameRoot, notify]);

  const modByName = useMemo(() => new Map(textures.map((t) => [t.name.toLowerCase(), t])), [textures]);
  const items: Item[] = useMemo(
    () =>
      source === "mod"
        ? textures.map((t) => ({
            key: t.path,
            name: t.name,
            path: t.path,
            dest: t.path,
            exists: true,
            rel: t.relPath.replace(/\.png(\.off)?$/i, ""),
            disabled: t.disabled,
          }))
        : game.map((g) => {
            const m = modByName.get(g.name.toLowerCase());
            return {
              key: g.path,
              name: g.name,
              path: g.path,
              dest: m ? m.path : joinPath(texturesDir, `${g.name}.png`),
              exists: !!m,
              rel: g.name,
            };
          }),
    [source, textures, game, modByName, texturesDir],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => !q || q.split(/\s+/).every((w) => i.name.toLowerCase().includes(w))).slice(0, 400);
  }, [items, query]);
  const chosen = items.filter((i) => picked.has(i.key));
  const neutral = s.hue === 0 && s.saturation === 100 && s.brightness === 100 && s.contrast === 100 && s.tintAmount === 0;

  const toggle = (k: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const runBatch = async () => {
    cancel.current = false;
    setProgress({ done: 0, total: chosen.length });
    const failed: string[] = [];
    let done = 0;
    for (const it of chosen) {
      if (cancel.current) break;
      try {
        const img = await bytesToImage(await readFile(it.path));
        const out = processImage(img, s);
        img.close?.();
        const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, "image/png"));
        if (!blob) throw new Error("encodage PNG");
        await writeTexture(it.dest, new Uint8Array(await blob.arrayBuffer()), true);
      } catch (e) {
        failed.push(`${it.name} (${e})`);
      }
      done++;
      setProgress({ done, total: chosen.length });
    }
    setProgress(null);
    onDone();
    if (failed.length)
      notify(`${done - failed.length} texture(s) traitées, ${failed.length} échec(s) : ${failed.slice(0, 3).join(", ")}`, "error");
    else {
      notify(
        `${done} texture(s) écrites dans le mod${cancel.current ? " (arrêté)" : ""}. Les versions remplacées sont dans les sauvegardes. F5 dans le jeu.`,
      );
      onClose();
    }
  };

  const replacing = chosen.filter((c) => c.exists).length;

  // ----- macro en lot -----
  const [macroId, setMacroId] = useState<string>(() => macros[0]?.id ?? "");
  const macro = macros.find((m) => m.id === macroId) ?? null;
  const runMacroBatch = async () => {
    if (!macro || !macroCtx) return;
    cancel.current = false;
    setProgress({ done: 0, total: chosen.length });
    const failed: string[] = [];
    let done = 0;
    for (const it of chosen) {
      if (cancel.current) break;
      try {
        const img = await bytesToImage(await readFile(it.path));
        const d = EditorDocument.fromImage(img, it.name);
        img.close?.();
        await runMacro(d, macro, macroCtx);
        await writeTexture(it.dest, await d.toPng(), true);
      } catch (e) {
        failed.push(`${it.name} (${e instanceof Error ? e.message : e})`);
      }
      done++;
      setProgress({ done, total: chosen.length });
    }
    setProgress(null);
    onDone();
    if (failed.length)
      notify(`${done - failed.length} texture(s) traitées, ${failed.length} échec(s) : ${failed.slice(0, 3).join(", ")}`, "error");
    else {
      notify(`${done} texture(s) écrites dans le mod${cancel.current ? " (arrêté)" : ""}. Les versions remplacées sont dans les sauvegardes. F5 dans le jeu.`);
      onClose();
    }
  };

  // ----- export en lot -----
  const pickFolder = async () => {
    const d = await openDialog({ directory: true, title: tr("Dossier d'export") });
    if (typeof d === "string") setEx({ ...ex, folder: d });
  };
  const runExport = async () => {
    if (!ex.folder) return pickFolder();
    cancel.current = false;
    setProgress({ done: 0, total: chosen.length });
    const failed: string[] = [];
    let done = 0;
    for (const it of chosen) {
      if (cancel.current) break;
      try {
        const img = await bytesToImage(await readFile(it.path));
        const src = ex.withColors ? processImage(img, s) : img;
        const out = scaled(src, ex.maxSide);
        img.close?.();
        const png = await canvasPng(out);
        const bytes = ex.format === "png" ? png : await convertImage(png, ex.format);
        const rel = ex.keepTree ? it.rel : it.name;
        await writeTexture(joinPath(ex.folder, ...`${rel}.${ex.format}`.split("/")), bytes, false);
      } catch (e) {
        failed.push(`${it.name} (${e})`);
      }
      done++;
      setProgress({ done, total: chosen.length });
    }
    setProgress(null);
    if (failed.length) notify(`${done - failed.length} exportée(s), ${failed.length} échec(s) : ${failed.slice(0, 3).join(", ")}`, "error");
    else {
      notify(`${done} texture(s) exportées en ${ex.format.toUpperCase()}${cancel.current ? " (arrêté)" : ""}.`);
      revealItemInDir(ex.folder).catch(() => {});
    }
  };

  // ----- renommage en lot -----
  const plan = useMemo(() => {
    if (mode !== "rename") return [];
    const taken = new Map<string, number>();
    textures.forEach((t) => {
      const dir = t.relPath.includes("/") ? t.relPath.slice(0, t.relPath.lastIndexOf("/") + 1) : "";
      taken.set((dir + t.name).toLowerCase(), (taken.get((dir + t.name).toLowerCase()) ?? 0) + 1);
    });
    const rows = chosen.map((c) => {
      const dir = c.rel.includes("/") ? c.rel.slice(0, c.rel.lastIndexOf("/") + 1) : "";
      const next = renamed(c.name, rn);
      return { it: c, next, key: (dir + next).toLowerCase(), self: (dir + c.name).toLowerCase() };
    });
    const target = new Map<string, number>();
    rows.forEach((r) => target.set(r.key, (target.get(r.key) ?? 0) + 1));
    return rows.map((r) => {
      const changed = r.next !== r.it.name;
      const clash = changed && (!r.next || (target.get(r.key) ?? 0) > 1 || (r.key !== r.self && (taken.get(r.key) ?? 0) > 0));
      return { ...r, changed, clash };
    });
  }, [mode, chosen, rn, textures]);
  const renamable = plan.filter((p) => p.changed && !p.clash);
  const runRename = async () => {
    cancel.current = false;
    setProgress({ done: 0, total: renamable.length });
    const failed: string[] = [];
    let done = 0;
    for (const p of renamable) {
      if (cancel.current) break;
      try {
        await renameTexture(texturesDir, p.it.path, p.next);
      } catch (e) {
        failed.push(`${p.it.name} (${e})`);
      }
      done++;
      setProgress({ done, total: renamable.length });
    }
    setProgress(null);
    setPicked(new Set());
    onDone();
    if (failed.length) notify(`${done - failed.length} renommée(s), ${failed.length} échec(s) : ${failed.slice(0, 3).join(", ")}`, "error");
    else notify(`${done} texture(s) renommée(s). Lance « Vérifier le mod » pour voir si le jeu reconnaît les nouveaux noms.`);
  };

  // ----- activer / désactiver en lot -----
  const runState = async (enable: boolean) => {
    const list = chosen.filter((c) => !!c.disabled === enable);
    cancel.current = false;
    setProgress({ done: 0, total: list.length });
    const failed: string[] = [];
    let done = 0;
    for (const it of list) {
      if (cancel.current) break;
      try {
        await toggleTexture(texturesDir, it.path, enable);
      } catch (e) {
        failed.push(`${it.name} (${e})`);
      }
      done++;
      setProgress({ done, total: list.length });
    }
    setProgress(null);
    setPicked(new Set());
    onDone();
    if (failed.length) notify(`${done - failed.length} OK, ${failed.length} échec(s) : ${failed.slice(0, 3).join(", ")}`, "error");
    else notify(`${done} texture(s) ${enable ? "réactivée(s)" : "désactivée(s)"}. F5 dans le jeu.`);
  };
  const offChosen = chosen.filter((c) => c.disabled).length;

  return (
    <Modal title="Traitement par lot" onClose={progress ? undefined : onClose} wide>
      <div className="batch">
        <div className="batch-left">
          <div className="pack-tabs">
            <button className={source === "mod" ? "on" : ""} onClick={() => (setSource("mod"), setPicked(new Set()))}>
              <Package size={14} /> Textures du mod
            </button>
            <button
              className={source === "game" ? "on" : ""}
              onClick={() => (setSource("game"), setPicked(new Set()))}
              disabled={!gameRoot || modOnly}
              title={modOnly ? "Renommer et ON/OFF ne concernent que les textures du mod." : undefined}
            >
              <Gamepad2 size={14} /> Originaux du jeu
            </button>
          </div>
          <div className="row gap-s">
            <input
              className="search grow"
              placeholder={source === "mod" ? "Filtrer…" : "Ex. : CardBorder, CardBG_Fire…"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button onClick={() => setPicked((p) => new Set([...p, ...shown.map((i) => i.key)]))} title="Cocher tout ce qui est affiché">
              Tout
            </button>
            <button onClick={() => setPicked(new Set())}>Aucune</button>
          </div>
          <div className="batch-list">
            {shown.map((i) => (
              <label key={i.key} className={`batch-item ${picked.has(i.key) ? "on" : ""}`} title={i.path}>
                <input type="checkbox" checked={picked.has(i.key)} onChange={() => toggle(i.key)} />
                <span className="small-thumb">
                  <Thumb path={i.path} />
                </span>
                <span className="grow ellipsis">{i.name}</span>
                {source === "game" && i.exists && <span className="pack-badge rep">dans le mod</span>}
                {i.disabled && <span className="off-badge inline">OFF</span>}
              </label>
            ))}
            {!shown.length && (
              <p className="muted small" style={{ padding: 12 }}>
                {source === "game" && !game.length ? "Chargement des textures du jeu…" : "Aucune texture."}
              </p>
            )}
          </div>
          <span className="muted small">
            {chosen.length} choisie(s)
            {items.length > shown.length ? ` · ${shown.length} affichées sur ${items.length}, affine la recherche` : ""}
          </span>
        </div>

        <div className="batch-right">
          <div className="pack-tabs batch-modes">
            <button className={mode === "color" ? "on" : ""} onClick={() => setMode("color")}>
              <Palette size={14} /> Couleurs
            </button>
            <button className={mode === "export" ? "on" : ""} onClick={() => setMode("export")}>
              <FileOutput size={14} /> Exporter
            </button>
            <button className={mode === "rename" ? "on" : ""} onClick={() => setMode("rename")}>
              <PenLine size={14} /> Renommer
            </button>
            <button className={mode === "state" ? "on" : ""} onClick={() => setMode("state")}>
              <Power size={14} /> ON / OFF
            </button>
            <button className={mode === "macro" ? "on" : ""} onClick={() => setMode("macro")}>
              <Clapperboard size={14} /> Macro
            </button>
          </div>
          {mode === "macro" && (
            <div className="batch-form">
              {macros.length ? (
                <>
                  <label className="field">
                    <span>Macro à appliquer</span>
                    <select value={macroId} onChange={(e) => setMacroId(e.target.value)} data-no-i18n>
                      {macros.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {macro && (
                    <ol className="macro-preview">
                      {macro.steps.map((st, i) => (
                        <li key={i}>{describeStep(st)}</li>
                      ))}
                    </ol>
                  )}
                  <p className="muted small">Chaque texture cochée est ouverte, la macro est rejouée, puis le résultat est écrit dans le mod.</p>
                </>
              ) : (
                <p className="muted">Aucune macro. Outils › Enregistrer une macro pour en créer une.</p>
              )}
            </div>
          )}
          {mode === "export" && (
            <div className="batch-form">
              <label className="field">
                <span>Format</span>
                <select value={ex.format} onChange={(e) => setEx({ ...ex, format: e.target.value })}>
                  {EXPORT_FORMATS.map((f) => (
                    <option key={f.ext} value={f.ext}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Taille</span>
                <select value={ex.maxSide} onChange={(e) => setEx({ ...ex, maxSide: Number(e.target.value) })}>
                  <option value={0}>Taille d'origine</option>
                  {[2048, 1024, 512, 256, 128].map((n) => (
                    <option key={n} value={n}>
                      {n} px au plus grand côté
                    </option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input type="checkbox" checked={ex.keepTree} onChange={(e) => setEx({ ...ex, keepTree: e.target.checked })} /> Garder les
                sous-dossiers
              </label>
              <label className="check">
                <input type="checkbox" checked={ex.withColors} onChange={(e) => setEx({ ...ex, withColors: e.target.checked })} /> Appliquer
                les réglages de l'onglet Couleurs
              </label>
              <div className="row gap-s">
                <button onClick={pickFolder}>
                  <FolderOpen size={14} /> Dossier…
                </button>
                <span className="muted small ellipsis grow" title={ex.folder}>
                  {ex.folder || "Aucun dossier choisi"}
                </span>
              </div>
              <p className="muted tiny">
                Copies hors du mod : pour un aperçu, un site, une miniature Nexus ou un autre logiciel. Les fichiers du mod ne changent pas.
              </p>
            </div>
          )}
          {mode === "rename" && (
            <div className="batch-form">
              <div className="row gap-s">
                <label className="field grow">
                  <span>Préfixe</span>
                  <input value={rn.prefix} onChange={(e) => setRn({ ...rn, prefix: e.target.value })} />
                </label>
                <label className="field grow">
                  <span>Suffixe</span>
                  <input value={rn.suffix} onChange={(e) => setRn({ ...rn, suffix: e.target.value })} />
                </label>
              </div>
              <div className="row gap-s">
                <label className="field grow">
                  <span>Chercher</span>
                  <input value={rn.find} onChange={(e) => setRn({ ...rn, find: e.target.value })} />
                </label>
                <label className="field grow">
                  <span>Remplacer par</span>
                  <input value={rn.replace} onChange={(e) => setRn({ ...rn, replace: e.target.value })} />
                </label>
              </div>
              <label className="field">
                <span>Casse</span>
                <select value={rn.caseMode} onChange={(e) => setRn({ ...rn, caseMode: e.target.value as RenameOpts["caseMode"] })}>
                  <option value="keep">Garder</option>
                  <option value="lower">tout en minuscules</option>
                  <option value="upper">TOUT EN MAJUSCULES</option>
                </select>
              </label>
              <p className="muted tiny">
                Le mod remplace une texture du jeu qui porte exactement le même nom : renomme surtout pour corriger des noms, puis vérifie
                le mod.
              </p>
              <div className="rename-plan">
                {plan.slice(0, 200).map((p) => (
                  <div key={p.it.key} className={`rename-row ${p.clash ? "clash" : p.changed ? "changed" : ""}`}>
                    <span className="ellipsis">{p.it.name}</span>
                    <span>→</span>
                    <span className="ellipsis">{p.next || "(vide)"}</span>
                    {p.clash && <span className="pack-badge rep">conflit</span>}
                  </div>
                ))}
                {!plan.length && <span className="muted small">Coche des textures à gauche.</span>}
              </div>
            </div>
          )}
          {mode === "state" && (
            <div className="batch-form">
              <p className="muted small">
                Une texture désactivée reste dans le dossier (renommée en <code>.png.off</code>) mais le jeu l'ignore et affiche l'original.
                Pratique pour tester ou garder plusieurs versions.
              </p>
              <span className="small">
                {chosen.length - offChosen} active(s), {offChosen} désactivée(s) dans la sélection.
              </span>
            </div>
          )}
          {mode === "color" &&
            SLIDERS.map((sl) => (
              <label key={sl.key} className="batch-slider">
                <span>
                  {sl.label}
                  <b>
                    {s[sl.key]}
                    {sl.unit}
                  </b>
                </span>
                <input
                  type="range"
                  min={sl.min}
                  max={sl.max}
                  value={s[sl.key]}
                  onChange={(e) => setS({ ...s, [sl.key]: Number(e.target.value) })}
                  onDoubleClick={() => setS({ ...s, [sl.key]: NEUTRAL_BATCH[sl.key] })}
                />
              </label>
            ))}
          {mode === "color" && (
            <>
              <label className="batch-slider">
                <span>
                  Teinter
                  <b>{s.tintAmount} %</b>
                </span>
                <span className="row gap-s">
                  <input type="color" value={s.tint} onChange={(e) => setS({ ...s, tint: e.target.value })} />
                  <input
                    className="grow"
                    type="range"
                    min={0}
                    max={100}
                    value={s.tintAmount}
                    onChange={(e) => setS({ ...s, tintAmount: Number(e.target.value) })}
                  />
                </span>
              </label>
              <button onClick={() => setS(NEUTRAL_BATCH)} disabled={neutral}>
                Réinitialiser
              </button>
              <div className="batch-previews">
                <span className="muted tiny">Aperçu : avant / après</span>
                {chosen.slice(0, 3).map((c) => (
                  <PreviewPair key={c.key} path={c.path} s={s} />
                ))}
                {!chosen.length && (
                  <div className="batch-empty muted small">
                    <Layers size={26} />
                    Coche des textures pour voir l'aperçu.
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="modal-actions">
        {progress ? (
          <>
            <div className="batch-progress grow">
              <div style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
              <span>
                {progress.done} / {progress.total}
              </span>
            </div>
            <button onClick={() => (cancel.current = true)}>Arrêter</button>
          </>
        ) : (
          <>
            {(mode === "color" || mode === "macro") && (
              <span className="muted small">
                {source === "game"
                  ? `Les originaux modifiés sont écrits dans le mod${replacing ? `, ${replacing} remplacent une texture existante (sauvegardée)` : ""}.`
                  : "Les textures du mod sont remplacées (l'ancienne version va dans les sauvegardes)."}
              </span>
            )}
            <span className="grow" />
            <button onClick={onClose}>Fermer</button>
            {mode === "macro" && (
              <button className="primary" disabled={!chosen.length || !macro?.steps.length} onClick={runMacroBatch}>
                <Play size={14} /> Appliquer à {chosen.length} texture(s)
              </button>
            )}
            {mode === "color" && (
              <button className="primary" disabled={!chosen.length || neutral} onClick={runBatch}>
                <Play size={14} /> Appliquer à {chosen.length} texture(s)
              </button>
            )}
            {mode === "export" && (
              <button className="primary" disabled={!chosen.length} onClick={runExport}>
                <FileOutput size={14} /> {ex.folder ? `Exporter ${chosen.length} texture(s)` : "Choisir le dossier…"}
              </button>
            )}
            {mode === "rename" && (
              <button className="primary" disabled={!renamable.length} onClick={runRename}>
                <PenLine size={14} /> Renommer {renamable.length} texture(s)
              </button>
            )}
            {mode === "state" && (
              <>
                <button disabled={!offChosen} onClick={() => runState(true)}>
                  <Power size={14} /> Réactiver {offChosen}
                </button>
                <button className="primary" disabled={chosen.length === offChosen} onClick={() => runState(false)}>
                  <Power size={14} /> Désactiver {chosen.length - offChosen}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
