// Lecture des meshes Unity exportés par AssetRipper (fichiers .asset en YAML).
//
// AssetRipper écrit les sommets en hexadécimal dans `_typelessdata`, avec la
// description des canaux (position, normale, UV…) dans `m_Channels`, et les
// indices dans `m_IndexBuffer`. On reconstruit une BufferGeometry three.js, avec
// un groupe par sous-mesh (un sous-mesh = un emplacement de matériau dans le jeu).

import * as THREE from "three";

interface Channel {
  stream: number;
  offset: number;
  format: number;
  dimension: number;
}

/** Taille en octets d'un composant, selon le format Unity 2019+. */
const FORMAT_SIZE = [4, 2, 1, 1, 2, 2, 1, 1, 2, 2, 4, 4];

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

function readComponent(view: DataView, pos: number, format: number): number {
  switch (format) {
    case 0:
      return view.getFloat32(pos, true);
    case 1:
      return halfToFloat(view.getUint16(pos, true));
    case 2:
      return view.getUint8(pos) / 255;
    case 3:
      return Math.max(-1, view.getInt8(pos) / 127);
    case 4:
      return view.getUint16(pos, true) / 65535;
    case 5:
      return Math.max(-1, view.getInt16(pos, true) / 32767);
    case 6:
      return view.getUint8(pos);
    case 7:
      return view.getInt8(pos);
    case 8:
      return view.getUint16(pos, true);
    case 9:
      return view.getInt16(pos, true);
    case 10:
      return view.getUint32(pos, true);
    default:
      return view.getInt32(pos, true);
  }
}

function halfToFloat(h: number): number {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const f = h & 0x03ff;
  let v: number;
  if (e === 0) v = (f / 1024) * Math.pow(2, -14);
  else if (e === 31) v = f ? NaN : Infinity;
  else v = (1 + f / 1024) * Math.pow(2, e - 15);
  return s ? -v : v;
}

function field(text: string, name: string): string | null {
  const m = text.match(new RegExp(`^\\s*${name}:[ \\t]*(.*)$`, "m"));
  return m ? m[1].trim() : null;
}

export interface UnityMeshInfo {
  name: string;
  geometry: THREE.BufferGeometry;
  subMeshCount: number;
}

/** Analyse le texte d'un fichier .asset de mesh Unity. */
export function parseUnityMesh(text: string): UnityMeshInfo {
  if (!/^Mesh:/m.test(text)) throw new Error("Ce fichier .asset n'est pas un mesh Unity.");
  const name = field(text, "m_Name") ?? "Mesh";
  const compression = Number(field(text, "m_MeshCompression") ?? 0);
  if (compression > 0) throw new Error("Mesh compressé : réexporte-le avec AssetRipper (option de mesh non compressé) ou en OBJ/GLB.");
  const streamPath = text.match(/m_StreamData:[\s\S]*?path:[ \t]*(\S*)/);
  const data = field(text, "_typelessdata") ?? "";
  if (!data && streamPath?.[1]) throw new Error("Les sommets de ce mesh sont dans un fichier séparé (.resS) : exporte-le en OBJ ou GLB.");

  const vertexCount = Number(field(text, "m_VertexCount") ?? 0);
  const indexFormat = Number(field(text, "m_IndexFormat") ?? 0);

  // Canaux : bloc « m_Channels: » suivi d'entrées « - stream / offset / format / dimension ».
  const chBlock = text.slice(text.indexOf("m_Channels:"), text.indexOf("m_DataSize:"));
  const channels: Channel[] = [];
  const re = /- stream: (\d+)\s+offset: (\d+)\s+format: (\d+)\s+dimension: (\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(chBlock))) channels.push({ stream: +m[1], offset: +m[2], format: +m[3], dimension: +m[4] & 0xf });

  // Disposition des flux : chacun commence aligné sur 16 octets.
  const streamCount = channels.reduce((n, c) => (c.dimension ? Math.max(n, c.stream + 1) : n), 0);
  const strides: number[] = [];
  for (let s = 0; s < streamCount; s++) {
    strides[s] = channels.filter((c) => c.stream === s && c.dimension).reduce((mx, c) => Math.max(mx, c.offset + c.dimension * FORMAT_SIZE[c.format]), 0);
  }
  const starts: number[] = [];
  let pos = 0;
  for (let s = 0; s < streamCount; s++) {
    starts[s] = pos;
    pos += strides[s] * vertexCount;
    pos = (pos + 15) & ~15;
  }

  const bytes = hexToBytes(data);
  const view = new DataView(bytes.buffer);
  const read = (ch: Channel, comps: number): Float32Array => {
    const out = new Float32Array(vertexCount * comps);
    const size = FORMAT_SIZE[ch.format];
    for (let v = 0; v < vertexCount; v++) {
      const base = starts[ch.stream] + v * strides[ch.stream] + ch.offset;
      for (let k = 0; k < comps; k++) out[v * comps + k] = k < ch.dimension ? readComponent(view, base + k * size, ch.format) : 0;
    }
    return out;
  };

  const geometry = new THREE.BufferGeometry();
  const posCh = channels[0];
  if (!posCh?.dimension) throw new Error("Mesh sans positions.");
  const positions = read(posCh, 3);
  // Unity est en repère main gauche : on inverse X (et l'ordre des triangles plus bas).
  for (let i = 0; i < positions.length; i += 3) positions[i] = -positions[i];
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  if (channels[1]?.dimension) {
    const n = read(channels[1], 3);
    for (let i = 0; i < n.length; i += 3) n[i] = -n[i];
    geometry.setAttribute("normal", new THREE.BufferAttribute(n, 3));
  }
  if (channels[4]?.dimension) geometry.setAttribute("uv", new THREE.BufferAttribute(read(channels[4], 2), 2));
  else throw new Error("Ce mesh n'a pas de coordonnées UV.");

  // Indices.
  const ib = hexToBytes(field(text, "m_IndexBuffer") ?? "");
  const iv = new DataView(ib.buffer);
  const isize = indexFormat === 1 ? 4 : 2;
  const subs = [...text.matchAll(/firstByte: (\d+)\s+indexCount: (\d+)\s+topology: (\d+)\s+baseVertex: (\d+)/g)].map((s) => ({
    firstByte: +s[1],
    indexCount: +s[2],
    topology: +s[3],
    baseVertex: +s[4],
  }));
  const indices: number[] = [];
  subs.forEach((s, si) => {
    const start = indices.length;
    const at = (k: number) => (isize === 4 ? iv.getUint32(s.firstByte + k * 4, true) : iv.getUint16(s.firstByte + k * 2, true)) + s.baseVertex;
    if (s.topology === 0) {
      for (let k = 0; k + 2 < s.indexCount; k += 3) indices.push(at(k), at(k + 2), at(k + 1));
    } else if (s.topology === 2) {
      // Quads : deux triangles chacun.
      for (let k = 0; k + 3 < s.indexCount; k += 4) indices.push(at(k), at(k + 2), at(k + 1), at(k), at(k + 3), at(k + 2));
    }
    geometry.addGroup(start, indices.length - start, si);
  });
  geometry.setIndex(indices);
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { name, geometry, subMeshCount: subs.length };
}
