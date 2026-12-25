# Musique et groupes — niveau avancé

26 questions sur rock, pop, jazz, musique classique et chanson française : vrais noms, instruments, anecdotes, avec une explication « 💡 Le saviez-vous ? » sur chaque réponse et une version anglaise de chaque question (parties « 🇬🇧 Bilingue FR / EN »). Pas de sondage ni de nuage de mots : chaque question rapporte des points. Pas d'image.

| #   | Type                                | Question                                                                                                         | Points |
| --- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Choix multiple                      | Quel groupe britannique a sorti l'album « The Dark Side of the Moon », célèbre pour son prisme sur la pochette ? | 1000   |
| 2   | Réponse libre                       | Freddie Mercury est un nom de scène. Quel était le vrai nom de famille du chanteur de Queen ?                    | 1000   |
| 3   | Associer                            | Relie chaque artiste à son vrai nom.                                                                             | 1000   |
| 4   | Vrai / faux                         | Vrai ou faux : le groupe AC/DC a été créé en Australie.                                                          | 1000   |
| 5   | Mytho !                             | Mytho ! 🤥 Avant de s'appeler les Beatles, quel nom portait le groupe fondé par John Lennon ?                    | 1000   |
| 6   | Choix multiple                      | Quel duo français a sorti en 1998 l'album « Moon Safari », avec le titre « Sexy Boy » ?                          | 1000   |
| 7   | Curseur                             | Combien de touches compte un piano standard ? Choisis le nombre avec le curseur.                                 | 1000   |
| 8   | Ordre                               | Remets ces instruments dans l'ordre, du plus aigu au plus grave.                                                 | 1000   |
| 9   | Réponse libre · 🔔 buzzer           | Quel chanteur américain surnommait-on « le King » ? Buzze le premier, puis dis ta réponse à voix haute.          | 1000   |
| 10  | Choix multiple (plusieurs réponses) | Lesquels de ces groupes viennent d'Irlande ? Attention, il y a plusieurs bonnes réponses : coche-les toutes.     | 1000   |
| 11  | Dessine-moi                         | Un joueur dessine un objet de musique secret sur son téléphone. Les autres, écrivez ce que vous devinez !        | 1000   |
| 12  | Choix multiple                      | De quel instrument jouait la légende du jazz Charlie Parker, surnommé « Bird » ?                                 | 1000   |
| 13  | Pas évident !                       | Écris un instrument de la famille des cuivres. Plus ta réponse est rare parmi les joueurs, plus tu gagnes !      | 1000   |
| 14  | Mytho !                             | Mytho ! 🤥 D'où vient le nom du groupe suédois ABBA ?                                                            | 1000   |
| 15  | Vrai / faux                         | Vrai ou faux : les paroles de « La Vie en rose » ont été écrites par Charles Aznavour.                           | 1000   |
| 16  | Paris sur les réponses              | Combien de symphonies numérotées Mozart a-t-il composées ? Donne ton estimation, puis parie sur la meilleure.    | 1000   |
| 17  | Réponse libre                       | Dans quel club de Liverpool les Beatles ont-ils joué près de 300 fois au début de leur carrière ?                | 1000   |
| 18  | Choix multiple                      | Quel compositeur français a écrit le « Boléro », qui répète la même mélodie de plus en plus fort ?               | 1000   |
| 19  | Liste chrono                        | Écris le nom des 4 membres de Queen, autant que tu peux avant la fin du temps.                                   | 1000   |
| 20  | Sur la même longueur d’onde         | Un joueur voit une cible cachée et donne un indice. Les autres, placez l'aiguille là où vous pensez qu'elle est. | 1000   |
| 21  | Choix multiple · 💰 enchères        | Sur une partition, combien de lignes compte une portée ?                                                         | 1000   |
| 22  | Curseur                             | Combien de cordes compte une grande harpe de concert ? Choisis le nombre avec le curseur.                        | 1000   |
| 23  | Réponse libre                       | Quel groupe de Seattle, mené par Kurt Cobain, a sorti l'album « Nevermind » en 1991 ?                            | 1000   |
| 24  | Choix multiple                      | Dans quel pays est né le reggae, avec des artistes comme Bob Marley ?                                            | 1000   |
| 25  | Patate chaude                       | Patate chaude : si tu as la bombe, réponds juste pour la passer à un autre joueur avant qu'elle explose !        | 1000   |
| 26  | Ordre                               | Grande finale ! Remets ces albums de Daft Punk dans l'ordre de sortie, du plus ancien au plus récent.            | 2000   |

Import (toujours en privé) :

```
pnpm --filter @lbq/server quiz:import content/quizzes/musique-avance <e-mail du compte>
```

Sur le serveur Docker (`deploy/`) :

```
docker compose exec app node dist/import-quiz.js /content/musique-avance <e-mail du compte>
```

À jouer de préférence avec les **Jokers**, à 3 joueurs ou plus (« Mytho ! », « Dessine-moi », « Patate chaude » et « Sur la même longueur d'onde » sont plus drôles à plusieurs).

Les réponses et explications ont été écrites de mémoire, sans consulter de source en ligne pendant la rédaction. Ce sont des faits connus et stables, mais vérifie-les (par exemple sur Wikipédia) avant de rendre ce quiz public.
