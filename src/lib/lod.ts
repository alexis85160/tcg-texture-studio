/**
 * Phase 14 : niveau de détail (LOD) pour la vue 3D.
 * Les gros modèles reçoivent une version allégée (meshoptimizer), affichée
 * pendant qu'on tourne autour, puis on remet le modèle complet à l'arrêt.
 * Les UV ne changent pas : la texture reste à sa place.
 */
import * as THREE from "three";
import { MeshoptSimplifier } from "meshoptimizer";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** En dessous, le modèle est assez léger pour être affiché tel quel. */
export const LOD_MIN_TRIANGLES = 40_000;

export interface LodStats {
  full: number;
  light: number;
}

interface LodData {
  full: THREE.BufferGeometry;
  light: THREE.BufferGeometry;
}

function triangles(g: THREE.BufferGeometry) {
  return Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3);
}

function meshes(root: THREE.Object3D) {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry?.attributes?.position) out.push(m);
  });
  return out;
}

export function countTriangles(root: THREE.Object3D) {
  return meshes(root).reduce((n, m) => n + triangles(m.geometry), 0);
}

function simplifyGeometry(g: THREE.BufferGeometry, ratio: number): THREE.BufferGeometry | null {
  let src = g;
  if (!src.index) {
    try {
      src = mergeVertices(g);
    } catch {
      return null;
    }
  }
  const pos = src.attributes.position;
  const positions = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    positions[i * 3] = pos.getX(i);
    positions[i * 3 + 1] = pos.getY(i);
    positions[i * 3 + 2] = pos.getZ(i);
  }
  const index = Uint32Array.from(src.index!.array as ArrayLike<number>);
  const groups = src.groups.length ? src.groups : [{ start: 0, count: index.length, materialIndex: 0 }];
  const parts: Uint32Array[] = [];
  const newGroups: { start: number; count: number; materialIndex?: number }[] = [];
  let at = 0;
  for (const gr of groups) {
    const count = Math.min(gr.count, index.length - gr.start);
    if (count <= 0) continue;
    const sub = index.subarray(gr.start, gr.start + count);
    const target = Math.max(3, Math.floor((count * ratio) / 3) * 3);
    let res: Uint32Array = sub;
    if (count > 600) {
      try {
        // Bords des UV verrouillés : pas de trous ni de coutures qui glissent.
        res = MeshoptSimplifier.simplify(sub, positions, 3, target, 0.02, ["LockBorder"])[0];
      } catch {
        res = sub;
      }
    }
    parts.push(res);
    newGroups.push({ start: at, count: res.length, materialIndex: gr.materialIndex });
    at += res.length;
  }
  const all = new Uint32Array(at);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes)) out.setAttribute(name, attr);
  out.setIndex(new THREE.BufferAttribute(all, 1));
  if (src.groups.length) newGroups.forEach((gr) => out.addGroup(gr.start, gr.count, gr.materialIndex));
  out.boundingBox = g.boundingBox;
  out.boundingSphere = g.boundingSphere;
  return out;
}

/**
 * Prépare la version allégée des gros meshes. Renvoie null si le modèle est
 * déjà léger. `ratio` : part des triangles gardés (0,25 = un quart).
 */
export async function buildLod(root: THREE.Object3D, ratio = 0.25): Promise<LodStats | null> {
  const list = meshes(root);
  const full = list.reduce((n, m) => n + triangles(m.geometry), 0);
  if (full < LOD_MIN_TRIANGLES) return null;
  await MeshoptSimplifier.ready;
  let light = 0;
  for (const m of list) {
    const g = m.geometry as THREE.BufferGeometry;
    const n = triangles(g);
    if (n < 2000) {
      light += n;
      continue;
    }
    const lg = simplifyGeometry(g, ratio);
    if (!lg) {
      light += n;
      continue;
    }
    m.userData.lod = { full: g, light: lg } satisfies LodData;
    light += triangles(lg);
  }
  return { full, light };
}

/** Affiche la version allégée (true) ou complète (false). */
export function setLight(root: THREE.Object3D, on: boolean) {
  root.traverse((o) => {
    const lod = o.userData.lod as LodData | undefined;
    if (lod) (o as THREE.Mesh).geometry = on ? lod.light : lod.full;
  });
}

/** Libère les versions allégées (le modèle complet reste en place). */
export function disposeLod(root: THREE.Object3D) {
  root.traverse((o) => {
    const lod = o.userData.lod as LodData | undefined;
    if (lod) {
      (o as THREE.Mesh).geometry = lod.full;
      lod.light.dispose();
      delete o.userData.lod;
    }
  });
}
