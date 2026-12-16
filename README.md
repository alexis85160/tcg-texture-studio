# TCG Texture Studio Ultimate (TTSU)

Éditeur de textures pour **TCG Card Shop Simulator**, pensé pour le mod
[TextureReplacer](https://www.nexusmods.com/tcgcardshopsimulator/mods/69).

## Ce que fait la version actuelle (1.0.2)

**Correctifs et cohérence (1.0.2)**

- Palette de commandes (Ctrl+K) : les lignes ne se chevauchent plus.
- Pointes du pinceau : elles restent visibles après le passage au thème clair.
- Nouvelle texture : le choix du fond ne déborde plus de la fenêtre.
- Écran d'accueil : les astuces sont bien alignées sur leurs puces.
- Packs : l'onglet « Installer un pack » a lui aussi son bouton Fermer.
- Dossier du jeu mieux trouvé quand le mod n'est pas rangé dans le jeu (gestionnaire de mods, copie ailleurs), et l'onglet Jeu propose de choisir l'export directement.
- Vue 3D : ombres douces compatibles avec la nouvelle version de Three.js (plus d'avertissement).

**Version 1.0 : finitions, animations et aide**

- **Animations poussées au maximum**, réglables sur 4 niveaux (Paramètres › Interface) : fenêtres
  et menus qui entrent et sortent en douceur, listes en cascade, ondes au clic, thème clair / sombre
  qui se dévoile en cercle, cartes qui s'inclinent et brillent sous la souris, petite fête quand
  tu enregistres. « Aucune » coupe tout.
- **Centre de notifications** (la cloche) : tous les messages de la session.
- **Menu Aide** : visite guidée au premier lancement (relançable), raccourcis (F1), guide de l'API,
  **signaler un bug** (page GitHub préremplie, chemins masqués), à propos.
- **Plus solide** : écran de secours au lieu d'un écran blanc en cas de plantage, barre du haut qui
  tient sur les écrans de 1280 px.

**Pinceaux procéduraux, éditeur nodal et API locale (0.30, phase 15)**

- **8 pointes de pinceau procédurales** pour le pinceau et la gomme : rond, craie, grain, poils,
  éclaboussures, paillettes, carré, feuille. Variations de taille, d'angle, de position et de
  couleur, et espacement réglable.
- **Éditeur nodal** (Effets › Éditeur nodal) : relie des nœuds (texture, couleur, bruit, dégradé,
  réglages, filtres, effets, mélange, masque) et vois le résultat en direct. Le graphe s'applique
  en nouveau calque et s'exporte en JSON.
- **API REST locale** (Paramètres › Avancé) : un script (Python, curl, PowerShell) peut lister et
  ouvrir les textures, envoyer un PNG, enregistrer, lancer une macro ou recharger le jeu. Écoute
  seulement sur 127.0.0.1, protégée par un jeton. Guide : [docs/API.md](docs/API.md).

**Raccourcis, profils et compression (0.29, phase 15)**

- **Raccourcis entièrement personnalisables** (Paramètres › Raccourcis) : chaque commande des
  menus (même celles sans raccourci, comme un filtre ou une macro) et chaque outil. Clique, appuie
  sur la combinaison ; une touche déjà prise est retirée de l'autre commande. Recherche et retour
  aux valeurs par défaut.
- **Profils utilisateur** (Paramètres › Profils) : un profil garde paramètres, thème, raccourcis,
  disposition des panneaux, vue 3D et réglages des effets et du PBR. Changer de profil en un clic,
  exporter ou importer un profil (JSON).
- **Compression intelligente des PNG**, sans aucune perte : palette quand il y a peu de couleurs,
  niveaux de gris, pas de canal alpha inutile, meilleur filtre par ligne, compression maximale.
  Active pour chaque texture enregistrée. **Outils › Optimiser les PNG du mod** recompresse les
  textures déjà dans le mod, en vérifiant chaque image pixel par pixel avant de l'écrire.

**Matériau PBR, cuisson et export glTF (0.28, phase 15)**

- **Effets › Matériau PBR** : normal map, height map, roughness, metallic et ambient occlusion
  générées depuis la texture (sur la carte graphique quand c'est possible), avec leurs réglages
  (force, lissage, format DirectX, seuils…). Chaque carte peut aussi être importée. Elles
  s'affichent en direct sur le modèle 3D, s'ajoutent en calques masqués ou s'enregistrent en PNG
  (`Texture_Normal.png`, `_Roughness`, `_Metallic`, `_AO`, `_Height`).
- **Cuisson** (Vue 3D › Matériau) : la lumière et les ombres de la scène sont « cuites » dans un
  calque en mode Produit, ou le rendu complet dans un calque normal. Les bords des zones sont
  étalés pour éviter les liserés aux coutures.
- **Export glTF (.glb)** du modèle avec sa texture et ses cartes PBR, lisible par Blender,
  Unity, Godot, Sketchfab…

**Performances (0.27, phase 14)**

- **Filtres lourds sur la carte graphique** (WebGPU) : Effets › Flou gaussien, Netteté (masque
  flou), Réduction du bruit (médian), Égaliser l'éclairage (retire ombres et dégradés d'une photo).
  Aperçu en taille réelle avec avant / après et le moteur utilisé. Sans WebGPU, le calcul passe
  par le processeur, en arrière-plan. Ces filtres s'enregistrent aussi dans les macros.
- **Multithread** : les effets (galerie, aperçu, application, macros, lots) sont calculés dans des
  Web Workers, plusieurs à la fois. L'interface reste fluide.
- **3D allégée (LOD)** : un modèle de plus de 40 000 triangles reçoit une version allégée
  (meshoptimizer, UV conservées) affichée pendant que tu tournes autour, avec moins de pixels.
  Le modèle complet revient à l'arrêt. Mode Économie pour les PC modestes.
- **Paramètres › Performances** : activer ou couper le GPU et le multithread, qualité de la vue 3D,
  test de vitesse de chaque moteur.

**Macros et remplacement automatique (0.26, phase 13)**

- **Macros** : Outils › Enregistrer une macro, puis fais tes réglages (couleurs, miroir, taille,
  effets, filtres et commandes de plugins, aplatir) et Arrêter l'enregistrement. La macro se
  rejoue sur une autre texture (Outils › Macros…) ou sur beaucoup d'un coup (Traitement par lot ›
  Macro). On peut retirer une étape, renommer, exporter et importer une macro (JSON).
- **Remplacement automatique** : un dossier de dépôt surveillé. Chaque image enregistrée dedans
  (PNG, JPG, PSD, TGA, DDS…) avec le nom d'une texture du jeu est convertie en PNG, mise à la
  taille du jeu, passée dans une macro au choix et écrite dans le mod. Pratique pour travailler
  dans Photoshop, Krita ou GIMP et voir le résultat tout de suite.

**Plugins (0.25, phase 12)**

- Nouveau menu **Plugins** : des filtres (avec réglages, aperçu en direct et avant / après) et
  des commandes ajoutés par des plugins JavaScript, annulables avec Ctrl+Z.
- Un plugin = un dossier `plugins/MonPlugin/` avec `plugin.json` et `main.js`. Chaque plugin
  tourne à part (Web Worker), sans accès aux fichiers ni à Internet.
- **Gestionnaire de plugins** : activer / désactiver, erreurs avec le numéro de ligne, journal,
  dossier, « Créer un plugin » (modèle prêt à modifier) et « Recharger ».
- Plugin d'exemple fourni : Pixel art, Vignette, Effet BD, Inverser les couleurs, Cadre doré,
  Statistiques de la texture. Guide : [docs/PLUGINS.md](docs/PLUGINS.md).

**Nouveaux paramètres (0.24)**

- Fenêtre des paramètres refaite : catégories (Apparence, Langue, Éditeur, Sauvegardes, Jeu et
  mod, Mises à jour, Avancé), recherche d'un réglage, interrupteurs et explications sous chaque
  réglage. Elle ne dépasse plus de l'écran (toutes les fenêtres défilent si besoin).
- Vrais aperçus des thèmes (mini fenêtre aux couleurs du thème) au lieu des petites cases vides.
- Nouveaux réglages : fond de la zone de travail, couleurs et taille du damier de transparence,
  durée des messages, demander avant de quitter, surveiller le jeu, dossier du mod, place des
  sauvegardes et « Nettoyer maintenant », accès aux dossiers de l'appli, export / import des
  paramètres et remise à zéro.

**L'appli en plusieurs langues (0.23)**

- **5 langues intégrées** : français, anglais, espagnol, allemand et portugais (menus, panneaux,
  fenêtres, messages, infobulles, raccourcis et boîtes de dialogue Windows). Paramètres › Langue,
  ou « Auto » pour suivre la langue de Windows. Le changement est immédiat, sans redémarrer.
- **Langues de la communauté** : « Créer une traduction » écrit un fichier JSON avec toutes les
  phrases de l'appli. On le renomme (`it.json`…), on traduit, et la langue apparaît dans la liste
  avec son pourcentage de traduction. Un fichier `en.json` (ou autre code existant) corrige ou
  complète une langue intégrée. Une phrase non traduite reste en français.

**Mises à jour automatiques et gestionnaire de packs (0.22, phase 9)**

- **Mise à jour automatique** : au lancement, l'appli regarde si une nouvelle version est publiée
  et propose « Installer et redémarrer » (avec les notes et la progression). Outils › Rechercher
  des mises à jour pour le faire à la main, et une case dans les paramètres pour couper la
  vérification. Chaque version poussée sur `main` est publiée toute seule par le build.
- **Packs .7z** en plus des .zip (bouton ou glisser-déposer). Un .rar affiche comment le convertir.
- **Packs installés** : les textures en commun entre packs sont signalées, la liste suit l'ordre
  de priorité, et « Mettre en priorité » réapplique un pack par-dessus les autres (l'appli garde
  une copie de chaque pack installé).

**Avancement du mod et ménage (0.21)**

- Onglet **Jeu** : filtres « À faire » (pas encore dans ton mod) et « Déjà moddées », avec une
  barre d'avancement, pour la sélection ou pour une famille de textures (CardBox, CardBG…).
- **Nettoyage des sauvegardes** : dans les paramètres, nombre de versions gardées par texture
  (20 par défaut) et âge maximum. Le ménage se fait au lancement, et la fenêtre des sauvegardes
  affiche la place occupée avec un bouton « Nettoyer ». La version la plus récente de chaque
  texture est toujours gardée.
- Fenêtre **Quoi de neuf** après chaque mise à jour (menu Outils pour la revoir).

**Suivi des textures et des packs (0.20)**

- **Packs installés** (Fichier › Packs installés, ou 3e onglet de la fenêtre des packs) : chaque
  pack installé depuis l'appli est retenu, avec son état. « Désactiver » met toutes ses textures en
  pause d'un coup, « Activer » les remet.
- **Versions précédentes** d'une texture : clic droit › « Versions précédentes… » (ou menu
  Fichier). Comparaison côte à côte avec la version actuelle et restauration en un clic.
