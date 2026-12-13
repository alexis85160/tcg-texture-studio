import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Box, Download, ImagePlus, Layers, RefreshCw, Wand2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { joinPath, writeTexture } from "../lib/api";
import type { EditorDocument } from "../lib/editor";
import { t, tr } from "../lib/i18n";
import { findFilter, PBR_FILTER, PBR_KINDS, filterDefaults, type PbrKind } from "../lib/kernels";
import { generateMap, pbrState, subscribePbr, updatePbr, type PbrMap } from "../lib/pbr";
import { Modal } from "./Dialogs";

const SUFFIX: Record<PbrKind, string> = { normal: "Normal", height: "Height", roughness: "Roughness", metallic: "Metallic", ao: "AO" };

function usePbr() {
  const [, setV] = useState(0);
  useEffect(() => subscribePbr(() => setV((v) => v + 1)), []);
  return pbrState();
}

function Thumb({ map }: { map?: PbrMap }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    if (!map) {
      c.width = c.height = 1;
      g.clearRect(0, 0, 1, 1);
      return;
    }
    const k = Math.min(1, 256 / Math.max(map.canvas.width, map.canvas.height));
    c.width = Math.max(1, Math.round(map.canvas.width * k));
    c.height = Math.max(1, Math.round(map.canvas.height * k));
    g.imageSmoothingQuality = "high";
    g.drawImage(map.canvas, 0, 0, c.width, c.height);
  }, [map, map?.canvas]);
  return <canvas ref={ref} />;
}

async function canvasPng(c: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("PNG"))), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Phase 15 : éditeur de matériau PBR. Génère les cartes depuis la texture
 * (GPU si possible), les montre en direct sur le modèle 3D, et les enregistre.
 */
