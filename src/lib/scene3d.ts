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
];

function boxAt(w: number, h: number, d: number, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** Fusionne des géométries en un seul mesh (chaque face garde des UV de 0 à 1). */
function merged(parts: THREE.BufferGeometry[]) {
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false)!;
}

export function builtinModel(id: string): ModelInfo {
  let geometry: THREE.BufferGeometry;
  switch (id) {
    case "card":
      geometry = new THREE.PlaneGeometry(0.63, 0.88);
      break;
    case "booster": {
      // Sachet légèrement bombé : un plan subdivisé dont le centre gonfle.
      const g = new THREE.PlaneGeometry(0.7, 1.1, 24, 36);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) / 0.35;
        const y = pos.getY(i) / 0.55;
        const bulge = Math.max(0, 1 - x * x) * Math.max(0, 1 - Math.pow(Math.abs(y), 6));
        pos.setZ(i, bulge * 0.05);
      }
      g.computeVertexNormals();
      geometry = g;
      break;
    }
    case "box":
      geometry = boxAt(0.7, 0.95, 0.35);
      break;
    case "display":
      // Présentoir ouvert : fond, côtés et devant bas.
      geometry = merged([
        boxAt(2, 0.05, 1.2, 0, 0, 0),
        boxAt(2, 0.8, 0.05, 0, 0.4, -0.575),
        boxAt(0.05, 0.8, 1.2, -0.975, 0.4, 0),
        boxAt(0.05, 0.8, 1.2, 0.975, 0.4, 0),
        boxAt(2, 0.3, 0.05, 0, 0.15, 0.575),
      ]);
      break;
    case "shelf": {
      const parts = [boxAt(0.05, 2, 0.5, -0.975, 1, 0), boxAt(0.05, 2, 0.5, 0.975, 1, 0), boxAt(2, 2, 0.03, 0, 1, -0.235)];
      for (let i = 0; i < 5; i++) parts.push(boxAt(1.9, 0.04, 0.5, 0, 0.05 + i * 0.47, 0));
      geometry = merged(parts);
      break;
    }
    case "poster":
      geometry = new THREE.PlaneGeometry(0.6, 0.9);
      break;
    case "table":
      geometry = merged([
        boxAt(1.6, 0.06, 0.9, 0, 0.75, 0),
        boxAt(0.06, 0.72, 0.06, -0.75, 0.36, -0.4),
        boxAt(0.06, 0.72, 0.06, 0.75, 0.36, -0.4),
        boxAt(0.06, 0.72, 0.06, -0.75, 0.36, 0.4),
        boxAt(0.06, 0.72, 0.06, 0.75, 0.36, 0.4),
      ]);
      break;
    case "wall":
    default:
      geometry = new THREE.PlaneGeometry(4, 2.5);
      break;
  }
  const mesh = new THREE.Mesh(geometry);
  const name = BUILTIN_MODELS.find((m) => m.id === id)?.name ?? id;
  return { object: mesh, flipY: true, name };
}

/** Charge un modèle depuis ses octets, selon l'extension. */
export async function loadModel(bytes: ArrayBuffer, fileName: string): Promise<ModelInfo> {
  const ext = fileName.split(".").pop()?.toLowerCase();
  const name = fileName.replace(/\.[^.]+$/, "");
  if (ext === "obj") {
    const obj = new OBJLoader().parse(new TextDecoder().decode(bytes));
    return { object: obj, flipY: true, name };
  }
  if (ext === "glb" || ext === "gltf") {
    const gltf = await new GLTFLoader().parseAsync(bytes, "");
    return { object: gltf.scene, flipY: false, name };
  }
  if (ext === "fbx") {
    const fbx = new FBXLoader().parse(bytes, "");
    return { object: fbx, flipY: true, name };
  }
  throw new Error(`Format non pris en charge : .${ext} (OBJ, GLB, GLTF ou FBX).`);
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
}

/** Analyse les UV de tous les meshes : arêtes, coutures. */
export function analyzeUv(object: THREE.Object3D, maxTriangles = 200_000): UvLayout {
  const edges: number[] = [];
  const seams: number[] = [];
  const seams3d: UvLayout["seams3d"] = [];
  let triangles = 0;

  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry as THREE.BufferGeometry;
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    if (!pos || !uv) return;
    const index = g.index;
    const count = index ? index.count : pos.count;
    const q = (v: number) => Math.round(v * 1e4);
    const vkey = (i: number) => `${q(pos.getX(i))},${q(pos.getY(i))},${q(pos.getZ(i))}`;
    const seen = new Map<string, { u0: number; v0: number; u1: number; v1: number; a: number; b: number; seam: boolean }>();

    for (let t = 0; t + 2 < count && triangles < maxTriangles; t += 3, triangles++) {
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

  return { edges: new Float32Array(edges), seams: new Float32Array(seams), seams3d, triangles };
}
