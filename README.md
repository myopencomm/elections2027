# Boussole 2027

Deux quiz qui rapprochent les réponses de l'utilisateur des candidat·e·s à la présidentielle 2027 : un quiz programmes (10 mesures) et un quiz valeurs (13 affirmations générales, 5 axes). Une seule page HTML autonome, sans build, plus les photos dans `img/`.

Direction visuelle (inspirée de dejongm.com) : nuit bleue granuleuse, texte crème, cartes papier crème (schéma clair appliqué via `color-scheme:light` sur `.quiz`, `.ballot`, `.share`, `.cmpwrap`), bleu France et rouge en accent, police Inter Tight serrée, étiquettes `//`, filets fins, apparitions au défilement (`.rv`). En haut de page, des lignes de vitesse bleues et rouges ; les 10 lignes crème du milieu s'allument à chaque réponse du quiz 1.

## Structure (index.html)

- `Q` : les 24 affirmations du quiz programmes (texte, thème, contexte), avec `lv` (niveau : 1 Essentiel = 10, 2 Approfondi = 17, 3 Complet = 24) et `d` (« En savoir plus » : définition, état du droit, chiffres sourcés). Une question n'entre dans le quiz que si au moins 5 des 11 candidat·e·s ont une position documentée.
- `CALL` : les candidat·e·s suivis ; `C` = ceux comparés dans le quiz (sans `out`). `v` = positions sur les 24 questions, de -2 (contre) à +2 (pour), `null` = non documenté (ignoré dans le score). `out` + `ou` : candidat·e retiré·e du quiz, avec la raison et la source (Tondelier, soutien à Mélenchon le 30/11/2026).
- `SRC` : pour chaque candidat·e et chaque sujet, l'extrait du programme et son lien (relevé le 6/12/2026 sur les pages officielles), affiché dans le tableau comparatif (« Voir le détail »).
  Liens : `s` site officiel, `g` programme, `f` source des positions, `q`/`qs`/`qu` citation, source et URL, `qk` 1 = vraie citation, 0 = extrait de programme ou position affichée.
