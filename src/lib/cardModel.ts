// Modèle 3D d'une carte : face et dos texturés, tranche arrondie, reflet foil
// qui glisse quand on tourne autour de la carte.

import * as THREE from "three";

export interface CardModel {
  object: THREE.Group;
  front: THREE.Mesh;
  back: THREE.Mesh;
  foil: THREE.Mesh;
  frontTex: THREE.CanvasTexture;
  backTex: THREE.CanvasTexture;
  foilTex: THREE.CanvasTexture;
  setAspect: (aspect: number) => void;
  dispose: () => void;
}

function rainbowTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 4;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 512, 0);
  const hues = [0, 40, 70, 130, 190, 230, 280, 320, 360];
  hues.forEach((h, i) => grad.addColorStop(i / (hues.length - 1), `hsl(${h}, 100%, 62%)`));
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function roundedShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

const THICK = 0.008;

export function buildCardModel(): CardModel {
  const object = new THREE.Group();
  object.name = "Carte du jeu";
  const tex = () => {
    const t = new THREE.CanvasTexture(document.createElement("canvas"));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const frontTex = tex();
  const backTex = tex();
  const foilTex = tex();
  foilTex.colorSpace = THREE.NoColorSpace;

  const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, transparent: true, alphaTest: 0.5, roughness: 0.42, metalness: 0 });
  const backMat = new THREE.MeshStandardMaterial({ map: backTex, transparent: true, alphaTest: 0.5, roughness: 0.5 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xece7dc, roughness: 0.85 });
  const rainbow = rainbowTexture();
  const foilMat = new THREE.MeshBasicMaterial({
    map: rainbow,
    alphaMap: foilTex,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const front = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), frontMat);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backMat);
  const foil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), foilMat);
  const edge = new THREE.Mesh(new THREE.BufferGeometry(), edgeMat);
  front.userData.cardSide = "front";
  back.userData.cardSide = "back";
  front.userData.keepMaterial = back.userData.keepMaterial = foil.userData.keepMaterial = edge.userData.keepMaterial = true;
  foil.raycast = () => {};
  edge.raycast = () => {};
  back.rotation.y = Math.PI;
  for (const m of [front, back, edge]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  // Le reflet arc-en-ciel se décale selon l'angle de vue.
  foil.onBeforeRender = (_r, _s, cam) => {
    const dir = new THREE.Vector3();
    cam.getWorldPosition(dir);
    foil.worldToLocal(dir);
    rainbow.offset.x = dir.x * 0.55 + dir.y * 0.35;
    rainbow.repeat.x = 1.6;
  };
  object.add(edge, front, back, foil);

  const setAspect = (aspect: number) => {
    const h = 1;
    const w = aspect;
    front.geometry.dispose();
    back.geometry.dispose();
    foil.geometry.dispose();
    edge.geometry.dispose();
    front.geometry = new THREE.PlaneGeometry(w, h);
    back.geometry = new THREE.PlaneGeometry(w, h);
    foil.geometry = new THREE.PlaneGeometry(w, h);
    front.position.z = THICK / 2 + 0.0002;
    back.position.z = -THICK / 2 - 0.0002;
    foil.position.z = THICK / 2 + 0.0012;
    const g = new THREE.ExtrudeGeometry(roundedShape(w * 0.996, h * 0.997, w * 0.045), { depth: THICK, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -THICK / 2);
    edge.geometry = g;
  };
  setAspect(0.716);

  return {
    object,
    front,
    back,
    foil,
    frontTex,
    backTex,
    foilTex,
    setAspect,
    dispose: () => {
      [frontTex, backTex, foilTex, rainbow].forEach((t) => t.dispose());
      [frontMat, backMat, edgeMat, foilMat].forEach((m) => m.dispose());
      [front, back, foil, edge].forEach((m) => m.geometry.dispose());
    },
  };
}
