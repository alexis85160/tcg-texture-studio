// Animations de l'interface (version 1.0).
// Quatre niveaux, réglables dans Paramètres › Interface :
//  - off     : aucune animation ;
//  - reduced : fondus courts, rien qui bouge en continu ;
//  - normal  : animations d'entrée et de sortie, ondes au clic, transitions de thème ;
//  - max     : tout, plus les cartes qui s'inclinent sous la souris, les reflets
//              qui suivent le curseur, les fonds animés et les célébrations.
// Tout passe par l'attribut `data-motion` de <html>, lu ici et par le CSS.

import { useLayoutEffect, type RefObject } from "react";
import { flushSync } from "react-dom";

export type MotionLevel = "off" | "reduced" | "normal" | "max";

export const MOTION_LEVELS: { id: MotionLevel; label: string; hint: string }[] = [
  { id: "off", label: "Aucune", hint: "Rien ne bouge." },
  { id: "reduced", label: "Réduites", hint: "Fondus courts, rien en continu." },
  { id: "normal", label: "Normales", hint: "Entrées, sorties, ondes au clic, transitions de thème." },
  { id: "max", label: "Maximales", hint: "Tout, plus les reflets, l'inclinaison des cartes et les célébrations." },
];

export function motionLevel(): MotionLevel {
  const m = document.documentElement.dataset.motion;
  return m === "off" || m === "reduced" || m === "max" ? m : "normal";
}

/** Vrai si les animations sont au moins au niveau donné. */
export function motionAtLeast(level: MotionLevel): boolean {
  const order: MotionLevel[] = ["off", "reduced", "normal", "max"];
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches && order.indexOf(level) > 1) return false;
  return order.indexOf(motionLevel()) >= order.indexOf(level);
}

// ---------- sortie animée ----------

/**
 * Quand l'élément disparaît (le composant est démonté), une copie figée reste
 * le temps de jouer l'animation de sortie (`leaving`), puis s'efface.
 * Marche quelle que soit la façon dont la fenêtre ou le menu se ferme.
 */
export function useExitAnimation(ref: RefObject<HTMLElement | null>, ms = 200) {
  useLayoutEffect(() => {
    const el = ref.current;
    const born = performance.now();
    return () => {
      // React en mode strict démonte et remonte aussitôt : pas de copie dans ce cas.
      if (!el || !el.isConnected || performance.now() - born < 40) return;
      if (!motionAtLeast("reduced")) return;
      ghost(el, motionAtLeast("normal") ? ms : Math.min(ms, 120));
    };
  }, [ref, ms]);
}

function ghost(el: HTMLElement, ms: number) {
  const parent = el.parentElement;
  if (!parent) return;
  const clone = el.cloneNode(true) as HTMLElement;
  // Les canvas ne sont pas copiés par cloneNode : on recopie leurs pixels (petits seulement).
  const src = el.querySelectorAll("canvas");
  const dst = clone.querySelectorAll("canvas");
  src.forEach((c, i) => {
    const d = dst[i];
    if (!d || c.width * c.height > 4_000_000) return;
    try {
      d.getContext("2d")?.drawImage(c, 0, 0);
    } catch {
      /* canvas WebGL ou vide : tant pis */
    }
  });
  clone.classList.add("leaving");
  clone.setAttribute("aria-hidden", "true");
  clone.inert = true;
  clone.style.pointerEvents = "none";
  clone.style.setProperty("--leave-ms", `${ms}ms`);
  // Copie des valeurs saisies (les champs clonés reprennent leur valeur d'origine).
  const fields = el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  const cfields = clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  fields.forEach((f, i) => {
    if (cfields[i] && f.type !== "file") cfields[i].value = f.value;
  });
  parent.insertBefore(clone, el.nextSibling);
  window.setTimeout(() => clone.remove(), ms + 40);
}

// ---------- transitions de vue (thème, mode 2D / 3D) ----------

type DocWithVT = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

/**
 * Change l'interface avec une transition fluide. `origin` : point de départ du
 * cercle qui révèle le nouveau thème (sinon simple fondu enchaîné).
 */
export function viewTransition(update: () => void, origin?: { x: number; y: number }, kind: "reveal" | "fade" = "fade") {
  const d = document as DocWithVT;
  if (!d.startViewTransition || !motionAtLeast("normal")) {
    update();
    return;
  }
  const root = document.documentElement;
  root.dataset.vt = kind;
  if (origin) {
    const r = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y));
    root.style.setProperty("--vt-x", `${origin.x}px`);
    root.style.setProperty("--vt-y", `${origin.y}px`);
    root.style.setProperty("--vt-r", `${r}px`);
  }
  try {
    const t = d.startViewTransition(() => flushSync(update));
    t.finished.finally(() => delete root.dataset.vt);
  } catch {
    update();
  }
}

