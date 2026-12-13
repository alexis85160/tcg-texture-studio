import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { tr } from "../lib/i18n";
import {
  Copy,
  Crosshair,
  Download,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Layers,
  PaintBucket,
  RotateCcw,
  RotateCw,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { readFile, writeTexture } from "../lib/api";
import type { EditorDocument, Rect } from "../lib/editor";
import { faceAt, faceRect, orientationText, sharpnessText, TEMPLATE_COLORS, UP_ARROW, type UvFace } from "../lib/faces";
import { flattenLoaded, IMAGE_EXT, loadImage } from "../lib/formats";

type Img = CanvasImageSource & { width: number; height: number };

interface Props {
  doc: EditorDocument;
  uv: { layout: { faces: UvFace[] }; flipY: boolean } | null;
  active: string | null;
  onPick: (name: string | null) => void;
  onFocus: (r: Rect) => void;
  color: string;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
}

interface Stats {
  transparent: number;
  semi: number;
  used: number;
  hidden: number;
  colors: string[];
}

/** Version du document, mise à jour sans excès quand on peint. */
function useDocVersion(doc: EditorDocument, delay = 350) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let t = 0;
    const off = doc.subscribe(() => {
      clearTimeout(t);
      t = window.setTimeout(() => setV((n) => n + 1), delay);
    });
    return () => {
      off();
      clearTimeout(t);
    };
  }, [doc, delay]);
  return v;
}

