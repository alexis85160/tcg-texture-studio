# Feuille de route de TCG Texture Studio Ultimate

Légende : ✅ fait · 🔨 en cours · ⏳ prévu · ⚠️ demande un choix ou un service externe

## Phase 1 : fondation ✅

| Élément | État |
| --- | --- |
| Splash screen, fenêtre principale | ✅ |
| Système de dock, interface personnalisable | ✅ |
| Mode sombre, mode clair, thèmes | ✅ |
| Nouveau projet, ouvrir, sauvegarder (format `.ttsu`) | ✅ |
| Autosave et récupération | ✅ |
| Historique, backups | ✅ |
| Undo et redo illimités | ✅ |

## Phase 2 : éditeur 2D ✅

- Outils : pinceau, crayon, aérographe, gomme, remplissage, dégradé (linéaire, radial), texte, ligne, rectangle, ellipse, polygone, plume (courbes de Bézier), tampon, flou, netteté, densité − (dodge), densité + (burn), clone. ✅
- Calques : groupes (dossiers imbriqués), verrouillage total et de transparence, opacité, 24 modes de fusion type Photoshop, masques de fusion, masques d'écrêtage, effets (ombre portée, contour, lueur externe). ✅
- Sélections : rectangle, ellipse, lasso, lasso polygonal, baguette magique, ajout, soustraction, intersection, inversion, contour progressif, copier, couper, coller, calque par copier. ✅ La sélection par IA arrive en Phase 6.

## Phase 3 : 3D ⏳

- Viewer Three.js : rotation, zoom, déplacement, environnement HDR, lumières, soleil, grille, wireframe, matériaux.
- Paint 3D : dessin direct sur les modèles (box, display, booster, carte, étagère, poster, table, mur).
- UV : affichage, overlay, guides, coutures.
- ⚠️ Il faut d'abord extraire les modèles du jeu (AssetRipper, puis conversion en GLB). Je fournirai un assistant d'import.

## Phase 4 : bibliothèque ⏳

- Formats : png, jpg, jpeg, bmp, webp, svg (natifs), tga, dds, tif, psd (via des bibliothèques de décodage).
- Assets : logos, stickers, effets, holographiques, textures, icônes, cadres.

## Phase 5 : générateurs ⏳

Création automatique avec templates : box, display, booster, carte, pack, poster, bannière, étagère, mur, sol.

## Phase 6 : IA ⚠️

Génération d'images par prompt, création automatique de cartes, boosters, box, displays, logos et affiches, suppression du fond, upscaling, nettoyage, suppression de texte, recoloration, inpainting, outpainting, variantes.

⚠️ Choix à faire : un service en ligne (payant à l'usage, avec ta clé API) ou des modèles locaux (gratuits, mais lourds et il faut une bonne carte graphique). La suppression du fond et l'upscaling peuvent tourner en local sans clé.

## Phase 7 : effets en 1 clic ⏳

Foil, holographique, chrome, métal, or, argent, plastique, carton, usé, rayures, poussière, brûlé, magique, anime, manga, pixel.

## Phase 8 : live sync 🔨

Détection Steam ✅ → jeu ✅ → TextureReplacer ✅ → Ctrl+S ✅ → export ✅ → copie ✅ → rechargement en jeu (aujourd'hui F5 à la main) → visible en jeu.

Rechargement automatique : TextureReplacer n'offre pas de commande externe documentée. Options : envoyer la touche F5 à la fenêtre du jeu, ou écrire un petit plugin BepInEx compagnon.

## Phase 9 : gestionnaire de mods ⏳

Installation par glisser-déposer de zip, rar, 7z ; activation ON/OFF ; priorité ; conflits ; détection des doublons.

## Phase 10 : marketplace ⚠️

Publication (texture, box, display, carte, logo, projet, pack), notation, commentaires, téléchargement.

⚠️ Demande un serveur en ligne (base de données, stockage des fichiers, comptes) et donc un hébergement. Le droit de redistribuer des assets dérivés du jeu est aussi à vérifier.

## Phase 11 : collaboration ⚠️

Travail à plusieurs en direct, commentaires, versionning, historique, rollback. Même besoin de serveur que la Phase 10.

## Phase 12 : plugins ⏳

SDK officiel, API, dossier `Plugins/MonPlugin/plugin.json`. Langages : JavaScript/TypeScript (natif), Lua (interpréteur intégré). C# et Python sont possibles en lançant un processus séparé, mais ils demandent que .NET ou Python soient installés chez l'utilisateur.

## Phase 13 : scripting ⏳

Macros, automatisation, export en lot, renommage en lot, remplacement automatique.

## Phase 14 : performances ⏳

L'appli dessine déjà avec le GPU : WebView2 utilise DirectX sous Windows pour le Canvas, WebGL et WebGPU. Il n'y a donc pas besoin de moteurs OpenGL ou Vulkan séparés. Prévu : WebGPU pour les filtres lourds, Web Workers (multithreading), cache des miniatures, chargement progressif, LOD pour la 3D.

## Phase 15 : fonctionnalités « Ultimate » ⏳

Material Editor PBR, générateurs de normal, roughness, metallic, AO et height maps, baking, prévisualisation avec différents éclairages, éditeur nodal, pinceaux procéduraux, import/export glTF, OBJ et FBX, VR (optionnel), recherche intelligente, moteur de thèmes ✅ (base), API REST locale, sauvegarde cloud ⚠️, profils utilisateur, compression intelligente, vérification des textures manquantes, comparaison avant/après, packs complets en un clic, raccourcis entièrement personnalisables.