- **Pastille « Jeu ouvert / Jeu fermé »** dans la barre d'état. Un clic quand le jeu est ouvert
  recharge les textures.
- **Texture modifiée ailleurs** (Photoshop, GIMP, restauration…) : en revenant dans l'appli, la
  texture ouverte est relue toute seule si tu n'as rien changé. Sinon un message te prévient, et
  Fichier › « Recharger depuis le disque » prend la nouvelle version.
- Les textures désactivées ne partent plus dans un pack exporté.

**Confort au quotidien (0.19)**

- **Recharger dans le jeu** sans quitter l'éditeur : bouton dans la barre du haut, Ctrl+Maj+R ou
  menu Fichier. L'appli passe le jeu au premier plan, lui envoie F5 puis revient. Dans les
  paramètres : rechargement automatique après chaque Ctrl+S (expérimental) et choix de la touche
  si tu as changé celle de TextureReplacer.
- **Désactiver une texture sans la supprimer** : clic droit › « Désactiver dans le jeu ». Le
  fichier devient `nom.png.off`, le jeu l'ignore et remet l'original. Les textures désactivées
  sont grisées avec un badge OFF, et un bouton les filtre.
- **Glisser un pack .zip** dans la fenêtre ouvre directement l'installateur de pack.
- **Traitement par lot** (Ctrl+Maj+B) avec 4 modes : Couleurs, **Exporter** (PNG, JPG, WebP,
  TGA, BMP, TIFF, taille réduite au choix, sous-dossiers gardés), **Renommer** (préfixe, suffixe,
  chercher/remplacer, casse, aperçu avant/après et conflits signalés) et **ON / OFF**.