/** Tourne (sens horaire) et retourne une image pour qu'elle apparaisse droite sur la face. */
function orient(img: Img, up: number, mirrored: boolean): Img {
  const swap = up === 90 || up === 270;
  const c = document.createElement("canvas");
  c.width = swap ? img.height : img.width;
  c.height = swap ? img.width : img.height;
  const g = c.getContext("2d")!;
  g.translate(c.width / 2, c.height / 2);
  g.rotate((up * Math.PI) / 180);
  if (mirrored) g.scale(-1, 1);
  g.drawImage(img, -img.width / 2, -img.height / 2);
  return c;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Panneau « Faces » : comprendre la texture et modifier une face précise. */
export function FacesPanel({ doc, uv, active, onPick, onFocus, color, notify }: Props) {
  const version = useDocVersion(doc);
  const faces = useMemo(() => uv?.layout.faces ?? [], [uv]);
  const flipY = uv?.flipY ?? true;
  const W = doc.width;
  const H = doc.height;
  const rects = useMemo(() => faces.map((f) => faceRect(f, W, H, flipY)), [faces, W, H, flipY]);
  const idx = faces.findIndex((f) => f.name === active);
  const face = idx >= 0 ? faces[idx] : null;
  const rect = idx >= 0 ? rects[idx] : null;
  const mini = useRef<HTMLCanvasElement>(null);
  const big = useRef<HTMLCanvasElement>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [copyTo, setCopyTo] = useState("");
  const [autoOrient, setAutoOrient] = useState(true);

  // Carte de la texture + statistiques + vignettes des faces.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const flat = doc.flatten();
      // Statistiques sur une version réduite (rapide même en 4096 px).
      const S = 128;
      const sc = document.createElement("canvas");
      sc.width = sc.height = S;
      const sg = sc.getContext("2d", { willReadFrequently: true })!;
      sg.drawImage(flat, 0, 0, S, S);
      const px = sg.getImageData(0, 0, S, S).data;
      const inFace = new Uint8Array(S * S);
      for (const f of faces) {
        const r = faceRect(f, S, S, flipY);
        for (let y = r.y; y < Math.min(S, r.y + r.h); y++) for (let x = r.x; x < Math.min(S, r.x + r.w); x++) inFace[y * S + x] = 1;
      }
      let transparent = 0, semi = 0, used = 0, hidden = 0;
      const buckets = new Map<string, number>();
      for (let i = 0; i < S * S; i++) {
        const a = px[i * 4 + 3];
        if (a < 8) transparent++;
        else if (a < 247) semi++;
        if (inFace[i]) used++;
        else if (faces.length && a >= 8) hidden++;
        if (a >= 8) {
          const k = `${px[i * 4] >> 5},${px[i * 4 + 1] >> 5},${px[i * 4 + 2] >> 5}`;
          buckets.set(k, (buckets.get(k) ?? 0) + 1);
        }
      }
      const colors = [...buckets.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([k]) => {
          const [r, g, b] = k.split(",").map((n) => (Number(n) << 5) + 16);
          return `rgb(${r},${g},${b})`;
        });
      const n = S * S;
      setStats({ transparent: transparent / n, semi: semi / n, used: used / n, hidden: hidden / n, colors });

      // Carte : texture + zones colorées.
      const m = mini.current;
      if (m) {
        const k = Math.min(1, 260 / Math.max(W, H));
        m.width = Math.max(1, Math.round(W * k));
        m.height = Math.max(1, Math.round(H * k));
        const g = m.getContext("2d")!;
        g.clearRect(0, 0, m.width, m.height);
        g.drawImage(flat, 0, 0, m.width, m.height);
        rects.forEach((r, i) => {
          const col = TEMPLATE_COLORS[i % TEMPLATE_COLORS.length];
          const on = faces[i].name === active;
          g.fillStyle = col + (on ? "66" : active ? "14" : "30");
          g.fillRect(r.x * k, r.y * k, r.w * k, r.h * k);
          g.strokeStyle = on ? "#ffffff" : col;
          g.lineWidth = on ? 2 : 1;
          g.strokeRect(r.x * k + 0.5, r.y * k + 0.5, r.w * k - 1, r.h * k - 1);
        });
      }
      // Vignettes.
      setThumbs(
        rects.map((r) => {
          const t = document.createElement("canvas");
          const k = 44 / Math.max(r.w, r.h);
          t.width = Math.max(1, Math.round(r.w * k));
          t.height = Math.max(1, Math.round(r.h * k));
          t.getContext("2d")!.drawImage(flat, r.x, r.y, r.w, r.h, 0, 0, t.width, t.height);
          return t.toDataURL();
        }),
      );
      // Grande vignette de la face active.
      const b = big.current;
      if (b && rect) {
        const k = Math.min(240 / rect.w, 170 / rect.h);
        b.width = Math.max(1, Math.round(rect.w * k));
        b.height = Math.max(1, Math.round(rect.h * k));
        b.getContext("2d")!.drawImage(flat, rect.x, rect.y, rect.w, rect.h, 0, 0, b.width, b.height);
      }
    }, 30);
    return () => clearTimeout(id);
  }, [doc, version, faces, rects, active, rect, W, H, flipY]);

  const clickMini = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    const f = faceAt(faces, u, flipY ? 1 - y : y);
    onPick(f?.name ?? null);
  };

  const pickImage = async () => {
    if (!face || !rect) return;
    const p = await openDialog({ title: `Image pour « ${face.name} »`, filters: [{ name: "Images", extensions: IMAGE_EXT }] });
    if (typeof p !== "string") return;
    try {
      let img: Img = await flattenLoaded(await loadImage(await readFile(p), p));
      if (autoOrient && face.info) img = orient(img, face.info.up, face.info.mirrored);
      doc.importInto(img, rect, `Image · ${face.name}`, "cover");
      notify(autoOrient && face.info && (face.info.up || face.info.mirrored) ? "Image placée et tournée pour apparaître droite sur le modèle." : "Image placée dans la face.");
    } catch (e) {
      notify(`Image illisible : ${e instanceof Error ? e.message : e}`, "error");
    }
  };

  const exportFace = async () => {
    if (!face || !rect) return;
    const path = await saveDialog({ title: tr("Exporter la face"), defaultPath: `${doc.name}_${face.name.replace(/[^\w-]+/g, "_")}.png`, filters: [{ name: tr("PNG"), extensions: ["png"] }] });
    if (!path) return;
    const c = doc.regionCanvas(rect);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) return;
    await writeTexture(path, new Uint8Array(await blob.arrayBuffer()), false)
      .then(() => notify("Face exportée."))
      .catch((e) => notify(String(e), "error"));
  };

  const upright = () => {
    if (!face?.info || !rect) return;
    const { up, mirrored } = face.info;
    if (!up && !mirrored) return notify("Cette face est déjà à l'endroit dans l'image.");
    if (mirrored) doc.transformRegion(rect, "flipH", `Redresser « ${face.name} »`);
    if (up) doc.transformRegion(rect, up === 90 ? "rot90" : up === 180 ? "rot180" : "rot270", `Redresser « ${face.name} »`);
  };

  const sizeWarn = W & (W - 1) || H & (H - 1) ? "Pas une puissance de 2 : le jeu l'accepte, mais 512, 1024 ou 2048 px évitent le flou." : "";

  return (
    <div className="faces-panel">
      <section className="fp-anatomy">
        <div className="fp-mini-wrap">
          <canvas ref={mini} className="fp-mini checker" onClick={clickMini} title={faces.length ? "Clique sur une zone pour choisir la face" : ""} />
        </div>
        <dl className="fp-stats">
          <dt>Taille</dt>
          <dd>
            {W} × {H} px{sizeWarn && <span className="fp-warn" title={sizeWarn}> ⚠</span>}
          </dd>
          {stats && (
            <>
              {faces.length > 0 && (
                <>
                  <dt>Utilisée par le modèle</dt>
                  <dd>{pct(stats.used)}</dd>
                  {stats.hidden > 0.01 && (
                    <>
                      <dt>Peinte mais invisible</dt>
                      <dd title="Pixels peints hors des faces : ils ne se verront pas en jeu">{pct(stats.hidden)}</dd>
                    </>
                  )}
                </>
              )}
              <dt>Transparente</dt>
              <dd>
                {pct(stats.transparent)}
                {stats.semi > 0.01 ? ` · ${pct(stats.semi)} semi` : ""}
              </dd>
              <dt>Couleurs dominantes</dt>
              <dd className="fp-colors">
                {stats.colors.map((c) => (
                  <span key={c} style={{ background: c }} />
                ))}
              </dd>
            </>
          )}
        </dl>
        {!faces.length && <p className="muted small">Affiche le modèle en 3D (F3 ou F4) pour découvrir ses faces : où chacune se trouve dans l'image, dans quel sens la peindre et la modifier seule.</p>}
      </section>

      {face && rect && (
        <section className="fp-active" style={{ borderColor: TEMPLATE_COLORS[idx % TEMPLATE_COLORS.length] }}>
          <div className="fp-active-head">
            <b>{face.name}</b>
            <button className="icon-btn" title="Quitter la face (désélectionner)" onClick={() => onPick(null)}>
              <X size={14} />
            </button>
          </div>
          <div className="fp-big">
            <canvas ref={big} className="checker" />
            {face.info && (
              <span className="fp-up" style={{ transform: `rotate(${face.info.up}deg)` }} title="Haut de la face sur le modèle">
                ↑
              </span>
            )}
          </div>
          <ul className="fp-explain">
            {face.info && <li>Regarde vers : {face.info.facing === "Zone" ? "plusieurs directions" : face.info.facing.toLowerCase()}</li>}
            <li>{orientationText(face.info)}</li>
            <li>
              {rect.w} × {rect.h} px, de ({rect.x}, {rect.y}) · {pct((rect.w * rect.h) / (W * H))} de l'image
            </li>
            {face.info && <li>Netteté {face.info.density.toLocaleString("fr-FR")}× la moyenne. {sharpnessText(face.info.density)}</li>}
            {face.name.includes(" / ") && <li>Zone partagée : tout ce que tu peins ici apparaît sur chacune de ces faces.</li>}
            <li className="muted">La face est sélectionnée : pinceaux, remplissage et filtres ne touchent qu'elle.</li>
          </ul>
          <div className="fp-actions">
            <button onClick={() => onFocus(rect)} title="Zoomer sur la face">
              <Crosshair size={14} /> Zoomer
            </button>
            <button onClick={() => doc.addLayerWith(`Face · ${face.name}`, () => {}, "Calque de face")} title="Nouveau calque pour peindre cette face">
              <Layers size={14} /> Calque
            </button>
            <button onClick={() => doc.fillSelection(color)} title="Remplir la face avec la couleur principale">
              <PaintBucket size={14} /> Remplir
            </button>
            <button onClick={() => doc.clearLayer()} title="Effacer la face sur le calque actif">
              <Eraser size={14} /> Effacer
            </button>
            <button onClick={pickImage} title="Placer une image dans la face">
              <ImagePlus size={14} /> Image…
            </button>
            <button onClick={exportFace} title="Enregistrer la face seule en PNG">
              <Download size={14} /> Exporter
            </button>
          </div>
          <div className="fp-actions icons">
            <button onClick={() => doc.transformRegion(rect, "flipH", "Miroir de la face")} title="Miroir horizontal de la face">
              <FlipHorizontal2 size={14} />
            </button>
            <button onClick={() => doc.transformRegion(rect, "flipV", "Miroir de la face")} title="Miroir vertical de la face">
              <FlipVertical2 size={14} />
            </button>
            <button onClick={() => doc.transformRegion(rect, "rot270", "Rotation de la face")} title="Tourner de 90° vers la gauche">
              <RotateCcw size={14} />
            </button>
            <button onClick={() => doc.transformRegion(rect, "rot90", "Rotation de la face")} title="Tourner de 90° vers la droite">
              <RotateCw size={14} />
            </button>
            {face.info && (face.info.up !== 0 || face.info.mirrored) && (
              <button onClick={upright} title="Tu as peint ou collé une image à l'endroit dans l'image ? Ce bouton la tourne pour qu'elle apparaisse droite sur le modèle.">
                <Wand2 size={14} /> Redresser
              </button>
            )}
          </div>
          <label className="check small">
            <input type="checkbox" checked={autoOrient} onChange={(e) => setAutoOrient(e.target.checked)} /> Tourner les images importées dans le sens de la face
          </label>
          {faces.length > 1 && (
            <div className="fp-copy">
              <select value={copyTo} onChange={(e) => setCopyTo(e.target.value)}>
                <option value="">Copier vers une autre face…</option>
                {faces.map((f, i) =>
                  f.name === face.name ? null : (
                    <option key={f.name} value={i}>
                      {f.name}
                    </option>
                  ),
                )}
              </select>
              <button
                disabled={copyTo === ""}
                onClick={() => {
                  const j = Number(copyTo);
                  doc.copyRegion(rect, rects[j], `Copie ${face.name} → ${faces[j].name}`);
                  setCopyTo("");
                }}
              >
                <Copy size={14} /> Copier
              </button>
            </div>
          )}
        </section>
      )}

      {faces.length > 0 && (
        <section>
          <h4 className="fp-title">
            {faces.length} face{faces.length > 1 ? "s" : ""}
          </h4>
          <div className="fp-list">
            {faces.map((f, i) => {
              const r = rects[i];
              const blur = f.info && f.info.density < 0.5;
              return (
                <button key={f.name} className={`fp-face ${f.name === active ? "on" : ""}`} onClick={() => onPick(f.name === active ? null : f.name)} title={orientationText(f.info)}>
                  <span className="fp-dot" style={{ background: TEMPLATE_COLORS[i % TEMPLATE_COLORS.length] }} />
                  {thumbs[i] ? <img src={thumbs[i]} alt="" /> : <span className="fp-noimg" />}
                  <span className="fp-name">
                    {f.name}
                    <small className="muted">
                      {r.w} × {r.h} px{f.info && f.info.facing !== "Zone" && !f.name.includes(f.info.facing.toLowerCase()) ? ` · ${f.info.facing.toLowerCase()}` : ""}
                    </small>
                  </span>
                  {f.info && (
                    <span className={`fp-badge ${f.info.up || f.info.mirrored ? "turned" : ""}`} title={orientationText(f.info)}>
                      {UP_ARROW[f.info.up]}
                      {f.info.mirrored ? "⇋" : ""}
                    </span>
                  )}
                  {blur && (
                    <span className="fp-badge blur" title={sharpnessText(f.info!.density)}>
                      flou
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="muted tiny">Flèche = où est le haut de la face dans l'image. ⇋ = face en miroir. Double-clic sur le modèle 3D pour choisir une face.</p>
        </section>
      )}
    </div>
  );
}
