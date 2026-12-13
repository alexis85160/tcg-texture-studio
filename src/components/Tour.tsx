// Visite guidée (1.0) : un projecteur se déplace d'une zone de l'appli à l'autre
// avec une bulle d'explication. Relançable depuis Aide › Visite guidée.

import { ArrowLeft, ArrowRight, Sparkles, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { tr } from "../lib/i18n";
import { celebrate, useExitAnimation } from "../lib/motion";

interface Step {
  sel?: string;
  title: string;
  text: string;
}

const STEPS: Step[] = [
  { title: "Bienvenue dans TCG Texture Studio", text: "Une minute pour faire le tour de l'appli. Tu peux quitter à tout moment avec Échap." },
  { sel: ".menubar", title: "Les menus", text: "Toutes les commandes sont rangées ici : fichiers, édition, calques, effets, 3D, plugins et outils." },
  { sel: ".quick-search", title: "La palette de commandes", text: "Ctrl+K : tape quelques lettres pour lancer n'importe quelle commande ou ouvrir une texture du mod ou du jeu." },
  { sel: ".dock.left", title: "Tes textures", text: "Les textures de ton mod et celles du jeu. Double-clic pour ouvrir, clic droit pour plus d'options. Glisse les titres pour réorganiser les panneaux." },
  { sel: ".toolbar", title: "Les outils", text: "Pinceau, gomme, sélections, baguette magique, texte, tampon… Chaque outil a sa touche, modifiable dans Paramètres › Raccourcis." },
  { sel: ".workspace", title: "La zone de travail", text: "Molette pour zoomer, espace + glisser pour te déplacer. Le bouton 2D / 3D montre la texture sur le vrai modèle du jeu." },
  { sel: ".dock.right", title: "Calques et réglages", text: "Options de l'outil, calques, couleurs, faces du modèle et historique. Chaque panneau se replie ou se masque." },
  { sel: ".quick button.primary", title: "Enregistrer dans le mod", text: "Ctrl+S écrit la texture dans le dossier du mod. Appuie sur F5 dans le jeu pour la voir, ou active le rechargement automatique." },
  { sel: ".notif-btn", title: "Les notifications", text: "Tous les messages de la session restent ici, si tu en as manqué un." },
  { title: "À toi de jouer !", text: "Aide › Visite guidée relance ce tour. Bonne création !" },
];

export default function Tour({ onClose }: { onClose: () => void }) {
  const steps = useMemo(() => STEPS.filter((s) => !s.sel || document.querySelector(s.sel)), []);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref, 260);
  const step = steps[i];
  const last = i === steps.length - 1;

  useLayoutEffect(() => {
    const measure = () => {
      const el = step.sel ? document.querySelector(step.sel) : null;
      setRect(el ? el.getBoundingClientRect() : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" || e.key === "Enter") next();
      else if (e.key === "ArrowLeft") setI((v) => Math.max(0, v - 1));
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  const next = () => {
    if (last) {
      celebrate(innerWidth / 2, innerHeight / 2, 1.2);
      onClose();
    } else setI(i + 1);
  };

  const pad = 8;
  const hole = rect
    ? { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }
    : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };

  // Bulle : sous la zone si la place le permet, sinon au-dessus, sinon à côté.
  const W = 340;
  const bubble: React.CSSProperties = {};
  if (!rect) {
    bubble.left = innerWidth / 2 - W / 2;
    bubble.top = innerHeight / 2 - 90;
  } else if (rect.bottom + 200 < innerHeight) {
    bubble.top = rect.bottom + pad + 12;
    bubble.left = Math.min(Math.max(12, rect.left + rect.width / 2 - W / 2), innerWidth - W - 12);
  } else if (rect.top > 220) {
    bubble.top = rect.top - pad - 12 - 170;
    bubble.left = Math.min(Math.max(12, rect.left + rect.width / 2 - W / 2), innerWidth - W - 12);
  } else {
    bubble.top = Math.max(12, rect.top + rect.height / 2 - 90);
    bubble.left = rect.right + 20 + W < innerWidth ? rect.right + 20 : Math.max(12, rect.left - W - 20);
  }

  return (
    <div ref={ref} className="tour" onMouseDown={(e) => e.stopPropagation()}>
      <div className={`tour-hole ${rect ? "" : "none"}`} style={hole} />
      <div className="tour-bubble" style={{ ...bubble, width: W }} key={i}>
        <div className="tour-top">
          <span className="tour-count">
            <Sparkles size={13} /> {i + 1} / {steps.length}
          </span>
          <button className="icon" title={tr("Quitter la visite")} onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="tour-dots">
          {steps.map((_, k) => (
            <button key={k} className={k === i ? "on" : k < i ? "done" : ""} onClick={() => setI(k)} aria-label={String(k + 1)} />
          ))}
        </div>
        <div className="tour-actions">
          {i > 0 && (
            <button onClick={() => setI(i - 1)}>
              <ArrowLeft size={14} /> Précédent
            </button>
          )}
          <span className="grow" />
          <button className="primary" onClick={next}>
            {last ? "Terminer" : i === 0 ? "C'est parti" : "Suivant"} {!last && <ArrowRight size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}
