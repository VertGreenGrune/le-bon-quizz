# Les grands films de Noël — classiques et histoires d’amour

20 questions sur les grands films de Noël : Maman, j’ai raté l’avion, La vie est belle, Le Père Noël est une ordure, Elfe… et les histoires d’amour des fêtes, de Love Actually à The Holiday.

20 questions, chacune avec un « 💡 Le saviez-vous ? » (sauf le « Dessine-moi »). Thème TV : 🎄 Noël. **Sans musique** : aucun son à ajouter. Pas de sondage, de « Qui de nous ? » ni de nuage de mots.

| #   | Type                       | Question                                                                                                              | Temps | Points |
| --- | -------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----- | ------ |
| 1   | Choix multiple             | Dans « Maman, j’ai raté l’avion » (1990), où la famille McCallister part-elle en vacances, en oubliant Kevin ?        | 20 s  | 1000   |
| 2   | Réponse libre              | Dans « Love Actually », Billy Mack chante « Christmas Is All Around ». Quel est le titre de la chanson d’origine ?    | 25 s  | 1000   |
| 3   | Associer                   | Associer 💞 Reliez chaque comédie romantique des fêtes à son couple.                                                  | 45 s  | 1000   |
| 4   | Curseur                    | En quelle année est sorti « La vie est belle » (« It’s a Wonderful Life ») de Frank Capra, avec James Stewart ?       | 25 s  | 1000   |
| 5   | Choix multiple             | Dans « La vie est belle », que se passe-t-il chaque fois qu’une cloche sonne ?                                        | 20 s  | 1000   |
| 6   | « Mytho ! »                | Mytho ! 🤥 Dans « Love Actually », quel instrument le petit Sam apprend-il pour impressionner Joanna ?                | 45 s  | 1000   |
| 7   | Vrai / faux                | Vrai ou faux : « Piège de cristal » (« Die Hard ») se déroule pendant la fête de Noël d’une entreprise.               | 15 s  | 1000   |
| 8   | Ordre                      | Remettez ces films dans l’ordre de leur sortie.                                                                       | 40 s  | 1000   |
| 9   | Réponse libre 🔔 buzzer    | 🔔 Buzzer ! Dans « Le Père Noël est une ordure », quel personnage joue Christian Clavier ?                            | 25 s  | 1000   |
| 10  | Choix multiple             | Dans « Love Actually », comment Mark déclare-t-il son amour à Juliet, devant sa porte ?                               | 20 s  | 1000   |
| 11  | Point sur l’image          | 📍 Dans « The Holiday », Iris (Kate Winslet) prête sa maison. Touchez le pays où se trouve son cottage.               | 25 s  | 1000   |
| 12  | Paris sur les réponses     | Paris 💰 Combien de minutes dure « Love Actually » ?                                                                  | 30 s  | 1000   |
| 13  | « Pas évident ! »          | Pas évident ! 💎 Citez un acteur ou une actrice de « Love Actually » (le plus rare possible).                         | 30 s  | 1000   |
| 14  | Choix multiple             | Dans « Miracle sur la 34e rue » (1947), dans quel grand magasin Kris Kringle est-il embauché comme Père Noël ?        | 20 s  | 1000   |
| 15  | « Dessine-moi »            | Dessine-moi ✏️ Quelque chose d’un film de Noël (à faire deviner !)                                                    | 90 s  | 1000   |
| 16  | Curseur                    | Quel âge a Kevin McCallister dans « Maman, j’ai raté l’avion » ?                                                      | 25 s  | 1000   |
| 17  | Vrai / faux                | Vrai ou faux : dans « Fantômes en fête » (« Scrooged », 1988), Bill Murray joue un personnage nommé Ebenezer Scrooge. | 15 s  | 1000   |
| 18  | Choix multiple             | Le film « Last Christmas » (2019) est construit autour des chansons de quel artiste ?                                 | 20 s  | 1000   |
| 19  | « Mytho ! »                | Mytho ! 🤥 Dans « Elfe », que met Buddy sur ses spaghettis au petit-déjeuner ?                                        | 45 s  | 1000   |
| 20  | Choix multiple 💰 enchères | Finale 🏆 Dans « Love Actually », dans quel quartier de Londres le Premier ministre retrouve-t-il Natalie ?           | 25 s  | 2000   |

Les questions « Point sur l’image » utilisent `images/world-map.jpg` (carte du monde libre, voir `CREDITS.md`).

## Importer

Toujours en privé :

```
pnpm --filter @lbq/server quiz:import content/quizzes/noel-films <e-mail du compte>
```

En ligne (serveur auto-hébergé) :

```
docker compose exec -T app node dist/import-quiz.js /content/noel-films <e-mail du compte>
```

## Comment jouer

« Équipes » pour un réveillon en famille, ou « Survie + Jokers » (3 cœurs) entre amis. La finale (question 20) vaut 2000 points avec des enchères : de quoi renverser le classement.
