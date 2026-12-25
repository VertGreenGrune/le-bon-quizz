# Sport — niveau expert

28 questions sur tous les sports : records, règles, mots du métier, anecdotes, avec une explication « 💡 Le saviez-vous ? » sur chaque réponse et une version anglaise de chaque question (parties « 🇬🇧 Bilingue FR / EN »). Pas de sondage ni de nuage de mots : chaque question rapporte des points. Pas d'image.

| #   | Type                                | Question                                                                                                                 | Points |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------ |
| 1   | Choix multiple                      | Quelle est la seule sélection à avoir participé à toutes les phases finales de la Coupe du monde de football masculine ? | 1000   |
| 2   | Vrai / faux                         | Vrai ou faux : le tir à la corde a déjà été une épreuve officielle des Jeux olympiques.                                  | 1000   |
| 3   | Réponse libre                       | Quel coureur cycliste belge, cinq fois vainqueur du Tour de France, était surnommé « le Cannibale » ?                    | 1000   |
| 4   | Choix multiple                      | Au tennis, quand l'arbitre annonce « fifteen-love », que veut dire le mot « love » ?                                     | 1000   |
| 5   | Curseur                             | À quelle hauteur, en centimètres, se trouve le cercle d'un panier de basket ?                                            | 1000   |
| 6   | Associer                            | Relie chaque mot à son sport.                                                                                            | 1000   |
| 7   | Mytho !                             | Mytho ! 🤥 En 1891, qu'a utilisé James Naismith comme paniers pour le tout premier match de basket ?                     | 1000   |
| 8   | Choix multiple                      | Dans quelle discipline Dick Fosbury a-t-il inventé, en 1968, la technique qui porte son nom ?                            | 1000   |
| 9   | Ordre                               | Remets ces sports dans l'ordre, selon le nombre de joueurs d'une équipe sur le terrain, du plus petit au plus grand.     | 1000   |
| 10  | Réponse libre · 🔔 buzzer           | Quel boxeur a dit « Vole comme un papillon, pique comme une abeille » ? Buzze, puis réponds à voix haute.                | 1000   |
| 11  | Choix multiple (plusieurs réponses) | Lesquels de ces sportifs ont gagné l'or aux Jeux olympiques ? Il y a plusieurs bonnes réponses : coche-les toutes.       | 1000   |
| 12  | Paris sur les réponses              | À Wimbledon en 2010, Isner a battu Mahut en 11 h. Combien de jeux a-t-il gagnés dans le dernier set ?                    | 1000   |
| 13  | Dessine-moi                         | Un joueur dessine un objet de sport secret sur son téléphone. Les autres, écrivez ce que vous devinez !                  | 1000   |
| 14  | Choix multiple                      | En boxe professionnelle masculine, combien de temps dure un round ?                                                      | 1000   |
| 15  | Vrai / faux                         | Vrai ou faux : au golf, un « bogey » veut dire un coup de moins que le par.                                              | 1000   |
| 16  | Pas évident !                       | Écris un pays qui a déjà organisé les JO d'été. Plus ta réponse est rare parmi les joueurs, plus tu gagnes !             | 1000   |
| 17  | Curseur                             | Quel est le record du monde du 100 m masculin, établi par Usain Bolt en 2009 ? Choisis le temps en secondes.             | 1000   |
| 18  | Réponse libre                       | Au sumo, comment s'appelle le plus haut grade, celui de grand champion ?                                                 | 1000   |
| 19  | Choix multiple                      | Quel nageur détient le record du nombre de médailles d'or olympiques ?                                                   | 1000   |
| 20  | Sur la même longueur d’onde         | Un joueur voit une cible cachée et donne un indice. Les autres, placez l'aiguille là où vous pensez qu'elle est.         | 1000   |
| 21  | Mytho !                             | Mytho ! 🤥 Les Phryges étaient les mascottes des Jeux de Paris 2024. Que représentaient-elles ?                          | 1000   |
| 22  | Choix multiple · 💰 enchères        | Au snooker, combien de points vaut la boule noire ?                                                                      | 1000   |
| 23  | Réponse libre                       | En patinage artistique, quel saut est le seul à décoller en avant ?                                                      | 1000   |
| 24  | Liste chrono                        | Écris le nom des 10 épreuves du décathlon, autant que tu peux avant la fin du temps.                                     | 1000   |
| 25  | Curseur                             | Combien pèse le poids que lancent les athlètes masculins ? Choisis le poids en kilos avec le curseur.                    | 1000   |
| 26  | Choix multiple                      | Combien de temps dure un match de rugby à XV, sans compter les arrêts de jeu ?                                           | 1000   |
| 27  | Patate chaude                       | Patate chaude : si tu as la bombe, réponds juste pour la passer à un autre joueur avant qu'elle explose !                | 1000   |
| 28  | Ordre                               | Grande finale ! Remets ces balles et ballons dans l'ordre, du plus petit au plus gros.                                   | 2000   |

Import (toujours en privé) :

```
pnpm --filter @lbq/server quiz:import content/quizzes/sport-expert <e-mail du compte>
```

Sur le serveur Docker (`deploy/`) :

```
docker compose exec app node dist/import-quiz.js /content/sport-expert <e-mail du compte>
```

À jouer de préférence avec les **Jokers**, à 3 joueurs ou plus (« Mytho ! », « Dessine-moi », « Patate chaude » et « Sur la même longueur d'onde » sont plus drôles à plusieurs).

Les réponses et explications ont été écrites de mémoire, sans consulter de source en ligne pendant la rédaction. Ce sont des faits connus et stables, mais vérifie-les (par exemple sur Wikipédia) avant de rendre ce quiz public.
