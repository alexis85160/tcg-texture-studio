/**
 * Phase 15 : profils utilisateur. Un profil garde tous les réglages
 * (paramètres, thème, raccourcis, disposition des panneaux, vue 3D, réglages
 * des effets et du PBR). Pratique pour plusieurs personnes sur un même PC, ou
 * pour passer d'un poste de travail « peinture » à un poste « 3D ».
 */

export const PROFILE_KEYS = ["ttsu.settings", "ttsu.dockLayout", "ttsu.viewer3d", "ttsu.effects", "ttsu.filters", "ttsu.pbr"];
const KEY = "ttsu.profiles";
const CURRENT = "ttsu.profile";

export interface Profile {
  id: string;
  name: string;
  created: number;
  data: Record<string, string | null>;
}

export function loadProfiles(): Profile[] {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
}

function store(list: Profile[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function currentProfile(): string | null {
  return localStorage.getItem(CURRENT);
}

function snapshot(): Record<string, string | null> {
  return Object.fromEntries(PROFILE_KEYS.map((k) => [k, localStorage.getItem(k)]));
}

/** Enregistre les réglages actuels sous ce nom (remplace un profil du même nom). */
export function saveProfile(name: string): Profile {
  const list = loadProfiles();
  const old = list.find((p) => p.name.toLowerCase() === name.toLowerCase());
  const p: Profile = { id: old?.id ?? `p${Date.now()}`, name, created: Date.now(), data: snapshot() };
  store(old ? list.map((x) => (x.id === old.id ? p : x)) : [...list, p]);
  localStorage.setItem(CURRENT, p.name);
  return p;
}

/** Remet les réglages du profil, puis recharge l'interface. */
export function applyProfile(p: Profile) {
  // Le profil quitté garde ses derniers réglages.
  const cur = currentProfile();
  if (cur && cur !== p.name && loadProfiles().some((x) => x.name === cur)) saveProfile(cur);
  for (const k of PROFILE_KEYS) {
    const v = p.data[k];
    if (v === null || v === undefined) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  }
  localStorage.setItem(CURRENT, p.name);
  location.reload();
}

export function deleteProfile(id: string) {
  const list = loadProfiles();
  const p = list.find((x) => x.id === id);
  store(list.filter((x) => x.id !== id));
  if (p && currentProfile() === p.name) localStorage.removeItem(CURRENT);
}

export const profileToJson = (p: Profile) => JSON.stringify({ app: "TCG Texture Studio", profile: { name: p.name, data: p.data } }, null, 2);

export function profileFromJson(text: string): Profile {
  const d = JSON.parse(text);
  const p = d?.profile;
  if (!p || typeof p.name !== "string" || typeof p.data !== "object") throw new Error("Ce fichier n'est pas un profil.");
  const data: Record<string, string | null> = {};
  for (const k of PROFILE_KEYS) data[k] = typeof p.data[k] === "string" ? p.data[k] : null;
  const list = loadProfiles();
  const prof: Profile = { id: `p${Date.now()}`, name: p.name, created: Date.now(), data };
  store([...list.filter((x) => x.name !== p.name), prof]);
  return prof;
}
