// Diagnostic (1.0) : garde les dernières erreurs de la session et prépare un
// rapport à joindre à un signalement de bug. Rien n'est envoyé tout seul :
// le rapport est copié, ou ouvert dans une page GitHub que l'utilisateur relit.

import { openUrl } from "@tauri-apps/plugin-opener";
import { gpuInfo } from "./gpu";
import { loadSettings, settingsToJson } from "./settings";

export const REPO_URL = "https://github.com/alexis85160/tcg-texture-studio";

interface LoggedError {
  at: number;
  message: string;
}

const errors: LoggedError[] = [];

export function logError(message: string) {
  errors.push({ at: Date.now(), message: message.slice(0, 600) });
  if (errors.length > 20) errors.shift();
}

let installed = false;
export function installErrorLog() {
  if (installed) return;
  installed = true;
  window.addEventListener("error", (e) => logError(`${e.message} (${e.filename?.split("/").pop()}:${e.lineno})`));
  window.addEventListener("unhandledrejection", (e) => logError(`Promesse rejetée : ${String(e.reason?.stack ?? e.reason)}`));
}

export function recentErrors(): LoggedError[] {
  return [...errors];
}

/** Rapport texte, sans chemin personnel ni jeton. */
export async function buildReport(extra = ""): Promise<string> {
  let gpu = "inconnue";
  try {
    const g = await Promise.race([gpuInfo(), new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
    if (g) gpu = g.ok ? g.name || "WebGPU" : "WebGPU indisponible";
  } catch {
    /* rien */
  }
  let settings = "";
  try {
    const s = JSON.parse(settingsToJson(loadSettings()));
    // Les chemins peuvent contenir le nom de la session Windows : on les masque.
    for (const k of Object.keys(s)) if (typeof s[k] === "string" && /[\\/]/.test(s[k]) && /[A-Za-z]:|\\\\|^\//.test(s[k])) s[k] = "(chemin masqué)";
    settings = JSON.stringify(s, null, 1);
  } catch {
    settings = "(illisible)";
  }
  const errs = errors.length
    ? errors.map((e) => `- ${new Date(e.at).toLocaleTimeString()} ${e.message.replace(/[A-Za-z]:\\Users\\[^\\]+/g, "C:\\Users\\…")}`).join("\n")
    : "- aucune";
  return [
    `Version : ${__APP_VERSION__}`,
    `Système : ${navigator.userAgent}`,
    `Écran : ${screen.width}×${screen.height} @${devicePixelRatio}`,
    `Carte graphique : ${gpu}`,
    `Langue : ${navigator.language}`,
    extra ? `\n${extra}` : "",
    "",
    "Dernières erreurs :",
    errs,
    "",
    "Paramètres :",
    "```json",
    settings,
    "```",
  ].join("\n");
}

/** Ouvre la page « nouveau ticket » de GitHub, préremplie. */
export async function openIssue(title: string, report: string) {
  const body = `**Ce qui s'est passé :**\n\n\n**Ce que j'attendais :**\n\n\n**Étapes pour reproduire :**\n1. \n\n<details><summary>Diagnostic</summary>\n\n${report}\n\n</details>`;
  const url = `${REPO_URL}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body.slice(0, 5000))}`;
  await openUrl(url);
}