// ---------- célébration (confettis) ----------

let celebrating = 0;

/** Petite pluie d'étincelles aux couleurs de l'appli, depuis un point de l'écran. */
export function celebrate(x = innerWidth / 2, y = innerHeight / 3, strength = 1) {
  if (!motionAtLeast("normal") || celebrating > 2) return;
  const max = motionAtLeast("max");
  const n = Math.round((max ? 70 : 30) * strength);
  const canvas = document.createElement("canvas");
  canvas.className = "celebrate-layer";
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas.remove();
  ctx.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const colors = ["--accent", "--accent-2", "--gold-1", "--gold-2", "--ok"].map((v) => css.getPropertyValue(v).trim() || "#ffc83d");
  const parts = Array.from({ length: n }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
    const v = 4 + Math.random() * (max ? 9 : 6);
    return {
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      r: 2 + Math.random() * 4,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      c: colors[(Math.random() * colors.length) | 0],
      star: Math.random() < 0.35,
    };
  });
  celebrating++;
  const t0 = performance.now();
  const dur = max ? 1500 : 1000;
  const frame = (now: number) => {
    const k = (now - t0) / dur;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.28;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.globalAlpha = Math.max(0, 1 - k * k);
      ctx.fillStyle = p.c;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.star) {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const rr = i % 2 ? p.r * 0.45 : p.r * 1.4;
          const aa = (i * Math.PI) / 4;
          ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
        }
        ctx.fill();
      } else ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      ctx.restore();
    }
    if (k < 1) requestAnimationFrame(frame);
    else {
      canvas.remove();
      celebrating--;
    }
  };
  requestAnimationFrame(frame);
}

// ---------- effets globaux : ondes au clic, reflets, inclinaison ----------

const RIPPLE = "button:not(.no-ripple):not(.toggle):not(:disabled), .menu-item, .texture-card, .chip, .tool";
const TILT = ".texture-card, .gen-tpl, .tpl-card, .pbr-card, .welcome-card, .tip-grid button";
const SHINE = "button.primary, .texture-card, .tool, .gen-tpl, .tpl-card, .pbr-card, .menu-item, .welcome-card, .chip";

let installed = false;

/** À appeler une fois au démarrage. */
export function installMotion() {
  if (installed) return;
  installed = true;

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || !motionAtLeast("normal")) return;
      const el = (e.target as HTMLElement).closest?.(RIPPLE) as HTMLElement | null;
      if (!el || el.closest(".ng-canvas, .canvas-wrap, .v3d")) return;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return;
      if (getComputedStyle(el).position === "static") el.style.position = "relative";
      // Balises à part : aucune règle « button span » existante ne les touche.
      const host = document.createElement("ttsu-ripple");
      const dot = document.createElement("ttsu-ripple-dot");
      const size = Math.hypot(r.width, r.height) * 2;
      dot.style.width = dot.style.height = `${size}px`;
      dot.style.left = `${e.clientX - r.left - size / 2}px`;
      dot.style.top = `${e.clientY - r.top - size / 2}px`;
      host.appendChild(dot);
      el.appendChild(host);
      window.setTimeout(() => host.remove(), 650);
    },
    { passive: true, capture: true },
  );

  let raf = 0;
  let last: PointerEvent | null = null;
  let tilted: HTMLElement | null = null;
  let shined: HTMLElement | null = null;
  const reset = (el: HTMLElement | null) => {
    if (!el) return;
    el.style.removeProperty("--rx");
    el.style.removeProperty("--ry");
    el.classList.remove("tilting");
  };
  const step = () => {
    raf = 0;
    const e = last;
    if (!e) return;
    const target = e.target as HTMLElement;
    if (!motionAtLeast("max") || !target?.closest) {
      reset(tilted);
      tilted = null;
      return;
    }
    // Reflet qui suit le curseur.
    const s = target.closest(SHINE) as HTMLElement | null;
    if (s) {
      const r = s.getBoundingClientRect();
      s.style.setProperty("--mx", `${e.clientX - r.left}px`);
      s.style.setProperty("--my", `${e.clientY - r.top}px`);
    }
    if (s !== shined) {
      shined?.classList.remove("shining");
      s?.classList.add("shining");
      shined = s;
    }
    // Inclinaison des cartes.
    const t = target.closest(TILT) as HTMLElement | null;
    if (t !== tilted) {
      reset(tilted);
      tilted = t;
    }
    if (t) {
      const r = t.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      t.classList.add("tilting");
      t.style.setProperty("--rx", `${(-py * 10).toFixed(2)}deg`);
      t.style.setProperty("--ry", `${(px * 12).toFixed(2)}deg`);
    }
  };
  document.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      last = e;
      if (!raf) raf = requestAnimationFrame(step);
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", () => {
    reset(tilted);
    tilted = null;
  });
}
