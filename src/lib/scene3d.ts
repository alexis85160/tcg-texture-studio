// Modèles 3D et outils UV pour la vue 3D.
//
// Les modèles intégrés sont des formes simples qui reprennent les objets du jeu
// (carte, booster, box…). Pour coller exactement au jeu, on importe les vrais
// modèles : les OBJ du dossier `objects_meshes` de TextureReplacer, ou des
// GLB/FBX extraits avec AssetRipper.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { faceAt, TEMPLATE_COLORS, type UvFace } from "./faces";

export { faceAt, faceRect, TEMPLATE_COLORS, UP_ARROW, type FaceInfo, type UvFace } from "./faces";

export interface ModelInfo {
  object: THREE.Object3D;
  /**
   * Convention de la texture : true pour OBJ/FBX et les formes intégrées
   * (v = 0 en bas de l'image), false pour glTF (v = 0 en haut).
   */
  flipY: boolean;
  name: string;
}

export const BUILTIN_MODELS: { id: string; name: string }[] = [
  { id: "card", name: "Carte" },
  { id: "booster", name: "Booster" },
  { id: "box", name: "Box de cartes" },
  { id: "display", name: "Display" },
  { id: "shelf", name: "Étagère" },
  { id: "poster", name: "Poster" },
  { id: "table", name: "Table" },
  { id: "wall", name: "Mur" },
  { id: "deckbox", name: "Deck box" },
  { id: "playmat", name: "Tapis de jeu" },
  { id: "sign", name: "Enseigne" },
  { id: "pricetag", name: "Étiquette de prix" },
];


/** Pièce en cours de construction : géométrie en UV « locales » (en unités du monde). */
interface Part {
  geometry: THREE.BufferGeometry;
  w: number;
  h: number;
  faces: UvFace[];
}

/** Recopie les UV d'une face (0 à 1) dans le rectangle donné. */
function mapFaceUv(uv: THREE.BufferAttribute, start: number, count: number, x: number, y: number, w: number, h: number) {
  for (let i = start; i < start + count; i++) uv.setXY(i, x + uv.getX(i) * w, y + uv.getY(i) * h);
}

/**
 * Pavé déplié en croix, comme le patron d'une boîte en carton :
 *
 *            [ dessus ]
 *   [gauche][  face  ][droite][  dos  ]
 *            [dessous ]
 *
 * Chaque face a sa propre zone dans la texture, avec des bords qui se suivent.
 */
function crossBox(name: string, w: number, h: number, d: number, x = 0, y = 0, z = 0): Part {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Ordre des faces de BoxGeometry : +x, -x, +y, -y, +z, -z (4 sommets chacune).
  const rects: [string, number, number, number, number][] = [
    ["droite", d + w, d, d, h],
    ["gauche", 0, d, d, h],
    ["dessus", d, d + h, w, d],
    ["dessous", d, 0, w, d],
    ["face", d, d, w, h],
    ["dos", 2 * d + w, d, w, h],
  ];
  rects.forEach(([, rx, ry, rw, rh], f) => mapFaceUv(uv, f * 4, 4, rx, ry, rw, rh));
  g.translate(x, y, z);
  const faces = rects.map(([n, rx, ry, rw, rh]) => ({ name: `${name} · ${n}`, u0: rx, v0: ry, u1: rx + rw, v1: ry + rh }));
  return { geometry: g.toNonIndexed(), w: 2 * d + 2 * w, h: h + 2 * d, faces };
}

/** Plan simple (une seule face visible). */
function planePart(name: string, w: number, h: number, segX = 1, segY = 1): Part {
  const g = new THREE.PlaneGeometry(w, h, segX, segY);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  mapFaceUv(uv, 0, uv.count, 0, 0, w, h);
  return { geometry: g.toNonIndexed(), w, h, faces: [{ name, u0: 0, v0: 0, u1: w, v1: h }] };
}

