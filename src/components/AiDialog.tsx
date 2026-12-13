import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowUpFromLine,
  Brush,
  Eraser,
  Expand,
  KeyRound,
  Loader2,
  Palette,
  Replace,
  Scissors,
  ScanEye,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as ai from "../lib/ai";
import type { EditorDocument, Rect } from "../lib/editor";
import { Modal } from "./Dialogs";

export type AiTool = "generate" | "erase" | "inpaint" | "replace" | "recolor" | "removeBg" | "subject" | "upscale" | "outpaint" | "key";

const TOOLS: { id: AiTool; name: string; icon: React.ReactNode; needDoc: boolean; hint: string }[] = [
  { id: "generate", name: "Générer", icon: <Sparkles size={16} />, needDoc: false, hint: "Crée une image à partir d'une description." },
  { id: "erase", name: "Effacer", icon: <Eraser size={16} />, needDoc: true, hint: "Fait disparaître ce qui est sélectionné (texte, logo, défaut) et reconstitue le fond." },
  { id: "inpaint", name: "Remplir", icon: <Brush size={16} />, needDoc: true, hint: "Remplace la sélection par ce que tu décris." },
  { id: "replace", name: "Remplacer", icon: <Replace size={16} />, needDoc: true, hint: "Trouve un objet décrit par texte et le remplace, sans sélection." },
  { id: "recolor", name: "Recolorer", icon: <Palette size={16} />, needDoc: true, hint: "Trouve un objet décrit par texte et change sa couleur." },
  { id: "removeBg", name: "Supprimer le fond", icon: <Scissors size={16} />, needDoc: true, hint: "Détoure le sujet principal sur un fond transparent." },
  { id: "subject", name: "Sélectionner le sujet", icon: <ScanEye size={16} />, needDoc: true, hint: "Sélectionne le sujet principal pour le retoucher avec tous les outils." },
  { id: "upscale", name: "Agrandir", icon: <ArrowUpFromLine size={16} />, needDoc: true, hint: "Multiplie la résolution ou rend l'image plus nette à la même taille." },
  { id: "outpaint", name: "Étendre", icon: <Expand size={16} />, needDoc: true, hint: "Ajoute de l'image autour, dans la continuité de l'existant." },
  { id: "key", name: "Clé API", icon: <KeyRound size={16} />, needDoc: false, hint: "Ta clé Stability AI et tes crédits." },
];

type Dest = "layer" | "face" | "selection" | "project";

interface Props {
  doc: EditorDocument | null;
  initial?: AiTool;
  face: { name: string; rect: Rect } | null;
  onNewProject: (img: HTMLCanvasElement, name: string) => void;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
  onClose: () => void;
}

const PREFS = "ttsu.ai";
const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

function canvasOf(img: CanvasImageSource & { width: number; height: number }) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return c;
}