- Correction : Ctrl+Maj+N ouvrait « Nouveau projet » au lieu du générateur.

**Effets en 1 clic (0.18, phase 7)**

- Menu **Effets** et galerie (Ctrl+Maj+E) : 24 effets calculés sur ton PC, sans service ni crédits.
  - Brillants : holographique, foil, paillettes.
  - Métaux : or, argent, bronze, or rose, chrome, métal brossé.
  - Matières : plastique brillant, carton, papier, tissu.
  - Vieillissement : usé, rayures, poussière, brûlé, taches.
  - Styles : magique, anime, manga, pixel art, néon, rétro.
- Aperçu en direct sur ta texture, vignettes de chaque effet, réglages (intensité, angle, couleur,
  taille…), bouton « Varier » pour un autre tirage, bouton « Avant » à maintenir pour comparer.
- L'effet arrive sur un nouveau calque (avec son mode de fusion), donc tu peux baisser son opacité ou
  le supprimer. Avec une sélection ou une face choisie, seul cet endroit est touché et les effets de
  bord (usure, brûlure, vignette) suivent ses bords.

**Atelier IA (0.17, phase 6)**

- Menu **IA** et **Atelier IA** (Ctrl+Maj+A). L'IA passe par **Stability AI** avec ta propre clé API,
  rangée sur ton PC (jamais affichée en entier). Le solde de crédits et le coût de chaque opération
  sont affichés avant de lancer (1 crédit = 0,01 $).
