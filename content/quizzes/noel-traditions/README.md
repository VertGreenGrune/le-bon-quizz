# Noël — traditions, légendes et histoires (très difficile)

20 questions très difficiles sur les traditions de Noël du monde entier, les légendes et l’histoire de la fête : saint Nicolas, les ogres islandais, le Caga Tió, Hans Trapp, la trêve des balais norvégienne…

20 questions, chacune avec un « 💡 Le saviez-vous ? » (sauf le « Dessine-moi »). Thème TV : 🎄 Noël. **Sans musique** : aucun son à ajouter. Pas de sondage, de « Qui de nous ? » ni de nuage de mots.

| #   | Type                                | Question                                                                                                                  | Temps | Points |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----- | ------ |
| 1   | Point sur l’image                   | 📍 Touchez sur la carte la ville dont saint Nicolas, le vrai, était l’évêque au IVe siècle.                               | 25 s  | 1000   |
| 2   | Choix multiple                      | Où reposent aujourd’hui la plupart des reliques de saint Nicolas ?                                                        | 20 s  | 1000   |
| 3   | Réponse libre                       | En Alsace, quel personnage sombre, tiré d’un chevalier brigand du XVe siècle, effraie les enfants pas sages ?             | 25 s  | 1000   |
| 4   | Vrai / faux                         | Vrai ou faux : c’est Coca-Cola qui a inventé le Père Noël habillé en rouge.                                               | 15 s  | 1000   |
| 5   | Choix multiple                      | En Catalogne, le Caga Tió est…                                                                                            | 20 s  | 1000   |
| 6   | Curseur                             | En quelle année est paru le poème « A Visit from St. Nicholas », qui a donné au Père Noël ses huit rennes ?               | 25 s  | 1000   |
| 7   | Associer                            | Associer 🎁 Reliez chaque pays à celui ou celle qui apporte les cadeaux.                                                  | 45 s  | 1000   |
| 8   | « Mytho ! »                         | Mytho ! 🤥 En Islande, l’un des 13 garçons de Noël s’appelle Kertasníkir. Qu’est-ce qu’il vole dans les maisons ?         | 45 s  | 1000   |
| 9   | Ordre                               | Remettez ces moments de l’histoire de Noël dans l’ordre chronologique.                                                    | 40 s  | 1000   |
| 10  | Réponse libre 🔔 buzzer             | 🔔 Buzzer ! Quel démon cornu, armé de verges, accompagne saint Nicolas en Autriche et en Bavière pour punir les enfants ? | 25 s  | 1000   |
| 11  | Choix multiple (plusieurs réponses) | Lesquels de ces desserts font partie des 13 desserts de Noël en Provence ? (Plusieurs bonnes réponses)                    | 25 s  | 1000   |
| 12  | Paris sur les réponses              | Paris 💰 Dans « The Twelve Days of Christmas », combien de cadeaux la bien-aimée reçoit-elle en tout ?                    | 30 s  | 1000   |
| 13  | « Mytho ! »                         | Mytho ! 🤥 En Norvège, quel objet cache-t-on la veille de Noël pour que les sorcières ne le volent pas ?                  | 45 s  | 1000   |
| 14  | « Pas évident ! »                   | Pas évident ! 💎 Citez un des rennes du Père Noël (le plus rare possible).                                                | 30 s  | 1000   |
| 15  | Choix multiple                      | « Douce nuit » a été joué pour la première fois en 1818 à Oberndorf, en Autriche. Avec quel instrument ?                  | 20 s  | 1000   |
| 16  | Vrai / faux                         | Vrai ou faux : au XVIIe siècle, le Parlement anglais, dominé par les puritains, a interdit les fêtes de Noël.             | 15 s  | 1000   |
| 17  | Curseur                             | En quelle année le bouc de Gävle, géant de paille dressé chaque année en Suède, est-il apparu pour la première fois ?     | 25 s  | 1000   |
| 18  | Point sur l’image                   | 📍 Touchez sur la carte la ville où se trouve le « village officiel du Père Noël », sur le cercle polaire.                | 25 s  | 1000   |
| 19  | « Dessine-moi »                     | Dessine-moi ✏️ Une tradition de Noël (à faire deviner !)                                                                  | 90 s  | 1000   |
| 20  | Choix multiple 💰 enchères          | Finale 🏆 Les 13 garçons de Noël islandais ont pour mère une ogresse mangeuse d’enfants. Comment s’appelle-t-elle ?       | 25 s  | 2000   |

Les questions « Point sur l’image » utilisent `images/world-map.jpg` (carte du monde libre, voir `CREDITS.md`).

## Importer

Toujours en privé :

```
pnpm --filter @lbq/server quiz:import content/quizzes/noel-traditions <e-mail du compte>
```

En ligne (serveur auto-hébergé) :

```
docker compose exec -T app node dist/import-quiz.js /content/noel-traditions <e-mail du compte>
```

## Comment jouer

« Équipes » pour un réveillon en famille, ou « Survie + Jokers » (3 cœurs) entre amis. La finale (question 20) vaut 2000 points avec des enchères : de quoi renverser le classement.