/** Décale les UV locales d'une pièce. */
function offsetPart(p: Part, dx: number, dy: number) {
  const uv = p.geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + dx, uv.getY(i) + dy);
  p.faces = p.faces.map((f) => ({ ...f, u0: f.u0 + dx, u1: f.u1 + dx, v0: f.v0 + dy, v1: f.v1 + dy }));
}

/**
 * Range toutes les pièces dans la texture sans chevauchement (rangement par
 * étagères), avec une échelle unique pour garder les proportions, puis ramène
 * les UV entre 0 et 1.
 */
function packParts(parts: Part[], gapRatio = 0.02): { geometry: THREE.BufferGeometry; faces: UvFace[] } {
  const area = parts.reduce((s, p) => s + p.w * p.h, 0);
  const maxW = Math.max(...parts.map((p) => p.w));
  const gap = Math.sqrt(area) * gapRatio;
  const rowWidth = Math.max(maxW, Math.sqrt(area) * 1.15);
  const order = [...parts].sort((a, b) => b.h - a.h);
  let x = 0;
  let y = 0;
  let rowH = 0;
  let usedW = 0;
  for (const p of order) {
    if (x > 0 && x + p.w > rowWidth) {
      y += rowH + gap;
      x = 0;
      rowH = 0;
    }
    offsetPart(p, x, y);
    x += p.w + gap;
    usedW = Math.max(usedW, x - gap);
    rowH = Math.max(rowH, p.h);
  }
  const usedH = y + rowH;
  const scale = 1 / Math.max(usedW, usedH);
  const faces: UvFace[] = [];
  for (const p of parts) {
    const uv = p.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * scale, uv.getY(i) * scale);
    for (const f of p.faces) faces.push({ ...f, u0: f.u0 * scale, v0: f.v0 * scale, u1: f.u1 * scale, v1: f.v1 * scale });
  }
  const geometry = parts.length === 1 ? parts[0].geometry : mergeGeometries(parts.map((p) => p.geometry), false)!;
  return { geometry, faces };
}

/** Sachet de booster bombé : face avant et dos, chacun sur sa moitié de texture. */
function boosterParts(): Part[] {
  const make = (name: string, back: boolean): Part => {
    const w = 0.7;
    const h = 1.1;
    const g = new THREE.PlaneGeometry(w, h, 24, 36);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / (w / 2);
      const y = pos.getY(i) / (h / 2);
      const bulge = Math.max(0, 1 - x * x) * Math.max(0, 1 - Math.pow(Math.abs(y), 6));
      pos.setZ(i, 0.002 + bulge * 0.05);
    }
    // Normales lisses calculées tant que la grille est indexée.
    g.computeVertexNormals();
    if (back) g.rotateY(Math.PI);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    mapFaceUv(uv, 0, uv.count, 0, 0, w, h);
    return { geometry: g.toNonIndexed(), w, h, faces: [{ name, u0: 0, v0: 0, u1: w, v1: h }] };
  };
  return [make("Booster · face", false), make("Booster · dos", true)];
}

