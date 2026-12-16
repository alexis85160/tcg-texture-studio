// Nouveautés montrées dans « Quoi de neuf » après une mise à jour (les plus récentes d'abord).

export interface Release {
  version: string;
  title: string;
  items: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: "1.0.2",
    title: "Correctifs et cohérence",
    items: [
      "Palette de commandes (Ctrl+K) : les lignes ne se chevauchent plus.",
      "Pointes du pinceau : elles restent visibles après le passage au thème clair.",
      "Nouvelle texture : le choix du fond ne déborde plus de la fenêtre.",
      "Écran d'accueil : les astuces sont bien alignées sur leurs puces.",
      "Packs : l'onglet « Installer un pack » a lui aussi son bouton Fermer.",
      "Dossier du jeu mieux trouvé quand le mod n'est pas rangé dans le jeu (gestionnaire de mods, copie ailleurs), et l'onglet Jeu propose de choisir l'export directement.",
      "Vue 3D : ombres douces compatibles avec la nouvelle version de Three.js (plus d'avertissement).",
    ],
  },
  {
    version: "1.0.1",
    title: "Correctif d'affichage",
    items: [
      "Écran d'accueil : les boutons ne sont plus coupés, ils passent à la ligne si la place manque.",
      "Panneau Textures : les boutons du haut ne débordent plus quand le panneau est étroit.",
    ],
  },
  {
    version: "1.0.0",
    title: "Version 1.0 : animations au maximum, visite guidée et notifications",
    items: [
      "Nouvelles animations partout : fenêtres et menus qui entrent et sortent en douceur, listes en cascade, ondes au clic, thème qui se dévoile en cercle, petite fête à l'enregistrement.",
      "Paramètres › Interface : choisis le niveau d'animation (aucune, réduites, normales, maximales). En maximales, les cartes s'inclinent et brillent sous la souris.",
      "Centre de notifications (la cloche) : retrouve tous les messages de la session.",
      "Nouveau menu Aide : visite guidée, raccourcis (F1), signaler un bug, à propos.",
      "Plus solide : un écran de secours remplace l'écran blanc en cas de plantage, et la barre du haut s'adapte aux écrans plus petits.",
    ],
  },
  {
    version: "0.30.0",
    title: "Pinceaux procéduraux, éditeur nodal et API locale",
    items: [
      "Pinceau et gomme : 8 pointes procédurales (craie, grain, poils, éclaboussures, paillettes…) avec variations de taille, angle, position et couleur.",
      "Effets › Éditeur nodal : compose une texture avec des nœuds (sources, réglages, filtres, effets, mélanges) et un aperçu en direct.",
      "Paramètres › Avancé › API locale : pilote l'appli depuis un script (Python, curl, PowerShell).",
    ],
  },
  {
    version: "0.29.0",
    title: "Raccourcis clavier personnalisables, profils et PNG plus légers",
    items: [
      "Paramètres › Raccourcis : change la touche de n'importe quelle commande des menus ou des outils.",
      "Paramètres › Profils : plusieurs jeux de réglages (thème, raccourcis, panneaux…), à changer en un clic.",
      "Compression intelligente : les PNG du mod sont plus légers, sans perte. Outils › Optimiser les PNG du mod traite ceux déjà là.",
    ],
  },
  {
    version: "0.28.0",
    title: "Matériau PBR, cuisson et export glTF",
    items: [
      "Effets › Matériau PBR : normal, height, roughness, metallic et AO générées depuis la texture, réglables et visibles en direct sur le modèle 3D.",
      "Vue 3D › Matériau : cuire la lumière et les ombres (ou le rendu complet) dans un nouveau calque.",
      "Export glTF (.glb) du modèle avec sa texture et ses cartes PBR, pour Blender, Unity et les autres logiciels.",
    ],
  },
  {
    version: "0.27.0",
    title: "Plus rapide : GPU, multithread et 3D allégée",
    items: [
      "Nouveaux filtres lourds dans le menu Effets : Flou gaussien, Netteté, Réduction du bruit, Égaliser l'éclairage. Ils sont calculés par la carte graphique (WebGPU) quand c'est possible.",
      "Les effets et leurs vignettes sont calculés en arrière-plan sur plusieurs cœurs : l'interface ne fige plus.",
      "Vue 3D : les gros modèles sont allégés pendant que tu tournes autour, puis affichés en entier.",
      "Paramètres › Performances : GPU, multithread, qualité 3D et test de vitesse.",
    ],
  },
  {
    version: "0.26.0",
    title: "Macros et remplacement automatique",
    items: [
      "Macros : enregistre une suite d'actions et rejoue-la sur une autre texture, ou sur beaucoup d'un coup (Traitement par lot › Macro).",
      "Remplacement automatique : chaque image enregistrée dans ton dossier de dépôt avec le nom d'une texture du jeu est mise dans le mod toute seule.",
      "Nouveau : Calque › Aplatir l'image.",
    ],
  },
  {
    version: "0.25.0",
    title: "Plugins",
    items: [
      "Nouveau menu Plugins : filtres avec réglages et aperçu, et commandes ajoutés par des plugins JavaScript.",
      "Gestionnaire de plugins : activer, désactiver, voir les erreurs et créer ton propre plugin en un clic.",
      "Plugin d'exemple fourni : Pixel art, Vignette, Effet BD, Inverser les couleurs, Cadre doré, Statistiques.",
    ],
  },
  {
    version: "0.24.0",
    title: "Paramètres tout neufs",
    items: [
      "Paramètres rangés par catégories, avec une recherche et une explication sous chaque réglage.",
      "Vrais aperçus des thèmes, et la fenêtre ne dépasse plus de l'écran.",
      "Nouveaux réglages : fond de la zone de travail, damier de transparence, durée des messages, demander avant de quitter, export et import des paramètres.",
    ],
  },
  {
    version: "0.23.0",
    title: "L'appli parle ta langue",
    items: [
      "Interface en français, anglais, espagnol, allemand ou portugais (Paramètres › Langue, ou Auto pour suivre Windows).",
      "Changement de langue immédiat, sans redémarrer, y compris les boîtes de dialogue Windows et les raccourcis.",
      "Langues de la communauté : « Créer une traduction » écrit un fichier JSON à traduire, qui apparaît ensuite dans la liste.",
    ],
  },
  {
    version: "0.22.0",
    title: "Mises à jour automatiques et gestionnaire de packs",
    items: [
      "L'appli cherche les nouvelles versions au lancement et s'installe en un clic (Outils › Rechercher des mises à jour).",
      "Packs .7z en plus des .zip (bouton ou glisser-déposer).",
      "Packs installés : textures en commun signalées, ordre de priorité et bouton « Mettre en priorité ».",
    ],
  },
  {
    version: "0.21.0",
    title: "Avancement du mod et ménage",
    items: [
      "Onglet Jeu : filtres « À faire » et « Déjà moddées », et barre d'avancement (par famille de textures).",
      "Nettoyage automatique des vieilles sauvegardes : nombre de versions gardées par texture et âge maximum, dans les paramètres.",
      "Fenêtre des sauvegardes : place occupée et bouton « Nettoyer ».",
      "Cette fenêtre « Quoi de neuf » après chaque mise à jour (menu Outils pour la revoir).",
    ],
  },
  {
    version: "0.20.0",
    title: "Suivi des textures et des packs",
    items: [
      "Packs installés : activer ou désactiver un pack entier en un clic.",
      "Versions précédentes d'une texture (clic droit) avec comparaison et restauration.",
      "Pastille « Jeu ouvert / Jeu fermé » dans la barre d'état.",
      "Une texture modifiée dans un autre logiciel est relue toute seule.",
    ],
  },
  {
    version: "0.19.0",
    title: "Confort au quotidien",
    items: [
      "Recharger les textures dans le jeu depuis l'appli (Ctrl+Maj+R), ou automatiquement après Ctrl+S.",
      "Désactiver une texture sans la supprimer (clic droit, badge OFF).",
      "Glisser un pack .zip dans la fenêtre pour l'installer.",
      "Traitement par lot : export, renommage et ON / OFF.",
    ],
  },
  {
    version: "0.18.0",
    title: "Effets en 1 clic",
    items: ["24 effets (holo, or, chrome, usé, brûlé, manga, pixel art…) avec aperçu en direct, menu Effets ou Ctrl+Maj+E."],
  },
];

/** Compare deux versions « 1.2.3 ». */
export function newer(a: string, b: string) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}