- **Générer** une image par description : 5 modèles (Core, Ultra, SD 3.5 Large, Large Turbo,
  Medium), 17 styles (fantasy, anime, pixel art, texture répétable…), format, 1 à 4 images au choix,
  variante à partir de l'image actuelle. Le résultat va sur un calque, dans la face choisie, dans la
  sélection ou dans un nouveau projet.
- **Effacer** ce qui est sélectionné (texte, logo, défaut) en reconstituant le fond, **Remplir** la
  sélection par une description, **Remplacer** ou **Recolorer** un objet simplement décrit par texte,
  **Étendre** l'image sur les côtés.
- **Supprimer le fond** (détourage) et **Sélectionner le sujet** pour le retoucher avec tous les outils.
- **Agrandir** : rapide ×4, fidèle ou créatif (jusqu'à 4K), ou garder la taille avec une image plus nette.
- Aperçu avant / après : rien n'est appliqué sans ton accord, et chaque résultat arrive sur un
  nouveau calque (Ctrl+Z pour annuler).
- Le générateur de templates peut créer son illustration par IA (onglet Illustration).

Pour commencer : crée une clé sur platform.stability.ai, puis IA › Clé API et crédits.

**Modifier une face précise et comprendre la texture (0.16)**

- Nouveau panneau **Faces** : la liste des faces du modèle affiché en 3D, avec une vignette, leur
  taille en pixels, le sens dans lequel les peindre et un avertissement si une face paraîtra floue.
- **Choisir une face** : dans la liste, en cliquant sur la carte de la texture, ou par double-clic
  sur le modèle 3D. La face est sélectionnée : pinceaux, remplissage et filtres ne touchent qu'elle.
  En 2D le reste de l'image est assombri ; en 3D les autres faces sont grisées et la face choisie
  a un liseré qui clignote.
- **Outils de la face** : zoomer dessus, calque dédié, remplir, effacer, placer une image (tournée
  automatiquement dans le sens de la face), copier vers une autre face, miroir, rotation, redresser,
  exporter la face seule en PNG.
- **Comprendre la texture** : pour chaque face, où est son « haut » dans l'image (flèche), si elle est
  en miroir, vers où elle regarde, sa netteté, et si sa zone est partagée par plusieurs faces.
  Le panneau montre aussi la part de l'image utilisée par le modèle, les pixels peints mais
  invisibles en jeu, la transparence, les couleurs dominantes et si la taille est une puissance de 2.
- **Vue 3D** : noms des faces posés sur le modèle (bouton « Noms »), affichage « Faces colorées » et
  « Damier de test » (cases numérotées avec flèches pour voir l'étirement et le sens), nom de la face
  sous la souris. En 2D, le nom de la face sous la souris s'affiche en bas.

**Générateur ultra complet (0.15)**

- **16 templates** rangés par catégorie : carte, dos de carte, tapis de jeu, booster, pack scellé, box,
  deck box, display, poster, bannière, enseigne, étiquette de prix, logo (fond transparent), étagère,
  mur, sol. Nouveaux modèles 3D intégrés : deck box, tapis, enseigne, étiquette.
- **Onglets** : Style, Textes, Illustration, Badges et décor, Faces, Presets.
- **Style** : 12 styles (dont Cyber, Bonbon, Océan, Ténèbres), 3 couleurs avec harmonies automatiques
  (complémentaire, analogue, triade, monochrome), 6 types de fond, 16 motifs (losanges, circuit,
  écailles, confettis…) avec taille, opacité et angle, 5 finitions (dont paillettes) avec intensité.
- **Textes** : 10 polices, 7 effets de titre (dégradé, métal, néon, feu, relief, contour, simple),
  taille, position, majuscules, texte de carte sur plusieurs lignes.
- **Illustration** : 7 formes (fenêtre, arrondie, cercle, losange, hexagone, arche, plein cadre),
  zoom, décalage, ombre. Sans image, un emblème est dessiné aux couleurs du style.
- **Badges** (nouveau, édition limitée, 1ère édition, nombre de cartes, rareté, prix, texte libre),
  6 cadres (dont orné, techno, ampoules) et 7 décorations (étincelles, rayons, bokeh, vignette,
  coins, lueur, grain).
- **Faces** : choisis ce que reçoit chaque face du patron (face avant, dos, côté, dessus, uni, vide).
- **Aperçu 3D** qui tourne tout seul sur le modèle, **Surprends-moi**, **6 variantes** en un clic
  (au hasard ou en gardant tes couleurs), retour arrière, et **presets** enregistrés.
- Jusqu'à 12 calques séparés et modifiables.

**Générateurs (0.14, phase 5)**

- **Générateur** (Fichier, Ctrl+Maj+N, ou bouton sur l'écran d'accueil) : crée une texture complète à
  partir d'un template : carte, booster, pack scellé, box, display, poster, bannière, étagère, mur, sol.
- Chaque template suit le patron de son modèle 3D : titre et illustration sur la face avant, nom à la
  verticale sur les côtés, logo sur le dessus, verso de carte assorti, soudures crantées des boosters.
- 8 styles prêts (Classique, Néon, Holo, Feu, Glace, Nature, Luxe, Rétro), 3 couleurs, 12 motifs
  (rayons, hexagones, étoiles, bois, briques, carrelage…), finition mate, brillante, foil ou holo,
  illustration au choix (texture ouverte ou image), aperçu en direct.
- Résultat en 7 calques modifiables, et le modèle 3D correspondant s'affiche à côté.
- Avec une texture du jeu ouverte et son modèle en 3D, « Peindre sur le patron du modèle » génère le
  design directement sur les faces du vrai modèle (l'original reste en calque masqué).

**Traitement par lot et reprise de session (0.13)**

- **Traitement par lot** (Outils, Ctrl+Maj+B) : choisis plusieurs textures du mod ou des originaux du
  jeu, règle teinte, saturation, luminosité, contraste ou une couleur de teinte, regarde l'aperçu
  avant / après, puis applique tout d'un coup. Le résultat est écrit dans le mod, et les anciennes
  versions vont dans les sauvegardes. Pratique pour recolorer toute une série de cadres ou de fonds.
- **Reprise de session** : au lancement, l'app rouvre la dernière texture ou le dernier projet
  (désactivable dans les paramètres).
- **Coup d'œil sur l'original** : maintiens la touche **²** (ou **<**) pour voir l'original du jeu en
  entier, relâche pour revenir à ta version.

**Packs à partager et corrections automatiques (0.12)**

- **Partager mon mod** (Fichier) : crée un pack `.zip` avec les textures choisies, une fiche `pack.json`
  (nom, auteur, version, description) et une image d'aperçu générée automatiquement.
- **Installer un pack** (Fichier) : affiche l'aperçu, l'auteur, et pour chaque texture si elle est
  nouvelle ou si elle remplace une texture du mod. On peut ne garder que les nouvelles. Ce qui est
  remplacé est d'abord copié dans les sauvegardes. Les .zip de PNG faits à la main marchent aussi.
- **Tout corriger** dans la vérification du mod : remet chaque texture à la taille du jeu, convertit
  en PNG, corrige les majuscules. Chaque correction a aussi son propre bouton, et l'ancienne version
  part dans les sauvegardes.
- Panneau Textures : une pastille rouge, orange ou bleue sur les textures qui posent problème
  (survol = explication), et un bouton pour n'afficher qu'elles.

**Vérification du mod, avant / après et palette de commandes (0.11)**

- **Vérifier le mod** (Outils, Ctrl+Maj+V ou le bouton bouclier) : liste les textures que le jeu
  ignorera ou affichera mal. Noms qui n'existent pas dans le jeu (avec les noms proches proposés et un
  bouton pour renommer), tailles différentes de l'original (déformation si les proportions changent),
  doublons dans plusieurs sous-dossiers, formats autres que PNG, fichiers vides ou abîmés.
- À l'enregistrement, un avertissement s'affiche si le nom n'existe pas dans le jeu ou si la taille
  diffère de l'original.
- **Comparer avec l'original du jeu** (Affichage, Ctrl+Maj+C) : un rideau glissant montre l'original
  à gauche et ta version à droite, directement sur l'image 2D.
- **Palette de commandes** (Ctrl+K ou « Rechercher » dans la barre de titre) : toutes les actions des
  menus, les textures du mod et celles du jeu dans une seule recherche. `>` pour les actions seules,
  `@` pour le mod, `#` pour le jeu. Les derniers choix restent en haut.

**Cartes du jeu en 3D (0.10)**

- Nouveau modèle « Carte du jeu (assemblée) » : l'app reconstruit la carte comme le jeu (prefab
  `Card3dUIGroup` + données `SO_MonsterData`) : fond d'élément, illustration du monstre, cadre, bordure,
  icône de rareté, nom, numéro, statistiques, évolution, effet, illustrateur, et le dos de la carte.
- La texture ouverte prend sa place dans la carte en direct (illustration d'un monstre, `CardFront_*`,
  `CardBG_*`, `CardBorder_*`, `CardIcon_*`, dos `CardBack*`…) et la carte se choisit toute seule.
- Réglages : extension (Tetramon, Destiny, Ghost, Megabot, Fantasy RPG, Cat Job), monstre, bordure
  (Base, 1ère édition, Argent, Or, EX, Full art), élément, rareté, reflet foil qui bouge avec la caméra, face ou dos.
- Vraie forme de carte (coins arrondis, épaisseur), et peinture 3D directement sur la carte assemblée :
  le pinceau atterrit au bon endroit de ta texture.

**Bibliothèque et formats (0.9, phase 4)**

- Formats ouverts et importés : PNG, JPG, WebP, BMP, GIF, SVG, et aussi TGA, DDS, TIF, ICO et PSD
  (décodés par l'app ; les calques d'un PSD 8 bits RVB sont conservés avec opacité, visibilité et mode de fusion).
- Export d'une copie en PNG, JPG, WebP, TGA, BMP ou TIF (Fichier › Exporter une copie).
- Panneau « Bibliothèque » : logos, stickers, effets, holographiques, textures, icônes (symboles d'énergie)
  et cadres, dessinés par l'app à la taille exacte du document (aucune perte de qualité). Un clic ajoute
  l'élément en nouveau calque, avec le bon mode de fusion pour les effets et le holo.
- Bibliothèque perso dans `%APPDATA%\com.ttsu.studio\library\<Catégorie>` : ajoute tes images, ou
  enregistre le calque actif pour le réutiliser ; un sous-dossier = une nouvelle catégorie.

**Barre de titre et gestionnaire de textures (0.8)**

- Plus de barre blanche Windows : la barre du haut est intégrée (logo, nom, version, menus, nom du
  document, boutons Réduire / Agrandir / Fermer). On déplace la fenêtre en la tirant, double-clic pour agrandir.
- Gestionnaire de textures : miniatures réduites et mises en cache (rapide même avec des textures 2048 px),
  vue grille ou liste, taille des vignettes réglable, tri (nom, date, taille), favoris ★, familles de
  textures dans l'onglet Jeu, menu clic droit (créer un projet, ouvrir la version du mod, voir l'original
  dans le jeu, copier le nom, afficher dans l'Explorateur). Le panneau occupe toute la hauteur.

**Nouveau projet depuis les textures du jeu (0.7)**

- Le panneau Textures a deux onglets : « Mod » (textures déjà dans `objects_textures`) et « Jeu »
  (toutes les textures d'origine de l'export AssetRipper).
- Onglet Jeu : recherche par nom de texture ou de modèle, filtre « Avec modèle 3D » / « Toutes »,
  cartes techniques (normales, masques…) masquées par défaut, badges « 3D » et « Dans le mod ».
- Un clic crée un projet : l'original du jeu en calque de base verrouillable, un calque « Modifications »
  au-dessus, et le bon nom de fichier pour le mod (Ctrl+S l'enregistre directement dans `objects_textures`).
  Le modèle 3D du jeu et ses faces sont chargés automatiquement.
- Accessible aussi par Fichier › « Nouveau projet depuis une texture du jeu… » et l'écran d'accueil.

**Modèles du jeu (0.6)**

- Lit l'export AssetRipper du jeu (par défaut `Card Shop Simulator_Data\assetripper`, modifiable dans
  la vue 3D, panneau Scène). Les meshes Unity `.asset` s'ouvrent directement.
- À l'ouverture d'une texture, l'app retrouve tout seule le modèle du jeu qui l'utilise
  (texture → matériau → prefab ou scène → mesh) et l'affiche avec la texture sur le bon emplacement.
- Les faces sont détectées depuis les UV du vrai modèle (Avant, Arrière, Dessus, Dessous, Gauche,
  Droite) et nommées sur l'image 2D.

**Identité visuelle (0.5)**

- Nouveau logo (icône Windows, installateur, barre du haut, accueil, écran de démarrage animé).
- Thèmes Studio violet et or (sombre, clair, hybride), animations des menus, panneaux, outils,
  fenêtres et notifications, désactivables dans les paramètres.

**Fondation (Phase 1)**

- Écran de démarrage, barre de menus (Fichier, Édition, Affichage, Outils).
- Système de dock : chaque panneau se glisse par son titre vers la gauche ou la droite, se replie
  (double-clic), se masque et se réaffiche par le menu Affichage. Les colonnes se redimensionnent.
  La disposition est mémorisée.
- Thèmes Sombre, Clair, Hybride, Minuit, Booster, Boutique et Contraste élevé, mode Auto qui suit
  Windows, couleur d'accent au choix, taille de l'interface de 75 à 150 %. Éditeur de thèmes
  (visuel ou JSON) : les thèmes perso sont des fichiers `.json` du dossier `themes` de l'application.
- Projets `.ttsu` qui gardent tous les calques : nouveau, ouvrir, enregistrer, enregistrer sous,
  projets récents.
- Sauvegarde automatique (toutes les 1 à 10 minutes) et récupération au lancement suivant.
- Sauvegardes (backups) de chaque fichier écrasé, avec une fenêtre pour les retrouver et les restaurer.
- Annuler et rétablir sans limite de nombre d'étapes, historique cliquable.

**Éditeur 2D (Phase 2)**

- 25 outils : déplacer, sélections (rectangle, ellipse, lasso, lasso polygonal, baguette magique),
  pinceau, crayon, aérographe, gomme, remplissage, dégradé, texte, ligne, rectangle, ellipse,
  polygone, plume, tampon, clone, flou, netteté, densité −, densité +, pipette.
- Calques en groupes, verrous, masques, masques d'écrêtage, effets (ombre, contour, lueur),
  24 modes de fusion.
- Sélections combinables (Maj ajoute, Alt retire, Maj+Alt croise), contour progressif, inversion.

**Mod**

- Trouve le dossier `BepInEx\plugins\TextureReplacer` du jeu (détection Steam ou choix manuel).
- Liste toutes les textures PNG de `objects_textures` avec aperçus, recherche et filtre par dossier.
- Éditeur 2D : calques (opacité, modes de fusion, fusion, duplication), pinceau doux ou dur,
  gomme, pot de peinture, pipette, rectangle, texte, déplacement, miroir, redimensionnement,
  réglages de couleur (luminosité, contraste, saturation, teinte), historique annuler/rétablir.
- Import d'images par bouton, glisser-déposer ou Ctrl+V.
- Enregistrement direct dans le mod, avec copie de l'ancienne version dans
  `%APPDATA%\com.ttsu.studio\backups`. Appuie ensuite sur **F5** dans le jeu.

### Raccourcis

| Touche | Action |
| --- | --- |
| V M Q F Z W | Déplacer, sélection rectangle, ellipse, lasso, lasso polygonal, baguette magique |
| B N A E G D | Pinceau, crayon, aérographe, gomme, remplissage, dégradé |
| T L U O Y P | Texte, ligne, rectangle, ellipse, polygone, plume |
| S C R H J K I | Tampon, clone, flou, netteté, densité −, densité +, pipette |
| X | Échanger couleur principale et secondaire |
| Ctrl+A / Ctrl+D / Ctrl+Maj+I | Tout sélectionner / désélectionner / intervertir |
| Ctrl+C / X / V / J | Copier / couper / coller / calque par copier |
| Ctrl+G / Ctrl+E | Grouper / fusionner vers le bas |
| Suppr / Échap / Entrée | Effacer la sélection / désélectionner / terminer un polygone ou un tracé |
| [ et ] | Taille du pinceau |
| Alt + clic | Pipette depuis n'importe quel outil |
| Espace + glisser, molette | Déplacer et zoomer la vue |
| Ctrl+Z / Ctrl+Y | Annuler / rétablir |
| Ctrl+S | Enregistrer dans le mod (et mettre à jour le projet s'il existe) |
| Ctrl+Alt+S / Ctrl+Maj+S | Enregistrer le projet / enregistrer le projet sous |
| Ctrl+N / Ctrl+O / Ctrl+I | Nouveau projet / ouvrir / importer une image |
| Ctrl+0 / Ctrl+, / Ctrl+Maj+L | Ajuster la vue / paramètres / basculer clair-sombre |
| Ctrl+K | Palette de commandes (actions, textures du mod et du jeu) |
| Ctrl+Maj+V / Ctrl+Maj+C | Vérifier le mod / comparer avec l'original du jeu |
| Ctrl+Maj+B / Ctrl+Maj+N | Traitement par lot / générateur |
| Ctrl+Maj+A | Atelier IA |
| Ctrl+Maj+E | Galerie d'effets |
| Ctrl+Maj+R | Recharger les textures dans le jeu |
| ² ou < (maintenu) | Voir l'original du jeu |


**3D (Phase 3)**

- Vues 2D, 3D ou 2D + 3D côte à côte (F2, F3, F4) avec la texture mise à jour en direct.
- Modèles intégrés (carte, booster, box, display, étagère, poster, table, mur), import OBJ, GLB,
  GLTF et FBX, et meshes OBJ du dossier `objects_meshes` du mod.
- Environnement HDR, soleil, ombres, grille, fil de fer, matériau réglable, capture PNG.
- Bouton « Peindre » : les outils de peinture agissent directement sur le modèle (clic droit pour tourner).
- Chaque face des modèles intégrés a sa propre zone dans la texture (patron déplié : face, dos,
  côtés, dessus, dessous). Les noms des faces s'affichent sur l'image 2D, et le panneau UV crée un
  calque gabarit coloré pour savoir où peindre.
- Maillage UV et coutures sur l'image 2D (Ctrl+U), réglage des UV, export OBJ, repères 2D.

## Installer

Chaque push sur `main` compile l'installateur Windows dans GitHub Actions
(onglet **Actions**, artefact `TCG-Texture-Studio-Windows`). Un tag `v*` crée une release.

## Développer

Prérequis : Node 22+, Rust stable, et WebView2 (déjà présent sur Windows 10/11).

```bash
npm install
npm run tauri dev     # lance l'appli en mode développement
npm run tauri build   # produit l'installateur
```

Technos : [Tauri 2](https://tauri.app) (Rust) pour l'accès aux fichiers, React + TypeScript pour l'interface.

## Feuille de route

Voir [ROADMAP.md](ROADMAP.md) pour les 15 phases et leur état.