export function builtinModel(id: string): ModelInfo {
  let parts: Part[];
  switch (id) {
    case "card":
      parts = [crossBox("Carte", 0.63, 0.88, 0.004)];
      break;
    case "booster":
      parts = boosterParts();
      break;
    case "box":
      parts = [crossBox("Box", 0.7, 0.95, 0.35)];
      break;
    case "display":
      // Présentoir ouvert : fond, arrière, côtés et devant bas.
      parts = [
        crossBox("Fond", 2, 0.05, 1.2, 0, 0, 0),
        crossBox("Arrière", 2, 0.8, 0.05, 0, 0.4, -0.575),
        crossBox("Côté gauche", 0.05, 0.8, 1.2, -0.975, 0.4, 0),
        crossBox("Côté droit", 0.05, 0.8, 1.2, 0.975, 0.4, 0),
        crossBox("Devant", 2, 0.3, 0.05, 0, 0.15, 0.575),
      ];
      break;
    case "shelf": {
      parts = [
        crossBox("Montant gauche", 0.05, 2, 0.5, -0.975, 1, 0),
        crossBox("Montant droit", 0.05, 2, 0.5, 0.975, 1, 0),
        crossBox("Fond", 2, 2, 0.03, 0, 1, -0.235),
      ];
      for (let i = 0; i < 5; i++) parts.push(crossBox(`Planche ${i + 1}`, 1.9, 0.04, 0.5, 0, 0.05 + i * 0.47, 0));
      break;
    }
    case "poster":
      parts = [planePart("Poster", 0.6, 0.9)];
      break;
    case "table":
      parts = [
        crossBox("Plateau", 1.6, 0.06, 0.9, 0, 0.75, 0),
        crossBox("Pied 1", 0.06, 0.72, 0.06, -0.75, 0.36, -0.4),
        crossBox("Pied 2", 0.06, 0.72, 0.06, 0.75, 0.36, -0.4),
        crossBox("Pied 3", 0.06, 0.72, 0.06, -0.75, 0.36, 0.4),
        crossBox("Pied 4", 0.06, 0.72, 0.06, 0.75, 0.36, 0.4),
      ];
      break;
    case "deckbox":
      parts = [crossBox("Deck box", 0.36, 0.48, 0.3)];
      break;
    case "playmat":
      parts = [planePart("Tapis", 2.4, 1.4)];
      break;
    case "sign":
      parts = [crossBox("Enseigne", 2.4, 0.6, 0.08)];
      break;
    case "pricetag":
      parts = [planePart("Étiquette", 1, 0.5)];
      break;
    case "wall":
    default:
      parts = [planePart("Mur", 4, 2.5)];
      break;
  }
  const { geometry, faces } = packParts(parts);
  geometry.userData.faces = faces;
  const mesh = new THREE.Mesh(geometry);
  const name = BUILTIN_MODELS.find((m) => m.id === id)?.name ?? id;
  return { object: mesh, flipY: true, name };
}

/** Charge un modèle depuis ses octets, selon l'extension. */
export async function loadModel(bytes: ArrayBuffer, fileName: string): Promise<ModelInfo> {
  const ext = fileName.split(".").pop()?.toLowerCase();
  const name = fileName.replace(/\.[^.]+$/, "");
  if (ext === "asset") {
    const { parseUnityMesh } = await import("./unityMesh");
    const m = parseUnityMesh(new TextDecoder().decode(bytes));
    // Dans Unity, l'avant des objets regarde vers -Z : on le tourne vers la caméra.
    m.geometry.rotateY(Math.PI);
    return { object: new THREE.Mesh(m.geometry), flipY: true, name: m.name };
  }
  if (ext === "obj") {
    const obj = new OBJLoader().parse(new TextDecoder().decode(bytes));
    return { object: obj, flipY: true, name };
  }
  if (ext === "glb" || ext === "gltf") {
    const gltf = await new GLTFLoader().parseAsync(bytes, "");
    gltf.scene.userData.gltf = true;
    return { object: gltf.scene, flipY: false, name };
  }
  if (ext === "fbx") {
    const fbx = new FBXLoader().parse(bytes, "");
    return { object: fbx, flipY: true, name };
  }
  throw new Error(`Format non pris en charge : .${ext} (OBJ, GLB, GLTF, FBX ou mesh Unity .asset).`);
}

/** Centre le modèle et le met à une taille d'environ 1,5 unité. */
export function normalize(object: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3()).length() || 1;
  const center = box.getCenter(new THREE.Vector3());
  const scale = 1.8 / size;
  object.scale.multiplyScalar(scale);
  object.position.sub(center.multiplyScalar(scale));
  return object;
}