- `ALL` : les 38 déclaré·e·s au 6/12/2026 (nom, parti, site officiel s'il est connu, sinon fiche presidentielle-france.fr).
- Score : accord = 1 - |réponse - position| / 4, poids x2 si « compte beaucoup », lissé vers 50 % : (somme + 0,5) / (poids + 1).
- Les réponses sont gardées dans localStorage (dans les tableaux de réponses, `"_"` = pas encore vue, `null` = passée ; clés `b27` = réponses, ★, priorités `P` et niveau du quiz 1 ; `b27v` = réponses et niveau du quiz 2 ; `b27c` = candidats du tableau). Rien n'est envoyé à un serveur.
- Couleurs neutres pour les positions (`tagC`, `PL`) : gris plein pour « pour », contour pour « contre », signes ++/+/=/−/−− ; jamais bleu/rouge, qui évoquent la droite et la gauche.
- Quiz valeurs : `AX` (5 axes, `from` = questions de `Q` et signe servant à déduire le profil des candidats), `VQ` (26 affirmations, axe `a`, sens `s`, niveau `lv` : 13 essentielles, 13 plus nuancées). Profil utilisateur = moyenne réponse x sens par axe ; proximité = 1 - |écart| / 4, même lissage que le quiz 1.
- Priorités : `DOM` regroupe les 24 questions en 8 grands sujets. Dans le résultat mesures (`#prioD`), l'utilisateur met jusqu'à 3 sujets en « Prioritaire » (poids 2) et autant qu'il veut en « Secondaire » (0,5) ; une question ★ ajoute 1 (`wt(k)`, utilisé par le score des candidats et des groupes de l'Assemblée).
- Parcours (proposé par Maxence, 9/12/2026) : une vue à la fois, choisie par l'ancre de l'adresse (`route()`, attribut `data-view` sur chaque section, `go(id)` pour naviguer). Accueil (`#haut`) : deux choix, « Faire le questionnaire » ou « Étudier les candidat·e·s » (`#comparer`, `#votes`, `#candidats` dans une même vue). Questionnaire : d'abord les valeurs (`#valeurs`, version courte), puis les mesures (`#quiz`). À la fin de chaque niveau, l'écran propose le résultat ou « 2 minutes de plus » (niveau suivant). Chaque résultat (`#vres`, `#res`) est un podium du top 3 avec, pour chacun, les sujets d'accord et d'écart (`whyProg`, `whyVal`), puis le détail et le partage sur demande. Le bilan complet (`#synth`) fait la moyenne des deux taux et mène au « pour aller plus loin » (tableau, votes, cohérence, fiche). Les priorités se règlent dans le résultat mesures (`#prioD`).
- Fiche bilan (`#bilan`, `drawBilan()`) : le profil de l'utilisateur sans aucun candidat (phrase de synthèse, priorités, 5 axes, avis tranchés, hésitations avec leurs fiches sourcées), vue « En bref » ou « En détail », impression via `body.pbil`. Les phrases suivent des seuils fixes (nettement ≥ 1,25, plutôt ≥ 0,5).
- Tableau comparatif (`#comparer`, `drawCmp()`) : 10 sujets x candidat·e·s choisis (sélection gardée dans localStorage `b27c`), ligne « Vous » si le quiz 1 est fait, état du programme et nombre de sujets documentés.
- État du programme (`MAT`) : 3 = programme 2027 publié, 2 = en construction, 1 = pas encore de programme 2027. Constat daté du 6/12/2026, vérifié sur les pages programme ; à mettre à jour à chaque publication.
- Cohérence des chiffres (`COH`) : par candidat `[niveau 0-3, résumé, mesures, note]`, chaque mesure = `[sujet, chiffre 1, source 1, url 1, chiffre 2, source 2, url 2, verdict]` avec verdict `=` `≈` `↗` `≠` `…`. Affiché dans le tableau comparatif, les cartes de résultat et la liste `#coherence`.
- Votes à l'Assemblée (`#votes`) : `VOTES` (bloc entre `/*VOTES*/` et `/*/VOTES*/`, généré par `tools/votes.py` à partir de `tools/votes.json`), un scrutin par entrée : `k` = question de `Q`, `n` = numéro du scrutin (17e législature), `d` = 1 si voter pour va dans le sens de l'affirmation, -1 sinon, `G` = [pour, contre, abstentions] par groupe, `obj` = intitulé officiel du scrutin (données ouvertes). Liens officiels (dans `votes.json`) : `dos` = dossier législatif (`https://www.assemblee-nationale.fr/dyn/17/dossiers/<dos>`), `am` = amendement voté (`…/dyn/17/amendements/<am>`, ex. `0613/AN/4`), `jo` = [identifiant JORFTEXT, libellé] de la loi promulguée sur Légifrance. `GRP` = les 11 groupes ; `GMAP` = candidat·e → groupe de son parti (Mélenchon LFI, Roussel GDR, Attal EPR, Philippe HOR, Retailleau DR, Le Pen RN). Position d'un groupe sur un vote = (pour − contre) / votants (moins de 2 votants : non compté), sur un sujet = moyenne x 2 (échelle −2 à +2). « Écart » programme/votes = 2 crans ou plus. Date du relevé : `VMAJ`.
- Date de mise à jour : constante `MAJ` dans index.html, affichée partout via `.maj`.
- Résultats : score lissé vers 50 % (`(somme + 0,5) / (poids + 1)`, donc 95 % au plus pour 10 réponses identiques) ; le podium indique la couverture (« sur N de vos M réponses ») et affiche ex æquo les écarts de 3 points ou moins (`rankOf`). Le résultat valeurs commence par une phrase de profil sans nom (`profLine`), avant le podium. Les priorités sont proposées sur l'écran de fin, avant le résultat. Cohérence : verdict d'ensemble seulement à partir de 2 mesures comparées (`cohK`).
- Tests : `node tests/run.cjs` (Playwright ; `PLAYWRIGHT_PATH` et `CHROME_PATH` facultatifs). Calculs (maximum lissé, réponses opposées, données manquantes, ex æquo, moyenne du bilan), fins de niveau et rechargement, cohérence, et aucune requête sortante pendant un parcours complet. `window.B27` expose aux tests les données publiques et les fonctions de calcul.
- Partage : `shareBlock()` / `drawCard()` dessinent en canvas une image story (1080x1920) ou post (1080x1350) avec le top 3 (et le profil pour le quiz valeurs). Instagram et TikTok n'ont pas de lien de partage web : sur mobile, le partage natif du téléphone (Web Share API avec fichier) ; sur ordinateur, téléchargement de l'image + texte copié. WhatsApp : partage natif ou `wa.me`. Facebook : `sharer.php` (Facebook n'accepte que l'URL, l'aperçu vient des balises og et de `og.jpg`).
- Photos : `img/<slug>.jpg` (320 px, carrées), récupérées le 6/12/2026 sur les sites officiels de campagne ou du parti ; `PH` dans index.html donne la source de chacune. Sans photo : initiales.

## Déploiement

- Site 100 % statique : n'importe quel hébergeur statique convient (ici Vercel, déploiement à chaque push sur main).
- Aucun secret dans ce dépôt : le site est 100 % statique.
- Informations légales (`#legal`, bas de page) : mentions légales (éditeur non professionnel anonyme au sens de la LCEN, identité connue de l'hébergeur Vercel), confidentialité (réponses uniquement en localStorage `b27`, `b27v`, `b27c` ; bouton d'effacement ; opposition à la mesure d'audience `b27na`, signal Global Privacy Control respecté), conditions d'utilisation, période électorale, crédits (photos depuis `PH`). Contact : maboussole2027@proton.me et issues GitHub (formulaires `.github/ISSUE_TEMPLATE/` : correction, droit de réponse) ; demande non publique : e-mail ou hébergeur. Date de ces informations : en tête de la section, à changer à chaque modification.
- Période électorale : aucune modification du site la veille et le jour de chaque tour (16 au 18 avril et 30 avril au 2 mai 2027, outre-mer compris). Le relevé automatique s'arrête seul (`RESERVE` dans votes.py) ; ne rien pousser à la main ces jours-là. Pas de publicité payante pour le site pendant la campagne (code électoral, art. L. 52-1), aucun résultat agrégé des réponses (sinon ce serait un sondage).
- Police Inter Tight hébergée dans `fonts/` (SIL OFL 1.1, `fonts/OFL.txt`) : aucun appel à Google Fonts.
- Mesure d'audience : Vercel Web Analytics (offre gratuite, sans cookie), activé sur le projet Vercel ; script `/_vercel/insights/script.js` chargé en bas de index.html, sauf opposition (`b27na`), signal Global Privacy Control ou aperçu local. Statistiques dans le tableau de bord Vercel, onglet Analytics.
- Relevé des votes chaque lundi : `.github/workflows/votes.yml` (GitHub Actions, aucun secret : jeton GitHub du dépôt). Il lance `python3 -I tools/votes.py --auto`, qui télécharge les données ouvertes de l'Assemblée, réécrit le bloc `VOTES`, met la date du relevé (`maj`) à jour et note le dernier scrutin examiné (`vu`), puis pousse sur main (donc déploie). Les nouveaux scrutins qui touchent un sujet du quiz (mots-clés `SUJETS` dans votes.py) sont listés dans l'issue GitHub « Nouveaux votes à relire » : ils ne sont ajoutés au site qu'après relecture (étape 4 ci-dessous). Lancement manuel : onglet Actions > « Votes de l'Assemblée » > Run workflow.

## Sources des positions

- https://presidentielle-france.fr/candidats/ (fiches par candidat, souvent fondées sur les programmes 2022/2024)
- https://votons-2027.fr/candidats/lisnard/programme
- https://www.data.gouv.fr/datasets/candidats-a-lelection-presidentielle-2027-liste-partis-et-sources

## Mise à jour régulière (procédure)

1. Pages programme officielles : nouvelles publications ? Mettre à jour `MAT` (état du programme) et les liens `g`.
2. Positions `v` et extraits `SRC` : relire les pages programme (surtout celles des candidat·e·s sans programme 2027 complet) ; ajouter une question au niveau Complet seulement si au moins 5 candidat·e·s ont une position documentée.
3. Relevé `COH` : pour chaque candidat·e, rechercher les déclarations récentes sur les mesures déjà relevées et en ajouter une ou deux ; garder seulement des sources datées et fiables (programme, presse nationale), noter les agrégateurs douteux comme non retenus.
4. Votes : partir de l'issue « Nouveaux votes à relire » (relevé du lundi), garder les scrutins qui portent directement sur une mesure du quiz (texte entier, article ou amendement qui porte la mesure ; pas de motion de censure ni de vote de procédure), les ajouter dans `tools/votes.json` avec leur sens `d` et leurs liens officiels (`dos` et `am` : liens « dossier » et « amendement » de la fiche du scrutin sur assemblee-nationale.fr ; `jo` : lien Légifrance du dossier, une fois la loi promulguée), puis `python3 -I tools/votes.py` (télécharge les données ouvertes de l'Assemblée et réécrit le bloc `VOTES`).
5. Changer `MAJ`, puis push sur main (déploiement automatique).

## À faire

- Cohérence : compléter les candidat·e·s « pas assez de données » (Glucksmann, Dupont-Aignan, Zemmour) quand leurs programmes seront chiffrés ; vérifier par une source primaire le chiffre franceinfo de Retailleau (40 000 places) et l'interview franceinfo d'Arthaud (22/05/2026).

- Vérifier chaque position avec les programmes officiels 2027 dès leur publication (Le Pen, Zemmour, Roussel, Dupont-Aignan, Lisnard…).
- Vérifier les fiches douteuses du site tiers (Roussel sur l'immigration, Glucksmann sur l'OTAN).
- Ajouter Villepin, Cazeneuve et Bertrand au quiz quand leurs positions seront publiques.
- Après le vote des Écologistes (13/12/2026) : retirer définitivement Tondelier de la liste ou la réintégrer (`out`).
- Positions encore manquantes : Arthaud (le dépliant 2026 n'a pas pu être lu), Zemmour et Le Pen (pas de programme 2027) ; viser 50 questions quand les programmes seront plus détaillés.
- Vérifier que les liens de fiches construits automatiquement (petits candidats) existent bien.
- Photos manquantes : Villepin (dominiquedevillepin.fr est un domaine squatté sans rapport, lien retiré), petits candidats.
- Votes : 13 sujets sans vote retenu (nucléaire, Europe, 32 h, RIC, fonctionnaires, héritage, dépenses, SMIC, VIe République, primauté du droit, électricité, service national, uniforme) ; en ajouter quand l'Assemblée votera sur ces mesures. Une nouvelle législature (dissolution) demandera de nouveaux codes de groupes dans `tools/votes.py`.
- Le profil « valeurs » des candidats est déduit de leurs positions de programme : à affiner quand les programmes 2027 seront publiés.
