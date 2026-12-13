import { Gamepad2, Layers, Package, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  fileUrl,
  joinPath,
  listGameTextures,
  readFile,
  thumbnail,
  writeTexture,
  type GameTexture,
  type TextureEntry,
} from "../lib/api";
import { adjustmentFilter, bytesToImage, type Adjustments } from "../lib/editor";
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
}: {
  texturesDir: string;
  textures: TextureEntry[];
  gameRoot: string | null;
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
        ? textures.map((t) => ({ key: t.path, name: t.name, path: t.path, dest: t.path, exists: true }))
        : game.map((g) => {
            const m = modByName.get(g.name.toLowerCase());
            return { key: g.path, name: g.name, path: g.path, dest: m ? m.path : joinPath(texturesDir, `${g.name}.png`), exists: !!m };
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
    if (failed.length) notify(`${done - failed.length} texture(s) traitées, ${failed.length} échec(s) : ${failed.slice(0, 3).join(", ")}`, "error");
    else {
      notify(
        `${done} texture(s) écrites dans le mod${cancel.current ? " (arrêté)" : ""}. Les versions remplacées sont dans les sauvegardes. F5 dans le jeu.`,
      );
      onClose();
    }
  };

  const replacing = chosen.filter((c) => c.exists).length;

  return (
    <Modal title="Traitement par lot" onClose={progress ? undefined : onClose} wide>
      <div className="batch">
        <div className="batch-left">
          <div className="pack-tabs">
            <button className={source === "mod" ? "on" : ""} onClick={() => (setSource("mod"), setPicked(new Set()))}>
              <Package size={14} /> Textures du mod
            </button>
            <button className={source === "game" ? "on" : ""} onClick={() => (setSource("game"), setPicked(new Set()))} disabled={!gameRoot}>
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
              </label>
            ))}
            {!shown.length && (
              <p className="muted small" style={{ padding: 12 }}>
                {source === "game" && !game.length ? "Chargement des textures du jeu…" : "Aucune texture."}
              </p>
            )}
          </div>
          <span className="muted small">
            {chosen.length} choisie(s){items.length > shown.length ? ` · ${shown.length} affichées sur ${items.length}, affine la recherche` : ""}
          </span>
        </div>

        <div className="batch-right">
          {SLIDERS.map((sl) => (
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
            <span className="muted small">
              {source === "game"
                ? `Les originaux modifiés sont écrits dans le mod${replacing ? `, ${replacing} remplacent une texture existante (sauvegardée)` : ""}.`
                : "Les textures du mod sont remplacées (l'ancienne version va dans les sauvegardes)."}
            </span>
            <span className="grow" />
            <button onClick={onClose}>Fermer</button>
            <button className="primary" disabled={!chosen.length || neutral} onClick={runBatch}>
              <Play size={14} /> Appliquer à {chosen.length} texture(s)
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