export interface UvLayout {
  /** Segments en coordonnées UV : x0, y0, x1, y1, … */
  edges: Float32Array;
  /** Segments de couture (UV discontinues pour une même arête 3D). */
  seams: Float32Array;
  /** Coutures en 3D (pour l'affichage sur le modèle), en coordonnées locales du mesh. */
  seams3d: { mesh: THREE.Mesh; positions: Float32Array }[];
  triangles: number;
  /** Zones nommées des faces (modèles intégrés). */
  faces: UvFace[];
}

/** Analyse les UV de tous les meshes : arêtes, coutures. */
export function analyzeUv(object: THREE.Object3D, maxTriangles = 200_000): UvLayout {
  const edges: number[] = [];
  const seams: number[] = [];
  const seams3d: UvLayout["seams3d"] = [];
  const faces: UvFace[] = [];
  let triangles = 0;

  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry as THREE.BufferGeometry;
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    if (!pos || !uv) return;
    if (Array.isArray(g.userData.faces)) faces.push(...g.userData.faces);
    else faces.push(...detectFaces(mesh, maxTriangles));
    const index = g.index;
    // Modèle du jeu : seul le sous-mesh qui porte la texture compte.
    const range = slotRange(mesh);
    const count = range ? range.start + range.count : index ? index.count : pos.count;
    const q = (v: number) => Math.round(v * 1e4);
    const vkey = (i: number) => `${q(pos.getX(i))},${q(pos.getY(i))},${q(pos.getZ(i))}`;
    const seen = new Map<string, { u0: number; v0: number; u1: number; v1: number; a: number; b: number; seam: boolean }>();

    for (let t = range?.start ?? 0; t + 2 < count && triangles < maxTriangles; t += 3, triangles++) {
      const ids = index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2];
      for (let e = 0; e < 3; e++) {
        const a = ids[e];
        const b = ids[(e + 1) % 3];
        const ka = vkey(a);
        const kb = vkey(b);
        const [first, second] = ka < kb ? [a, b] : [b, a];
        const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        const u0 = uv.getX(first);
        const v0 = uv.getY(first);
        const u1 = uv.getX(second);
        const v1 = uv.getY(second);
        const prev = seen.get(key);
        if (!prev) {
          seen.set(key, { u0, v0, u1, v1, a: first, b: second, seam: false });
          edges.push(u0, v0, u1, v1);
        } else if (!prev.seam) {
          const same = Math.abs(prev.u0 - u0) + Math.abs(prev.v0 - v0) + Math.abs(prev.u1 - u1) + Math.abs(prev.v1 - v1) < 1e-4;
          if (!same) {
            prev.seam = true;
            edges.push(u0, v0, u1, v1);
          }
        }
      }
    }
    const p3: number[] = [];
    for (const s of seen.values()) {
      if (!s.seam) continue;
      seams.push(s.u0, s.v0, s.u1, s.v1);
      p3.push(pos.getX(s.a), pos.getY(s.a), pos.getZ(s.a), pos.getX(s.b), pos.getY(s.b), pos.getZ(s.b));
    }
    if (p3.length) seams3d.push({ mesh, positions: new Float32Array(p3) });
  });

  analyzeFaces(object, faces);
  return { edges: new Float32Array(edges), seams: new Float32Array(seams), seams3d, triangles, faces };
}



/**
 * Pour chaque face : sens du « haut » dans l'image, miroir, direction, netteté
 * et centre en 3D. On parcourt les triangles et on les range dans la face qui
 * contient leur centre UV.
 */