/** Phase 6 : l'Atelier IA (Stability AI, avec la clé de l'utilisateur). */
export function AiDialog({ doc, initial, face, onNewProject, notify, onClose }: Props) {
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(PREFS) ?? "{}") as Partial<{ model: ai.AiModel; style: string; prompt: string; negative: string }>;
    } catch {
      return {};
    }
  }, []);
  const [tool, setTool] = useState<AiTool>(initial ?? "generate");
  const [key, setKeyState] = useState<string | null | undefined>(undefined);
  const [keyInput, setKeyInput] = useState("");
  const [credits, setCredits] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [results, setResults] = useState<ImageBitmap[]>([]);
  const [pick, setPick] = useState(0);
  const [resultTool, setResultTool] = useState<AiTool | null>(null);

  // Réglages
  const [prompt, setPrompt] = useState(saved.prompt ?? "");
  const [negative, setNegative] = useState(saved.negative ?? "blurry, watermark, text artifacts");
  const [model, setModel] = useState<ai.AiModel>(saved.model ?? "core");
  const [style, setStyle] = useState(saved.style ?? "");
  const [aspect, setAspect] = useState(doc ? ai.closestAspect(doc.width, doc.height) : "1:1");
  const [count, setCount] = useState(1);
  const [fromImage, setFromImage] = useState(false);
  const [strength, setStrength] = useState(0.6);
  const [dest, setDest] = useState<Dest>(doc ? (face ? "face" : "layer") : "project");
  const [source, setSource] = useState<"visible" | "layer">("visible");
  const [search, setSearch] = useState("");
  const [upMode, setUpMode] = useState<ai.UpscaleMode>("fast");
  const [upKeep, setUpKeep] = useState(false);
  const [creativity, setCreativity] = useState(0.3);
  const [ext, setExt] = useState({ left: 0, right: 0, up: 0, down: 0 });
  const [hideOrig, setHideOrig] = useState(true);
  const [clipSel, setClipSel] = useState(true);
  const before = useRef<HTMLCanvasElement>(null);
  const after = useRef<HTMLCanvasElement>(null);

  const hasSel = !!doc?.selection;
  const def = TOOLS.find((t) => t.id === tool)!;

  const refreshBalance = () =>
    ai
      .balance()
      .then(setCredits)
      .catch(() => setCredits(null));
  useEffect(() => {
    ai.keyStatus()
      .then((k) => {
        setKeyState(k);
        if (k) refreshBalance();
        else setTool("key");
      })
      .catch(() => setKeyState(null));
  }, []);

  useEffect(() => {
    localStorage.setItem(PREFS, JSON.stringify({ model, style, prompt, negative }));
  }, [model, style, prompt, negative]);

  useEffect(() => {
    if (!busy) return;
    const t0 = performance.now();
    const id = setInterval(() => setElapsed(Math.round((performance.now() - t0) / 1000)), 500);
    return () => clearInterval(id);
  }, [busy]);

  /** Image envoyée au service. */
  const sourceCanvas = (): HTMLCanvasElement | null => {
    if (!doc) return null;
    const a = doc.active;
    if (source === "layer" && a?.type === "layer") return canvasOf(a.canvas);
    return doc.flatten();
  };

  // Aperçu « avant ».
  useEffect(() => {
    const c = before.current;
    if (!c || !doc) return;
    const src = sourceCanvas();
    if (!src) return;
    const k = Math.min(1, 300 / Math.max(src.width, src.height));
    c.width = Math.round(src.width * k);
    c.height = Math.round(src.height * k);
    const g = c.getContext("2d")!;
    g.drawImage(src, 0, 0, c.width, c.height);
    if (doc.selection && ["erase", "inpaint"].includes(tool)) {
      g.globalAlpha = 0.45;
      g.globalCompositeOperation = "source-atop";
      const m = document.createElement("canvas");
      m.width = c.width;
      m.height = c.height;
      const mg = m.getContext("2d")!;
      mg.drawImage(doc.selection, 0, 0, c.width, c.height);
      mg.globalCompositeOperation = "source-in";
      mg.fillStyle = "#ff3d81";
      mg.fillRect(0, 0, c.width, c.height);
      g.drawImage(m, 0, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, tool, source]);

  // Aperçu « après ».
  useEffect(() => {
    const c = after.current;
    const r = results[pick];
    if (!c || !r) return;
    const k = Math.min(1, 300 / Math.max(r.width, r.height));
    c.width = Math.round(r.width * k);
    c.height = Math.round(r.height * k);
    c.getContext("2d")!.drawImage(r, 0, 0, c.width, c.height);
  }, [results, pick]);

  const cost = (): number => {
    switch (tool) {
      case "generate":
        return (ai.MODELS.find((m) => m.id === model)?.credits ?? 3) * count;
      case "erase":
        return ai.COSTS.erase;
      case "inpaint":
        return ai.COSTS.inpaint;
      case "replace":
        return ai.COSTS.replace;
      case "recolor":
        return ai.COSTS.recolor;
      case "removeBg":
      case "subject":
        return ai.COSTS.removeBg;
      case "upscale":
        return upMode === "fast" ? ai.COSTS.upFast : upMode === "conservative" ? ai.COSTS.upConservative : ai.COSTS.upCreative;
      case "outpaint":
        return ai.COSTS.outpaint;
      default:
        return 0;
    }
  };

  const missing = (): string => {
    if (!key) return "Ajoute d'abord ta clé API.";
    if (def.needDoc && !doc) return "Ouvre une texture pour utiliser cet outil.";
    if (["generate", "inpaint"].includes(tool) && !prompt.trim()) return "Décris ce que tu veux obtenir.";
    if (["erase", "inpaint"].includes(tool) && !hasSel) return "Sélectionne d'abord la zone à modifier (lasso, rectangle, baguette ou face).";
    if (["replace", "recolor"].includes(tool) && (!search.trim() || !prompt.trim())) return "Remplis les deux champs.";
    if (tool === "outpaint" && !(ext.left || ext.right || ext.up || ext.down)) return "Indique de combien étendre l'image.";
    return "";
  };

  const launch = async () => {
    const m = missing();
    if (m) return setError(m);
    setError("");
    setBusy(true);
    setElapsed(0);
    try {
      const src = sourceCanvas();
      let out: ImageBitmap[] = [];
      switch (tool) {
        case "generate":
          out = await Promise.all(
            Array.from({ length: count }, () =>
              ai.generate({ model, prompt, negative, aspect, style, image: fromImage && src ? src : undefined, strength }),
            ),
          );
          break;
        case "erase":
          out = [await ai.erase(src!, doc!.selection!)];
          break;
        case "inpaint":
          out = [await ai.inpaint(src!, doc!.selection!, prompt, negative)];
          break;
        case "replace":
          out = [await ai.searchReplace(src!, search, prompt)];
          break;
        case "recolor":
          out = [await ai.searchRecolor(src!, search, prompt)];
          break;
        case "removeBg":
        case "subject":
          out = [await ai.removeBackground(src!)];
          break;
        case "upscale":
          out = [await ai.upscale(src!, upMode, prompt, creativity)];
          break;
        case "outpaint":
          out = [await ai.outpaint(src!, ext, prompt)];
          break;
      }
      setResults(out);
      setPick(0);
      setResultTool(tool);
      if (tool === "subject") applyResult(out[0], "subject");
      refreshBalance();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  /** Pose le résultat sur un nouveau calque, éventuellement limité à la sélection. */
  const addLayer = (img: ImageBitmap, name: string, clip: boolean) => {
    if (!doc) return;
    const sel = clip ? doc.selection : null;
    doc.addLayerWith(name, (c, w, h) => {
      c.imageSmoothingQuality = "high";
      c.drawImage(img, 0, 0, w, h);
      if (sel) {
        c.globalCompositeOperation = "destination-in";
        c.drawImage(sel, 0, 0);
        c.globalCompositeOperation = "source-over";
      }
    }, `IA : ${name}`);
  };

  const applyResult = (img: ImageBitmap, t: AiTool | null = resultTool) => {
    const name = doc?.name ?? "Image IA";
    switch (t) {
      case "generate":
        if (dest === "project" || !doc) onNewProject(canvasOf(img), (prompt.slice(0, 30) || "Image IA").trim());
        else if (dest === "face" && face) doc.importInto(img, face.rect, `IA · ${face.name}`, "cover");
        else if (dest === "selection" && doc.selection) {
          const b = selectionBounds(doc.selection);
          if (b) doc.importInto(img, b, "IA · sélection", "cover");
        } else doc.importInto(img, { x: 0, y: 0, w: doc.width, h: doc.height }, "IA · image", "cover");
        break;
      case "erase":
        addLayer(img, "Effacé", true);
        break;
      case "inpaint":
        addLayer(img, `Rempli : ${prompt.slice(0, 24)}`, true);
        break;
      case "replace":
        addLayer(img, `${search} → ${prompt}`.slice(0, 40), clipSel);
        break;
      case "recolor":
        addLayer(img, `${search} recoloré`.slice(0, 40), clipSel);
        break;
      case "removeBg": {
        const orig = doc?.active;
        addLayer(img, "Sans fond", false);
        if (hideOrig && orig && orig.type === "layer" && source === "layer") doc!.updateNode(orig.id, { visible: false }, "Masquer l'original");
        break;
      }
      case "subject":
        doc?.selectFromAlpha(img);
        notify("Sujet sélectionné : tes outils ne touchent plus que lui (Ctrl+Maj+I pour inverser).");
        return;
      case "upscale":
        if (upKeep) addLayer(img, "Plus net", false);
        else onNewProject(canvasOf(img), `${name}_x${Math.round(img.width / Math.max(1, doc?.width ?? img.width))}`);
        break;
      case "outpaint":
        onNewProject(canvasOf(img), `${name}_étendu`);
        break;
    }
    notify("Résultat appliqué. Ctrl+Z pour annuler.");
    onClose();
  };

  const saveKey = async () => {
    try {
      await ai.setKey(keyInput);
      const k = await ai.keyStatus();
      setKeyState(k);
      setKeyInput("");
      setError("");
      if (k) {
        const c = await ai.balance().catch((e) => {
          setError(String(e));
          return null;
        });
        setCredits(c);
        if (c !== null) {
          notify("Clé enregistrée.");
          setTool("generate");
        }
      }
    } catch (e) {
      setError(String(e));
    }
  };

  const r = results[pick];

  return (
    <Modal title="Atelier IA" onClose={busy ? undefined : onClose} wide>
      <div className="ai">
        <nav className="ai-tools">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={tool === t.id ? "on" : ""}
              disabled={busy || (t.needDoc && !doc)}
              onClick={() => {
                setTool(t.id);
                setError("");
              }}
              title={t.hint}
              data-tool={t.id}
            >
              {t.icon}
              <span>{t.name}</span>
            </button>
          ))}
        </nav>

        <div className="ai-options">
          <p className="muted small">{def.hint}</p>

          {tool === "key" ? (
            <>
              <p className="small">
                L'IA passe par <b>Stability AI</b>, avec ta propre clé. Chaque opération coûte quelques crédits (1 crédit = 0,01 $). La clé reste sur ton PC.
              </p>
              <div className="ai-key-row">
                <span>Clé actuelle : {key === undefined ? "…" : key ?? "aucune"}</span>
                {credits !== null && <b>{fmt(credits)} crédits</b>}
              </div>
              <label className="gen-field">
                <span>Nouvelle clé</span>
                <input type="password" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="sk-…" autoComplete="off" />
              </label>
              <div className="row gap-s">
                <button className="primary" onClick={saveKey} disabled={!keyInput.trim()}>
                  Enregistrer
                </button>
                {key && (
                  <button
                    onClick={async () => {
                      await ai.setKey("");
                      setKeyState(null);
                      setCredits(null);
                    }}
                  >
                    Supprimer la clé
                  </button>
                )}
              </div>
              <div className="row gap-s">
                <button className="link" onClick={() => openUrl("https://platform.stability.ai/account/keys")}>
                  Créer une clé
                </button>
                <button className="link" onClick={() => openUrl("https://platform.stability.ai/account/credits")}>
                  Acheter des crédits
                </button>
              </div>
            </>
          ) : (
            <>
              {["generate", "inpaint", "replace", "recolor", "outpaint", "upscale"].includes(tool) && (
                <>
                  {["replace", "recolor"].includes(tool) && (
                    <label className="gen-field">
                      <span>{tool === "replace" ? "Objet à remplacer" : "Objet à recolorer"}</span>
                      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tool === "replace" ? "ex. : the dragon" : "ex. : the logo"} />
                    </label>
                  )}
                  {!(tool === "upscale" && upMode === "fast") && (
                    <label className="gen-field">
                      <span>
                        {tool === "replace" ? "Remplacer par" : tool === "recolor" ? "Nouvelle couleur" : tool === "upscale" || tool === "outpaint" ? "Description (facultatif)" : "Description"}
                      </span>
                      <textarea
                        rows={tool === "generate" ? 4 : 2}
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder={tool === "recolor" ? "ex. : shiny gold" : "ex. : a fire dragon, trading card art, vibrant colors, detailed"}
                      />
                    </label>
                  )}
                  <p className="muted tiny">Astuce : les descriptions en anglais donnent de meilleurs résultats.</p>
                </>
              )}

              {tool === "generate" && (
                <>
                  <div className="gen-field">
                    <span>Modèle</span>
                    <div className="ai-models">
                      {ai.MODELS.map((m) => (
                        <button key={m.id} className={model === m.id ? "on" : ""} onClick={() => setModel(m.id)} title={m.desc}>
                          {m.name}
                          <small>{fmt(m.credits)} cr.</small>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="gen-row">
                    <label className="gen-field">
                      <span>Style</span>
                      <select value={style} onChange={(e) => setStyle(e.target.value)} disabled={model === "ultra"}>
                        {ai.STYLE_PRESETS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="gen-field">
                      <span>Format</span>
                      <select value={aspect} onChange={(e) => setAspect(e.target.value)} disabled={fromImage && model !== "core"}>
                        {ai.ASPECTS.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="gen-field">
                      <span>Images</span>
                      <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                        {[1, 2, 3, 4].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label className="gen-field">
                    <span>À éviter</span>
                    <input value={negative} onChange={(e) => setNegative(e.target.value)} />
                  </label>
                  {doc && (
                    <label className={`check ${model === "core" ? "disabled" : ""}`} title={model === "core" ? "Le modèle Core ne part pas d'une image" : ""}>
                      <input type="checkbox" checked={fromImage && model !== "core"} disabled={model === "core"} onChange={(e) => setFromImage(e.target.checked)} /> Partir de
                      l'image actuelle (variante)
                    </label>
                  )}
                  {fromImage && model !== "core" && (
                    <label className="gen-range">
                      <span>Liberté</span>
                      <input type="range" min={0.1} max={0.95} step={0.05} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
                      <b>{Math.round(strength * 100)} %</b>
                    </label>
                  )}
                  {doc && (
                    <label className="gen-field">
                      <span>Placer le résultat</span>
                      <select value={dest} onChange={(e) => setDest(e.target.value as Dest)}>
                        <option value="layer">Sur un nouveau calque (toute l'image)</option>
                        {face && <option value="face">Dans la face « {face.name} »</option>}
                        {hasSel && <option value="selection">Dans la sélection</option>}
                        <option value="project">Dans un nouveau projet</option>
                      </select>
                    </label>
                  )}
                </>
              )}

              {tool === "upscale" && (
                <>
                  <div className="gen-field">
                    <span>Méthode</span>
                    <div className="ai-models">
                      {(
                        [
                          ["fast", "Rapide ×4", ai.COSTS.upFast, "Agrandit fidèlement, en quelques secondes."],
                          ["conservative", "Fidèle", ai.COSTS.upConservative, "Jusqu'à 4K, en gardant l'image telle quelle."],
                          ["creative", "Créatif", ai.COSTS.upCreative, "Jusqu'à 4K, en réinventant les détails (idéal pour une image floue)."],
                        ] as const
                      ).map(([id, name, c, d]) => (
                        <button key={id} className={upMode === id ? "on" : ""} onClick={() => setUpMode(id)} title={d}>
                          {name}
                          <small>{c} cr.</small>
                        </button>
                      ))}
                    </div>
                  </div>
                  {upMode === "creative" && (
                    <label className="gen-range">
                      <span>Créativité</span>
                      <input type="range" min={0.1} max={0.5} step={0.05} value={creativity} onChange={(e) => setCreativity(Number(e.target.value))} />
                      <b>{Math.round(creativity * 100)} %</b>
                    </label>
                  )}
                  <label className="check">
                    <input type="checkbox" checked={upKeep} onChange={(e) => setUpKeep(e.target.checked)} /> Garder la taille actuelle (image plus nette, sur un calque)
                  </label>
                  {doc && doc.width * doc.height > 1_000_000 && <p className="muted small">L'image dépasse 1 mégapixel : elle est réduite avant l'envoi.</p>}
                </>
              )}

              {tool === "outpaint" && (
                <div className="ai-ext">
                  {(["up", "left", "right", "down"] as const).map((k) => (
                    <label key={k} className="gen-field">
                      <span>{{ up: "En haut", left: "À gauche", right: "À droite", down: "En bas" }[k]} (px)</span>
                      <input type="number" min={0} max={2000} step={32} value={ext[k]} onChange={(e) => setExt({ ...ext, [k]: Math.max(0, Math.min(2000, Number(e.target.value))) })} />
                    </label>
                  ))}
                </div>
              )}

              {tool === "inpaint" && (
                <label className="gen-field">
                  <span>À éviter</span>
                  <input value={negative} onChange={(e) => setNegative(e.target.value)} />
                </label>
              )}

              {tool !== "generate" && doc && (
                <label className="gen-field">
                  <span>Image envoyée</span>
                  <select value={source} onChange={(e) => setSource(e.target.value as "visible" | "layer")}>
                    <option value="visible">Image visible (tous les calques)</option>
                    <option value="layer" disabled={doc.active?.type !== "layer"}>
                      Calque actif seulement ({doc.active?.name})
                    </option>
                  </select>
                </label>
              )}
              {["replace", "recolor"].includes(tool) && hasSel && (
                <label className="check">
                  <input type="checkbox" checked={clipSel} onChange={(e) => setClipSel(e.target.checked)} /> Ne changer que dans la sélection
                </label>
              )}
              {tool === "removeBg" && source === "layer" && (
                <label className="check">
                  <input type="checkbox" checked={hideOrig} onChange={(e) => setHideOrig(e.target.checked)} /> Masquer le calque d'origine
                </label>
              )}
              {["erase", "inpaint"].includes(tool) && (
                <p className={`small ${hasSel ? "muted" : "ai-warn"}`}>
                  {hasSel ? "La zone sélectionnée (en rose dans l'aperçu) sera modifiée, le reste ne bouge pas." : "Aucune sélection : sélectionne d'abord la zone à modifier."}
                </p>
              )}
            </>
          )}
          {error && <p className="ai-error">{error}</p>}
        </div>

        <div className="ai-preview">
          {doc && tool !== "key" && tool !== "generate" && (
            <figure>
              <canvas ref={before} className="checker" />
              <figcaption>Avant</figcaption>
            </figure>
          )}
          <figure className={busy ? "busy" : ""}>
            {busy ? (
              <div className="ai-wait">
                <Loader2 size={28} className="spin" />
                <span>
                  {tool === "upscale" && upMode === "creative" ? "Agrandissement créatif (jusqu'à 1 min)" : "En cours"}… {elapsed} s
                </span>
              </div>
            ) : r ? (
              <canvas ref={after} className="checker" />
            ) : (
              <div className="ai-empty muted small">Le résultat s'affichera ici, pour le vérifier avant de l'appliquer.</div>
            )}
            {r && !busy && (
              <figcaption>
                Résultat · {r.width} × {r.height} px
              </figcaption>
            )}
          </figure>
          {results.length > 1 && !busy && (
            <div className="ai-picks">
              {results.map((x, i) => (
                <button key={i} className={i === pick ? "on" : ""} onClick={() => setPick(i)}>
                  <Thumb img={x} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="modal-actions">
        <span className="muted small">{credits !== null ? `${fmt(credits)} crédits restants` : key ? "" : "Aucune clé API"}</span>
        <span className="grow" />
        <button onClick={onClose} disabled={busy}>
          Fermer
        </button>
        {r && !busy && resultTool && resultTool !== "subject" && (
          <button onClick={() => applyResult(r)} className="primary">
            <Wand2 size={15} /> Appliquer
          </button>
        )}
        {tool !== "key" && (
          <button className={r ? "" : "primary"} onClick={launch} disabled={busy}>
            <Sparkles size={15} /> {r && resultTool === tool ? "Recommencer" : "Lancer"} · ≈ {fmt(cost())} crédits
          </button>
        )}
      </div>
    </Modal>
  );
}

function Thumb({ img }: { img: ImageBitmap }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const k = 64 / Math.max(img.width, img.height);
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  }, [img]);
  return <canvas ref={ref} />;
}

/** Rectangle englobant d'une sélection. */
function selectionBounds(sel: HTMLCanvasElement): Rect | null {
  const g = sel.getContext("2d", { willReadFrequently: true })!;
  const { data, width, height } = g.getImageData(0, 0, sel.width, sel.height);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