export function PbrDialog({
  doc,
  notify,
  onShow3d,
  onClose,
}: {
  doc: EditorDocument;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
  onShow3d: () => void;
  onClose: () => void;
}) {
  const st = usePbr();
  const [sel, setSel] = useState<PbrKind>("normal");
  const [busy, setBusy] = useState<PbrKind | "all" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const source = useRef<ImageData | null>(null);
  const getSource = () => (source.current ??= doc.pluginComposite());

  const regen = async (kind: PbrKind, params = pbrState().params[kind]) => {
    const src = getSource();
    if (!src) return;
    const r = await generateMap(kind, src, params);
    const cur = pbrState();
    // Une carte importée n'est pas écrasée par un réglage.
    if (cur.maps[kind]?.source === "file") return;
    updatePbr({ maps: { ...cur.maps, [kind]: { canvas: r.canvas, source: "generated", enabled: cur.maps[kind]?.enabled ?? (kind !== "height" && kind !== "metallic") } } });
  };

  const generateAll = async (force = false) => {
    setBusy("all");
    try {
      for (const { kind } of PBR_KINDS) {
        const m = pbrState().maps[kind];
        if (force && m?.source === "file") updatePbr({ maps: { ...pbrState().maps, [kind]: { ...m, source: "generated" } } });
        if (force || !m) await regen(kind);
      }
    } catch (e) {
      notify(t("Génération impossible : {0}", e instanceof Error ? e.message : String(e)), "error");
    } finally {
      setBusy(null);
    }
  };

  // À l'ouverture : les cartes qui manquent sont générées.
  useEffect(() => {
    source.current = null;
    generateAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  // Réglage modifié : on recalcule la carte (léger délai pendant qu'on glisse).
  const timer = useRef<number | undefined>(undefined);
  const setParam = (key: string, v: number) => {
    const params = { ...st.params, [sel]: { ...st.params[sel], [key]: v } };
    updatePbr({ params });
    window.clearTimeout(timer.current);
    const kind = sel;
    timer.current = window.setTimeout(async () => {
      setBusy(kind);
      try {
        await regen(kind, params[kind]);
      } finally {
        setBusy(null);
      }
    }, 120);
  };

  const toggle = (kind: PbrKind, on: boolean) => {
    const m = st.maps[kind];
    if (m) updatePbr({ maps: { ...st.maps, [kind]: { ...m, enabled: on } } });
  };

  const importFile = async (f: File) => {
    try {
      const bmp = await createImageBitmap(f);
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext("2d")!.drawImage(bmp, 0, 0);
      bmp.close();
      updatePbr({ maps: { ...pbrState().maps, [sel]: { canvas: c, source: "file", enabled: true } } });
      notify(t("{0} importée.", tr(PBR_KINDS.find((k) => k.kind === sel)!.name)));
    } catch (e) {
      notify(t("Image illisible : {0}", e instanceof Error ? e.message : String(e)), "error");
    }
  };

  const regenerateSelected = async () => {
    const m = pbrState().maps[sel];
    if (m?.source === "file") updatePbr({ maps: { ...pbrState().maps, [sel]: { ...m, source: "generated" } } });
    source.current = null;
    setBusy(sel);
    try {
      await regen(sel);
    } finally {
      setBusy(null);
    }
  };

  const addLayers = () => {
    let n = 0;
    for (const { kind, name } of PBR_KINDS) {
      const m = st.maps[kind];
      if (!m?.enabled) continue;
      const c = m.canvas;
      doc.pluginAddLayer(c.getContext("2d")!.getImageData(0, 0, c.width, c.height), `PBR · ${name}`, true);
      n++;
    }
    notify(t("{0} carte(s) ajoutée(s) en calques masqués (clique l'œil pour les voir).", n));
  };

  const savePngs = async () => {
    const dir = await openDialog({ directory: true, title: tr("Dossier où enregistrer les cartes PBR") });
    if (!dir || typeof dir !== "string") return;
    const base = (doc.name || "Texture").replace(/\.[a-z0-9]+$/i, "");
    let n = 0;
    try {
      for (const { kind } of PBR_KINDS) {
        const m = st.maps[kind];
        if (!m?.enabled) continue;
        await writeTexture(joinPath(dir, `${base}_${SUFFIX[kind]}.png`), await canvasPng(m.canvas), false);
        n++;
      }
      notify(t("{0} carte(s) PBR enregistrée(s) dans {1}.", n, dir));
    } catch (e) {
      notify(t("Enregistrement impossible : {0}", e instanceof Error ? e.message : String(e)), "error");
    }
  };

  const filter = findFilter(PBR_FILTER[sel])!;
  const params = st.params[sel];
  const info = PBR_KINDS.find((k) => k.kind === sel)!;
  const map = st.maps[sel];

  return (
    <Modal title="Matériau PBR" onClose={onClose} wide>
      <p className="muted small">
        Les cartes sont calculées depuis la texture (calques visibles) et s'affichent tout de suite sur le modèle 3D. Le mod du jeu n'utilise que la
        texture de couleur : les cartes servent à l'aperçu 3D, à l'export glTF et aux autres logiciels.
      </p>
      <div className="pbr">
        <div className="pbr-maps">
          {PBR_KINDS.map(({ kind, name }) => {
            const m = st.maps[kind];
            return (
              <button key={kind} className={`pbr-card ${sel === kind ? "on" : ""}`} onClick={() => setSel(kind)} data-pbr={kind}>
                <div className="pbr-thumb checker">
                  <Thumb map={m} />
                  {(busy === kind || (busy === "all" && !m)) && <span className="pbr-busy">…</span>}
                </div>
                <span className="pbr-name">{name}</span>
                <label className="pbr-on" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" disabled={!m} checked={!!m?.enabled} onChange={(e) => toggle(kind, e.target.checked)} />
                  <span>{m?.source === "file" ? "Importée" : "Utilisée"}</span>
                </label>
              </button>
            );
          })}
        </div>
        <div className="pbr-side">
          <h3>{info.name}</h3>
          <p className="muted small">{info.desc}</p>
          {map?.source === "file" ? (
            <p className="muted small">Image importée : les réglages ci-dessous ne s'appliquent qu'après « Recalculer ».</p>
          ) : null}
          {filter.params.map((p) =>
            p.max === 1 && p.step === 1 ? (
              <label key={p.key} className="check">
                <input type="checkbox" checked={!!params[p.key]} onChange={(e) => setParam(p.key, e.target.checked ? 1 : 0)} /> {p.name}
              </label>
            ) : (
              <label key={p.key} className="slider">
                <span>
                  {p.name} <b data-no-i18n>{params[p.key]}{p.unit ? ` ${p.unit}` : ""}</b>
                </span>
                <input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={params[p.key]} onChange={(e) => setParam(p.key, Number(e.target.value))} />
              </label>
            ),
          )}
          <div className="btn-grid">
            <button onClick={regenerateSelected}>
              <RefreshCw size={14} /> Recalculer
            </button>
            <button onClick={() => fileRef.current?.click()}>
              <ImagePlus size={14} /> Importer…
            </button>
            <button
              onClick={() => {
                updatePbr({ params: { ...st.params, [sel]: filterDefaults(filter) } });
                setTimeout(regenerateSelected, 0);
              }}
            >
              Valeurs par défaut
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importFile(f);
              e.target.value = "";
            }}
          />
          <h3>Rendu 3D</h3>
          <label className="slider">
            <span>
              Force du relief (normal) <b data-no-i18n>{st.normalScale.toFixed(2)}</b>
            </span>
            <input type="range" min={0} max={3} step={0.05} value={st.normalScale} onChange={(e) => updatePbr({ normalScale: Number(e.target.value) })} />
          </label>
          <label className="slider">
            <span>
              Relief de la height map <b data-no-i18n>{st.bumpScale.toFixed(2)}</b>
            </span>
            <input type="range" min={0} max={5} step={0.05} value={st.bumpScale} onChange={(e) => updatePbr({ bumpScale: Number(e.target.value) })} />
          </label>
          <label className="slider">
            <span>
              Ombre des creux (AO) <b data-no-i18n>{st.aoIntensity.toFixed(2)}</b>
            </span>
            <input type="range" min={0} max={2} step={0.05} value={st.aoIntensity} onChange={(e) => updatePbr({ aoIntensity: Number(e.target.value) })} />
          </label>
        </div>
      </div>
      <div className="modal-actions">
        <button onClick={() => generateAll(true)} disabled={busy === "all"}>
          <Wand2 size={14} /> {busy === "all" ? "Génération…" : "Tout régénérer"}
        </button>
        <button onClick={onShow3d}>
          <Box size={14} /> Voir en 3D
        </button>
        <button onClick={addLayers}>
          <Layers size={14} /> Ajouter en calques
        </button>
        <button onClick={savePngs}>
          <Download size={14} /> Enregistrer les PNG…
        </button>
        <span className="grow" />
        <button className="primary" onClick={onClose}>
          Fermer
        </button>
      </div>
    </Modal>
  );
}