function analyzeFaces(object: THREE.Object3D, faces: UvFace[], maxTriangles = 200_000) {
  if (!faces.length) return;
  object.updateMatrixWorld(true);
  interface Acc { up: THREE.Vector2; mirror: number; world: number; uv: number; c: THREE.Vector3; n: THREE.Vector3; tris: number }
  const acc = new Map<UvFace, Acc>();
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), U = new THREE.Vector3();
  let count = 0;
  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.keepMaterial) return;
    const g = mesh.geometry as THREE.BufferGeometry;
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    if (!pos || !uv) return;
    const index = g.index;
    const range = slotRange(mesh) ?? { start: 0, count: index ? index.count : pos.count };
    const vid = (k: number) => (index ? index.getX(k) : k);
    for (let t = range.start; t + 2 < range.start + range.count && count < maxTriangles; t += 3, count++) {
      const i0 = vid(t), i1 = vid(t + 1), i2 = vid(t + 2);
      const u0 = uv.getX(i0), v0 = uv.getY(i0);
      const du1 = uv.getX(i1) - u0, dv1 = uv.getY(i1) - v0;
      const du2 = uv.getX(i2) - u0, dv2 = uv.getY(i2) - v0;
      const f = faceAt(faces, u0 + (du1 + du2) / 3, v0 + (dv1 + dv2) / 3);
      if (!f) continue;
      p0.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
      p1.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
      p2.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
      e1.subVectors(p1, p0);
      e2.subVectors(p2, p0);
      n.crossVectors(e1, e2);
      const area = n.length() / 2;
      if (area < 1e-12) continue;
      n.normalize();
      // « Haut » du monde, ou vers l'arrière pour les faces horizontales (dessus, dessous).
      U.set(0, 1, 0);
      if (Math.abs(n.y) > 0.7) U.set(0, 0, -Math.sign(n.y));
      U.addScaledVector(n, -U.dot(n));
      // U = s·e1 + t·e2 → déplacement UV correspondant.
      const a11 = e1.dot(e1), a12 = e1.dot(e2), a22 = e2.dot(e2);
      const b1 = U.dot(e1), b2 = U.dot(e2);
      const det = a11 * a22 - a12 * a12;
      if (Math.abs(det) < 1e-18) continue;
      const s = (b1 * a22 - b2 * a12) / det;
      const tt = (a11 * b2 - a12 * b1) / det;
      let a = acc.get(f);
      if (!a) acc.set(f, (a = { up: new THREE.Vector2(), mirror: 0, world: 0, uv: 0, c: new THREE.Vector3(), n: new THREE.Vector3(), tris: 0 }));
      const duv = new THREE.Vector2(s * du1 + tt * du2, s * dv1 + tt * dv2);
      if (duv.lengthSq() > 0) a.up.addScaledVector(duv.normalize(), area);
      a.mirror += Math.sign(du1 * dv2 - du2 * dv1) * area;
      a.world += area;
      a.uv += Math.abs(du1 * dv2 - du2 * dv1) / 2;
      a.c.addScaledVector(p0.add(p1).add(p2).divideScalar(3), area);
      a.n.addScaledVector(n, area);
      a.tris++;
    }
  });
  const flipY = !object.userData.gltf;
  const dens: number[] = [];
  for (const [f, a] of acc) {
    // Dans l'image, y descend : v vers le haut si flipY (OBJ, formes intégrées).
    const dx = a.up.x;
    const dy = flipY ? -a.up.y : a.up.y;
    const ang = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const up = ((((Math.round(ang / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    const nn = a.n.clone().normalize();
    let facing = "Zone";
    let best = 0.55;
    for (const [d, name] of DIRECTIONS) {
      const k = nn.dot(d);
      if (k > best) {
        best = k;
        facing = name;
      }
    }
    f.info = {
      up,
      mirrored: flipY ? a.mirror < 0 : a.mirror > 0,
      facing,
      worldArea: a.world,
      uvArea: a.uv,
      density: a.world > 0 ? Math.sqrt(a.uv / a.world) : 0,
      center: [a.c.x / a.world, a.c.y / a.world, a.c.z / a.world],
      normal: [nn.x, nn.y, nn.z],
      triangles: a.tris,
    };
    dens.push(f.info.density);
  }
  dens.sort((x, y) => x - y);
  const med = dens[Math.floor(dens.length / 2)] || 1;
  for (const f of faces) if (f.info) f.info.density = Math.round((f.info.density / med) * 100) / 100;
}


/**
 * Dessine le gabarit des faces : chaque zone colorée et nommée, pour savoir
 * où peindre chaque face du modèle dans l'image 2D.
 */
export function drawUvTemplate(ctx: CanvasRenderingContext2D, w: number, h: number, layout: UvLayout, flipY: boolean) {
  const Y = (v: number) => (flipY ? 1 - v : v) * h;
  layout.faces.forEach((f, i) => {
    const x = f.u0 * w;
    const y = Math.min(Y(f.v0), Y(f.v1));
    const rw = (f.u1 - f.u0) * w;
    const rh = Math.abs(Y(f.v1) - Y(f.v0));
    const color = TEMPLATE_COLORS[i % TEMPLATE_COLORS.length];
    ctx.fillStyle = color + "55";
    ctx.fillRect(x, y, rw, rh);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, Math.round(Math.min(w, h) / 512));
    ctx.strokeRect(x + 0.5, y + 0.5, rw - 1, rh - 1);
    const size = Math.min(rh * 0.3, rw / Math.max(4, f.name.length * 0.6), Math.min(w, h) / 20);
    if (size >= 6) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = size / 6;
      ctx.font = `600 ${size}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeText(f.name, x + rw / 2, y + rh / 2);
      ctx.fillText(f.name, x + rw / 2, y + rh / 2);
    }
  });
  if (!layout.faces.length) {
    // Modèle importé : on trace seulement les arêtes UV.
    ctx.strokeStyle = "#33e1ff";
    ctx.lineWidth = Math.max(1, Math.round(Math.min(w, h) / 1024));
    ctx.beginPath();
    const e = layout.edges;
    for (let i = 0; i + 3 < e.length; i += 4) {
      ctx.moveTo(e[i] * w, Y(e[i + 1]));
      ctx.lineTo(e[i + 2] * w, Y(e[i + 3]));
    }
    ctx.stroke();
  }
}

/** Plage d'indices du sous-mesh qui porte la texture (modèles du jeu), sinon null. */
function slotRange(mesh: THREE.Mesh): { start: number; count: number } | null {
  const slot = mesh.userData.slot;
  if (typeof slot !== "number") return null;
  const g = (mesh.geometry as THREE.BufferGeometry).groups.find((x) => x.materialIndex === slot);
  return g ? { start: g.start, count: g.count } : null;
}

const DIRECTIONS: [THREE.Vector3, string][] = [
  [new THREE.Vector3(0, 0, 1), "Avant"],
  [new THREE.Vector3(0, 0, -1), "Arrière"],
  [new THREE.Vector3(0, 1, 0), "Dessus"],
  [new THREE.Vector3(0, -1, 0), "Dessous"],
  [new THREE.Vector3(1, 0, 0), "Droite"],
  [new THREE.Vector3(-1, 0, 0), "Gauche"],
];

/**
 * Détecte les faces d'un modèle à partir de ses UV : chaque « île » UV (groupe
 * de triangles reliés dans la texture) devient une face, nommée selon la
 * direction vers laquelle elle regarde (avant, dessus, gauche…).
 */
export function detectFaces(mesh: THREE.Mesh, maxTriangles = 200_000): UvFace[] {
  const g = mesh.geometry as THREE.BufferGeometry;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  if (!pos || !uv) return [];
  const index = g.index;
  const range = slotRange(mesh) ?? { start: 0, count: index ? index.count : pos.count };
  const triCount = Math.min(Math.floor(range.count / 3), maxTriangles);
  const vid = (k: number) => (index ? index.getX(k) : k);
  const q = (v: number) => Math.round(v * 1e4);
  const vkey = (i: number) => `${q(pos.getX(i))},${q(pos.getY(i))},${q(pos.getZ(i))},${q(uv.getX(i))},${q(uv.getY(i))}`;

  // Union-find des triangles qui partagent une arête (mêmes positions et mêmes UV).
  const parent = new Int32Array(triCount).map((_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  const edgeOwner = new Map<string, number>();
  for (let t = 0; t < triCount; t++) {
    const base = range.start + t * 3;
    const keys = [vkey(vid(base)), vkey(vid(base + 1)), vkey(vid(base + 2))];
    for (let e = 0; e < 3; e++) {
      const a = keys[e];
      const b = keys[(e + 1) % 3];
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      const o = edgeOwner.get(k);
      if (o === undefined) edgeOwner.set(k, t);
      else parent[find(t)] = find(o);
    }
  }

  interface Island { u0: number; v0: number; u1: number; v1: number; area: number; normal: THREE.Vector3 }
  const islands = new Map<number, Island>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) {
    const base = range.start + t * 3;
    const i0 = vid(base), i1 = vid(base + 1), i2 = vid(base + 2);
    const root = find(t);
    let isl = islands.get(root);
    if (!isl) islands.set(root, (isl = { u0: Infinity, v0: Infinity, u1: -Infinity, v1: -Infinity, area: 0, normal: new THREE.Vector3() }));
    for (const i of [i0, i1, i2]) {
      isl.u0 = Math.min(isl.u0, uv.getX(i));
      isl.u1 = Math.max(isl.u1, uv.getX(i));
      isl.v0 = Math.min(isl.v0, uv.getY(i));
      isl.v1 = Math.max(isl.v1, uv.getY(i));
    }
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    n.subVectors(c, b).cross(a.clone().sub(b));
    isl.normal.add(n);
    const du1 = uv.getX(i1) - uv.getX(i0), dv1 = uv.getY(i1) - uv.getY(i0);
    const du2 = uv.getX(i2) - uv.getX(i0), dv2 = uv.getY(i2) - uv.getY(i0);
    isl.area += Math.abs(du1 * dv2 - du2 * dv1) / 2;
  }

  const label = (normal: THREE.Vector3) => {
    const dir = normal.lengthSq() > 0 ? normal.clone().normalize() : new THREE.Vector3();
    let best = "Zone";
    let score = 0.55;
    for (const [d, name] of DIRECTIONS) {
      const s = dir.dot(d);
      if (s > score) {
        score = s;
        best = name;
      }
    }
    return best;
  };

  // Plusieurs faces 3D peuvent partager la même zone de texture (avant et
  // arrière d'une boîte, emplacements répétés d'un présentoir) : on les regroupe.
  const groups = new Map<string, { u0: number; v0: number; u1: number; v1: number; area: number; labels: Map<string, number> }>();
  const r2 = (x: number) => Math.round(x * 100);
  for (const i of islands.values()) {
    if (!Number.isFinite(i.u0)) continue;
    const key = `${r2(i.u0)},${r2(i.v0)},${r2(i.u1)},${r2(i.v1)}`;
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { u0: i.u0, v0: i.v0, u1: i.u1, v1: i.v1, area: 0, labels: new Map() }));
    gr.area = Math.max(gr.area, i.area);
    const l = label(i.normal);
    gr.labels.set(l, (gr.labels.get(l) ?? 0) + i.area);
  }
  const list = [...groups.values()];
  const total = list.reduce((s, i) => s + i.area, 0) || 1;
  const kept = list
    .filter((i) => i.area / total > 0.004)
    .sort((x, y) => y.area - x.area)
    .slice(0, 40);
  const counts = new Map<string, number>();
  return kept.map((i) => {
    const names = [...i.labels.entries()].sort((x, y) => y[1] - x[1]).map(([n]) => n).filter((n) => n !== "Zone");
    const base = names.length === 0 || names.length > 3 ? "Zone" : names.join(" / ");
    const k = (counts.get(base) ?? 0) + 1;
    counts.set(base, k);
    const name = k > 1 || base === "Zone" ? `${base} ${k}` : base;
    return { name, u0: i.u0, v0: i.v0, u1: i.u1, v1: i.v1 };
  });
}
