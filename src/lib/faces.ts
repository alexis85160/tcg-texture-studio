/** Faces d'un modèle 3D dans la texture : types et outils sans three.js. */

/** Zone d'une face dans la texture (UV de 0 à 1, v = 0 en bas). */
export interface UvFace {
  name: string;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Analyse de la face (orientation, netteté…), calculée par analyzeUv. */
  info?: FaceInfo;
}

/** Ce que l'on sait d'une face une fois le modèle analysé. */
export interface FaceInfo {
  /** Où pointe le « haut » de la face dans l'image : 0 = vers le haut, 90 = vers la droite, 180 = vers le bas, 270 = vers la gauche. */
  up: 0 | 90 | 180 | 270;
  /** La face apparaît retournée en miroir sur le modèle. */
  mirrored: boolean;
  /** Direction principale vers laquelle la face regarde. */
  facing: string;
  /** Surface en 3D (unités du modèle normalisé). */
  worldArea: number;
  /** Surface dans la texture (fraction de l'image). */
  uvArea: number;
  /** Netteté relative (1 = moyenne du modèle, < 0,5 = floue). */
  density: number;
  /** Centre de la face en 3D (coordonnées du monde). */
  center: [number, number, number];
  /** Direction moyenne de la face (normale, longueur 1). */
  normal: [number, number, number];
  /** Nombre de triangles. */
  triangles: number;
}

export const TEMPLATE_COLORS = ["#ff6b6b", "#4dabf7", "#69db7c", "#ffd43b", "#b197fc", "#ff922b", "#3bc9db", "#f783ac"];


/** Face qui contient le point UV (la plus petite si plusieurs se chevauchent). */
export function faceAt(faces: UvFace[], u: number, v: number): UvFace | null {
  let best: UvFace | null = null;
  let area = Infinity;
  const e = 1e-4;
  for (const f of faces) {
    if (u < f.u0 - e || u > f.u1 + e || v < f.v0 - e || v > f.v1 + e) continue;
    const a = (f.u1 - f.u0) * (f.v1 - f.v0);
    if (a < area) {
      area = a;
      best = f;
    }
  }
  return best;
}

/** Rectangle d'une face en pixels de l'image. */
export function faceRect(f: UvFace, w: number, h: number, flipY: boolean) {
  const ya = (flipY ? 1 - f.v1 : f.v0) * h;
  const yb = (flipY ? 1 - f.v0 : f.v1) * h;
  const x = Math.max(0, Math.floor(f.u0 * w));
  const y = Math.max(0, Math.floor(Math.min(ya, yb)));
  return { x, y, w: Math.max(1, Math.min(w, Math.ceil(f.u1 * w)) - x), h: Math.max(1, Math.min(h, Math.ceil(Math.max(ya, yb))) - y) };
}

/** Flèche qui montre où est le haut de la face dans l'image. */
export const UP_ARROW: Record<number, string> = { 0: "↑", 90: "→", 180: "↓", 270: "←" };

/** Explication en clair du sens de la face. */
export function orientationText(info: FaceInfo | undefined): string {
  if (!info) return "Sens inconnu";
  const sens =
    info.up === 0
      ? "À l'endroit : le haut de la face est en haut de l'image."
      : info.up === 180
        ? "À l'envers : le haut de la face est en bas de l'image. Peins la tête en bas."
        : `Couchée : le haut de la face est à ${info.up === 90 ? "droite" : "gauche"} dans l'image. Peins en tournant la tête de ce côté.`;
  return info.mirrored ? `${sens} En miroir : le texte doit être écrit à l'envers.` : sens;
}

export function sharpnessText(d: number): string {
  if (!d) return "";
  if (d < 0.5) return "Peu de pixels pour sa taille en 3D : elle paraîtra floue.";
  if (d > 2) return "Beaucoup de pixels pour sa taille en 3D : très nette.";
  return "Netteté normale.";
}
