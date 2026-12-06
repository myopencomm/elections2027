# Boussole 2027

Deux quiz qui rapprochent les réponses de l'utilisateur des candidat·e·s à la présidentielle 2027 : un quiz programmes (10 mesures) et un quiz valeurs (13 affirmations générales, 5 axes). Une seule page HTML autonome, sans build, plus les photos dans `img/`.

Direction visuelle (inspirée de dejongm.com) : nuit bleue granuleuse, texte crème, cartes papier crème (schéma clair appliqué via `color-scheme:light` sur `.quiz`, `.ballot`, `.share`, `.cmpwrap`), bleu France et rouge en accent, police Inter Tight serrée, étiquettes `//`, filets fins, apparitions au défilement (`.rv`). En haut de page, des lignes de vitesse bleues et rouges ; les 10 lignes crème du milieu s'allument à chaque réponse du quiz 1.

## Structure (index.html)

- `Q` : les 10 affirmations (texte, thème, contexte).
- `C` : les 12 candidat·e·s notés. `v` = positions sur les 10 questions, de -2 (contre) à +2 (pour), `null` = non documenté (la question est ignorée pour ce candidat).
  Liens : `s` site officiel, `g` programme, `f` source des positions, `q`/`qs`/`qu` citation, source et URL, `qk` 1 = vraie citation, 0 = extrait de programme ou position affichée.
- `ALL` : les 38 déclaré·e·s au 6/12/2026 (nom, parti, site officiel s'il est connu, sinon fiche presidentielle-france.fr).
- Score : accord = 1 - |réponse - position| / 4, poids x2 si « compte beaucoup », lissé vers 50 % : (somme + 0,5) / (poids + 1).
- Les réponses sont gardées dans localStorage (clés `b27` et `b27v`). Rien n'est envoyé à un serveur.
- Quiz valeurs : `AX` (5 axes, `from` = questions de `Q` et signe servant à déduire le profil des candidats), `VQ` (13 affirmations, axe `a`, sens `s`). Profil utilisateur = moyenne réponse x sens par axe ; proximité = 1 - |écart| / 4, même lissage que le quiz 1.
- Tableau comparatif (`#comparer`, `drawCmp()`) : 10 sujets x candidat·e·s choisis (sélection gardée dans localStorage `b27c`), ligne « Vous » si le quiz 1 est fait, état du programme et nombre de sujets documentés.
- État du programme (`MAT`) : 3 = programme 2027 publié, 2 = en construction, 1 = pas encore de programme 2027. Constat daté du 6/12/2026, vérifié sur les pages programme ; à mettre à jour à chaque publication.
- Cohérence des chiffres (`COH`) : par candidat `[niveau 0-3, résumé, mesures, note]`, chaque mesure = `[sujet, chiffre 1, source 1, url 1, chiffre 2, source 2, url 2, verdict]` avec verdict `=` `≈` `↗` `≠` `…`. Affiché dans le tableau comparatif, les cartes de résultat et la liste `#coherence`.
- Date de mise à jour : constante `MAJ` dans index.html, affichée partout via `.maj`.
- Partage : `shareBlock()` / `drawCard()` dessinent en canvas une image story (1080x1920) ou post (1080x1350) avec le top 3 (et le profil pour le quiz valeurs). Instagram et TikTok n'ont pas de lien de partage web : sur mobile, le partage natif du téléphone (Web Share API avec fichier) ; sur ordinateur, téléchargement de l'image + texte copié. WhatsApp : partage natif ou `wa.me`. Facebook : `sharer.php` (Facebook n'accepte que l'URL, l'aperçu vient des balises og et de `og.jpg`).
- Photos : `img/<slug>.jpg` (320 px, carrées), récupérées le 6/12/2026 sur les sites officiels de campagne ou du parti ; `PH` dans index.html donne la source de chacune. Sans photo : initiales.

## Déploiement

- Site 100 % statique : n'importe quel hébergeur statique convient (ici Vercel, déploiement à chaque push sur main).
- Aucun secret dans ce dépôt : le site est 100 % statique.

## Sources des positions

- https://presidentielle-france.fr/candidats/ (fiches par candidat, souvent fondées sur les programmes 2022/2024)
- https://votons-2027.fr/candidats/lisnard/programme
- https://www.data.gouv.fr/datasets/candidats-a-lelection-presidentielle-2027-liste-partis-et-sources

## Mise à jour régulière (procédure)

1. Pages programme officielles : nouvelles publications ? Mettre à jour `MAT` (état du programme) et les liens `g`.
2. Positions `v` du quiz : revoir les candidat·e·s dont le programme 2027 est sorti.
3. Relevé `COH` : pour chaque candidat·e, rechercher les déclarations récentes sur les mesures déjà relevées et en ajouter une ou deux ; garder seulement des sources datées et fiables (programme, presse nationale), noter les agrégateurs douteux comme non retenus.
4. Changer `MAJ`, puis push sur main (déploiement automatique).

## À faire

- Cohérence : compléter les candidat·e·s « pas assez de données » (Glucksmann, Dupont-Aignan, Zemmour) quand leurs programmes seront chiffrés ; vérifier par une source primaire le chiffre franceinfo de Retailleau (40 000 places) et l'interview franceinfo d'Arthaud (22/05/2026).

- Vérifier chaque position avec les programmes officiels 2027 dès leur publication (Le Pen, Zemmour, Roussel, Dupont-Aignan, Lisnard…).
- Vérifier les fiches douteuses du site tiers (Roussel sur l'immigration, Glucksmann sur l'OTAN).
- Ajouter Villepin, Cazeneuve et Bertrand au quiz quand leurs positions seront publiques.
- Mettre à jour Tondelier après le vote des adhérent·e·s des Écologistes (10 au 13/12/2026).
- Vérifier que les liens de fiches construits automatiquement (petits candidats) existent bien.
- Photos manquantes : Villepin (dominiquedevillepin.fr est un domaine squatté sans rapport, lien retiré), petits candidats.
- Le profil « valeurs » des candidats est déduit de leurs positions de programme : à affiner quand les programmes 2027 seront publiés.
