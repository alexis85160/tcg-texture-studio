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

## Phase 3 : 3D ✅

- Viewer (Three.js) : rotation, zoom, déplacement, environnement HDR intégré ou fichier `.hdr`, exposition, soleil réglable (direction, hauteur, couleur, ombres), lumière ambiante, grille, fil de fer, matériau (rugosité, métal, teinte, double face). ✅
- Vues 2D, 3D et 2D + 3D côte à côte (F2, F3, F4), texture mise à jour en direct. ✅
- Modèles intégrés : carte, booster, box, display, étagère, poster, table, mur. Import OBJ, GLB, GLTF, FBX, et liste des meshes OBJ du dossier `objects_meshes` du mod. ✅
- Paint 3D : tous les outils de peinture (pinceau, crayon, aérographe, gomme, clone, tampon, flou, netteté, densité, remplissage, pipette) fonctionnent directement sur le modèle. ✅
- Faces séparées : patron déplié pour les modèles intégrés, noms des faces sur l'image 2D, calque gabarit. ✅
- UV : maillage UV et coutures affichés sur l'image 2D (Ctrl+U), coutures visibles sur le modèle, décalage, échelle et rotation des UV avec application dans le modèle, export OBJ. Repères 2D : centre, tiers, marges. ✅
- Cartes du jeu : carte assemblée comme dans le jeu (fond, cadre, bordure, monstre, textes, dos), foil, peinture 3D sur la carte. ✅ (0.10)
- ⚠️ Les modèles exacts du jeu ne sont pas fournis : il faut les extraire (AssetRipper), puis les importer en OBJ, GLB ou FBX.

## Phase 4 : bibliothèque ✅

- Formats : png, jpg, jpeg, bmp, webp, gif, svg (natifs), tga, dds, tif, ico, psd avec calques (décodés en Rust). Export png, jpg, webp, tga, bmp, tif. ✅
- Assets : logos, stickers, effets, holographiques, textures, icônes, cadres (≈ 60 intégrés, dessinés à la résolution du document) + bibliothèque perso par catégorie. ✅
- Gestionnaire de textures : onglets Mod / Jeu, miniatures en cache, favoris, tri, vue liste, menu clic droit. ✅

## Phase 5 : générateurs ✅ (0.14)

- Templates : carte, booster, pack scellé, box, display, poster, bannière, étagère, mur, sol. ✅
- Chaque template suit le patron de son modèle 3D : face avant (titre, illustration), dos, côtés (nom à la verticale), dessus. ✅
- Styles (Classique, Néon, Holo, Feu, Glace, Nature, Luxe, Rétro), 3 couleurs, 12 motifs, finitions mate, brillante, foil, holographique. ✅
- Résultat en calques séparés (Fond, Motif, Cadres, Illustration, Titre, Sous-titre, Reflet) à retoucher. ✅
- Génération directe sur le patron d'un modèle du jeu affiché en 3D, l'original gardé en calque de référence. ✅

## Phase 6 : IA ⚠️

Génération d'images par prompt, création automatique de cartes, boosters, box, displays, logos et affiches, suppression du fond, upscaling, nettoyage, suppression de texte, recoloration, inpainting, outpainting, variantes.

⚠️ Choix à faire : un service en ligne (payant à l'usage, avec ta clé API) ou des modèles locaux (gratuits, mais lourds et il faut une bonne carte graphique). La suppression du fond et l'upscaling peuvent tourner en local sans clé.

## Phase 7 : effets en 1 clic ⏳

Foil, holographique, chrome, métal, or, argent, plastique, carton, usé, rayures, poussière, brûlé, magique, anime, manga, pixel.

## Phase 8 : live sync 🔨

Détection Steam ✅ → jeu ✅ → TextureReplacer ✅ → Ctrl+S ✅ → export ✅ → copie ✅ → rechargement en jeu (aujourd'hui F5 à la main) → visible en jeu.

Rechargement automatique : TextureReplacer n'offre pas de commande externe documentée. Options : envoyer la touche F5 à la fenêtre du jeu, ou écrire un petit plugin BepInEx compagnon.

## Phase 9 : gestionnaire de mods 🔨

Installation de packs .zip ✅ (0.12), détection des doublons ✅ (0.11). Reste : rar et 7z, activation ON/OFF, priorité, conflits.

## Phase 10 : marketplace ⚠️

Publication (texture, box, display, carte, logo, projet, pack), notation, commentaires, téléchargement.

⚠️ Demande un serveur en ligne (base de données, stockage des fichiers, comptes) et donc un hébergement. Le droit de redistribuer des assets dérivés du jeu est aussi à vérifier.

## Phase 11 : collaboration ⚠️

Travail à plusieurs en direct, commentaires, versionning, historique, rollback. Même besoin de serveur que la Phase 10.

## Phase 12 : plugins ⏳

SDK officiel, API, dossier `Plugins/MonPlugin/plugin.json`. Langages : JavaScript/TypeScript (natif), Lua (interpréteur intégré). C# et Python sont possibles en lançant un processus séparé, mais ils demandent que .NET ou Python soient installés chez l'utilisateur.

## Phase 13 : scripting ⏳

Macros, automatisation, export en lot, renommage en lot, remplacement automatique. Traitement par lot des couleurs ✅ (0.13).

## Phase 14 : performances ⏳

L'appli dessine déjà avec le GPU : WebView2 utilise DirectX sous Windows pour le Canvas, WebGL et WebGPU. Il n'y a donc pas besoin de moteurs OpenGL ou Vulkan séparés. Prévu : WebGPU pour les filtres lourds, Web Workers (multithreading), cache des miniatures, chargement progressif, LOD pour la 3D.

## Phase 15 : fonctionnalités « Ultimate » ⏳

Material Editor PBR, générateurs de normal, roughness, metallic, AO et height maps, baking, prévisualisation avec différents éclairages, éditeur nodal, pinceaux procéduraux, import/export glTF, OBJ et FBX, VR (optionnel), recherche intelligente, moteur de thèmes ✅ (base), API REST locale, sauvegarde cloud ⚠️, profils utilisateur, compression intelligente, vérification des textures ✅ (0.11), comparaison avant/après ✅ (0.11), packs complets en un clic ✅ (0.12), raccourcis entièrement personnalisables.
