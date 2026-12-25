# Le Bon Quizz — Architecture & Plan

## 1. Overview

```
┌──────────────┐        ┌───────────────────────────┐        ┌──────────────┐
│ Shared screen│◄──WS──►│      Game server (Node)    │◄──WS──►│ Phones (xN)  │
│ (host / TV)  │        │  Socket.IO room per PIN    │        │ ▲ ◆ ● ■      │
└──────────────┘        │  State machine + timer     │        └──────────────┘
                        │  Scoring                   │
┌──────────────┐  HTTP  │  REST API (quizzes, auth)  │
│ Quiz editor  │◄──────►│                            │──► PostgreSQL / S3        
└──────────────┘        └───────────────────────────┘
```

Parts:
- **A. Game server** — state machine, PIN rooms, players, timer, scoring, reconnection.
- **B. Shared screen (host view)** — lobby (PIN + QR + names), question + countdown,
  answer counter, reveal + distribution chart, leaderboard, podium, host controls, sound.
- **C. Player controller (phone)** — join (PIN/QR → nickname), 2–4 colored shape buttons
  (question text is only on the shared screen), feedback (correct/wrong, points, rank),
  vibration, wake-lock, portrait layout.
- **D. Quiz editor (dashboard)** — CRUD quizzes/questions, time limit, points, images,
  start a game, game history + CSV export.
- **E. API, DB, auth** — Prisma models, REST endpoints, host auth (players are anonymous).
- **F. Infra** — Docker, CI, deployment, Sentry
  (no Redis / multi-instance: ~6 players per game, 15 max — one process is enough).

## 2. Game state machine (server-authoritative)

```
LOBBY → QUESTION_INTRO → ANSWERING → REVEAL → LEADERBOARD ─┐
          ▲                                                 │ more questions
          └─────────────────────────────────────────────────┘
                          last question: REVEAL → PODIUM → ENDED
```

- **End of the quiz** (T66): the last question's REVEAL goes **straight to the PODIUM** (« Voir le
  podium »), with no ranking before it, so the podium reveals the final order. The `podium`
  payload lists everyone (up to `LEADERBOARD_SIZE`): the TV shows the top 3, then the 4th and
  after under it once the winner is revealed; the phones the top 3 + their own place. « Survie »
  over before the last question: the ranking (« dernier survivant ») still comes first.

- `QUESTION_INTRO`: question shown alone on the host screen, phones show "get ready". Length
  (`introDurationMs`, sent as `game:state.introMs`): the reading time — 5 s, + 1 s per 15
  characters of text beyond 50 —, at least **8 s** (`JOKER_INTRO_MS`) when the game has the joker
  engine (Jokers option or « Survie ») and the question takes jokers (the TV shows « 🃏 Jouez vos
  jokers ! » + countdown, the phones a big joker bar), at most 15 s. The host can skip it; it
  freezes with a pause.
  A question with « Enchères » (T64) starts QUESTION_INTRO with a **bid stage** of `AUCTION_BID_MS`
  (10 s, `game:state.auction.stage = 'bid'`, no `introMs`, no `question:show` yet): « Passer » or
  the timer closes the bids (`stage: 'play'`, `question:show` sent), then the usual intro.
- `ANSWERING`: server starts timer (`timeLimitSec`); ends when timer expires or all answered —
  for the types whose answers can be cancelled (T43), **2 s** after the last answer
  (`ALL_ANSWERED_GRACE_MS`, TV « ✅ Tout le monde a répondu ! »); a cancel meanwhile stops the reveal.
- `REVEAL`: correct answer + distribution sent to host; per-player result sent to each phone.
- Host drives transitions with `host:next` (except the automatic end of `ANSWERING`).
- **Pause** (`Game.ts`): during `QUESTION_INTRO` / `ANSWERING`, a player who still has to answer
  (no answer yet, not excused) or the host screen offline for more than `PAUSE_GRACE_MS` (2 s)
  pauses the game; a question entered while someone is offline starts paused. The timer freezes
  at its value when the first one dropped (grace given back; a timer running out during the
  grace pauses instead of ending the phase); `responseMs` excludes the paused time; answers →
  `GAME_PAUSED`. `game:state.paused` lists who it waits for. Once everyone is back — or the host
  sends `host:resume` (« Continuer sans… »: missing players are excused = absent for this
  question only, not awaited, not "present" for team averages) or kicks them — `game:resuming
  { inMs: 3000 }` then the timer goes on (a new drop during the countdown cancels it). `host:next`
  / `host:end` during a pause skip it. REVEAL / LEADERBOARD / PODIUM never pause (offline players
  are flagged in `lobby:players`). Socket.IO heartbeat is 5 s + 5 s so silent drops are seen
  within ~10 s.
- **Manual pause** (T39): « ⏸ Pause » (TV or remote, `host:pause`) during QUESTION_INTRO /
  ANSWERING pauses exactly like a drop (timer frozen, answers `GAME_PAUSED`, `responseMs` excludes
  it, sound clip paused), `game:state.paused.byHost: true` (« ⏸ Pause demandée par l'animateur »), until
  `host:resume` (« ▶ Reprendre », then the 3-2-1). Players still missing keep it paused: a second
  `host:resume` is « Continuer sans… ». A phase change (`host:next` / `host:end`) ends it.
- **« Télécommande »** (T39, host remote on a phone): the TV's « 📱 Télécommande » dialog shows
  (on demand only) a QR code to `<origin>/remote/<PIN>#<remoteToken>` — 24 random bytes,
  separate from the `hostToken`, in the fragment so it never reaches HTTP logs; kept in the phone's
  `localStorage` per PIN. A remote gets the host events (it joins `game:<PIN>` + `game:<PIN>:host`)
  but **never counts as the TV** (`hostMissing` unchanged); every host action accepts its
  `remoteToken`; it alone gets the answer (`remote:answer`, `answerText(q)` + explanation, PIN
  zone). « Déconnecter la télécommande » = new token, remotes told (`remote:revoked`) and dropped.
  In memory only (`Game.ts`), no DB.
- **« 📱 Sans TV »** (T69, `host:create { screen: 'phones', where: 'room' | 'remote' }`,
  `game/phones.ts`): no shared screen. The host's phone creates the game, then joins it as a
  player and drives it with its `hostToken` (kept in `localStorage`, never attached as a TV: no
  `hostMissing` pause). Every host-room event goes to the whole game — `question:show` without
  « avant » once a « disparu » question's answers start —, the « Dessine-moi » strokes go to every
  phone but the drawer's, a phone's resync re-sends them, and « Buzzer » questions are played as
  normal questions. `game:state.screen: 'phones'` (+ `where`): each phone shows the question (intro,
  then a strip above the answer screen, choice texts on the buttons), the reveal and the ranking;
  the lobby has the QR code; sound clips play on the host's phone (`room`) or every phone
  (`remote`). A chained game keeps the mode.
- **« 🔁 Enchaîner un quiz »** (T48, `Game.handOver` / `takeOver`, `GameManager.chain`): at PODIUM
  or ENDED the TV and the remote pick another quiz (`host:quizzes`: own + shared quizzes of the
  host who created the room, + the demo) and its options; `host:chain` ends the current game (a
  PODIUM is saved like `host:end`, without broadcasting ENDED) and replaces it by a **new `Game`
  with the same PIN**: same `hostToken` / `remoteToken`, TV and remote sockets, players (ids,
  session tokens, nicknames, avatars, connection, team if it still exists; kicked ones left out),
  scores / streaks at 0, LOBBY. `game:state.round` (2, 3…) tells the clients to start from a fresh
  state; a phone that saw ENDED restores its session. New players can still join the new lobby.
- **« 🌙 Classement de la soirée »** (T66): each player carries `evening { score, quizzes }` from
  one chained quiz to the next (`handOver` adds the finished quiz's score; kicked players drop
  out; a newcomer starts at 0). From the 2nd quiz on, `game:state.evening` (everyone, best first)
  is sent in LOBBY (the quizzes before) and at PODIUM / ENDED (this one included). TV: a panel in
  the lobby, and « 🌙 Classement de la soirée » / « 🏆 Podium du quiz » at the podium (also from the
  remote: `remote:tv` `evening`); phones: « 🌙 Soirée : 2e sur 6 · 5400 pts »; remote: the list.
  In memory only (not in the reports).
- **« 🧪 Tester »** (T66, editor): « 🧪 Tester » (whole quiz) and « 🧪 Tester cette question »
  save, then open `/host/new?quizId=…&test=1[&question=<n>]` in a new tab → `host:create { test:
  true, questions?: [index] }`: only those questions (`pickQuestions` in `socket/index.ts`),
  **never saved** (no `GameSession`, so no history nor « joué » count), `game:state.test` → « 🧪 Test »
  on the TV header and the phone lobby; the TV lobby has « 📱 Ouvrir un téléphone » (a phone-sized
  window on `/join?pin=`, one per browser since the phone session is kept per browser).

## 3. Scoring

- Correct answer: `points = round(basePoints * (1 - (responseMs / timeLimitMs) / 2))`
  (`basePoints` default 1000; 0 / 1000 / 2000 per question setting). Wrong / no answer: 0.
- Streak bonus: `streak` = consecutive correct answers including this one (reset to 0 by a
  wrong or missing answer). A correct answer earns `min(100 * (streak - 1), 500)` extra points
  (1st → +0, 2nd → +100, …, 6th and later → +500), added to `pointsEarned` and the total score.
  A 0-point question awards no bonus but still extends the streak.
- `responseMs` is measured **on the server** from the `ANSWERING` start.
- **Media** (any question type, optional, host screen only — phones never get them):
  `audio: { url, startSec ≥ 0, durationSec 5–30 (default 15) }` — the excerpt plays from the start
  of `ANSWERING`, looped, stops at `REVEAL`, pauses with the game and resumes after the 3-2-1
  (`audioOnReveal: true` = plays once at `REVEAL` instead); the other host sounds are ducked
  meanwhile (`apps/web/src/host/clipPlayer.ts`). TV volumes (T41, « 🔊 Son » in the TV header,
  `host/soundSettings.tsx`, `localStorage`): « Musique et effets » (every other host sound) and
  « Extraits du quiz » (the clip), 0–100 % each, plus « Tout couper ». **« 📻 Radio du thème »** (same menu,
  default; `host/radio.ts`): the TV plays the theme's free SomaFM station (`ThemeDefinition.radio`:
  classic Secret Agent, Halloween Doomed, Noël Christmas Lounge, Rétro Underground 80s, Espace
  Space Station Soma) in every phase — ½ of the « Musique et effets » level, ¼ while a question is
  on screen —, **stopped when the question has a sound** (QUESTION_INTRO + ANSWERING, or REVEAL with
  `audioOnReveal`; restarted live afterwards), replacing the lobby loop; « Musique du jeu » = the
  built-in lobby loop only (`lbq:host:ambiance`). A stream error / no sound within 12 s → back to
  the game music with « Radio injoignable ». SomaFM refuses headless browsers (403): the e2e runs
  build with `VITE_DEFAULT_AMBIANCE=game` and mock the station. `imageEffect` (`blur` 30 px
  → 0, `zoom` ×6 on a point → ×1, `pixelate` 8 blocks → full; only with `imageUrl`): the picture
  clears up over the answering time (frozen while paused), fully clear at `REVEAL`
  (`apps/web/src/components/RevealImage.tsx`). Scoring is unchanged (faster = more points).
- **« Annuler ma réponse »** (T43, `apps/server/src/game/answerCancel.ts` + `Game.unanswer`):
  during `ANSWERING` the « Réponse envoyée ! » screen offers « ↩︎ Annuler ma réponse »
  (`player:unanswer`): the answer is removed (`answer:count` goes down), the phone goes back to the
  answer screen and the next answer is scored from **its own** time. Every type except « Buzzer »
  questions, `DRAW` and `BLUFF` (`answerCancellable` in shared); refused while paused
  (`GAME_PAUSED`), for a Copieur's copied answer, and after `MAX_ANSWER_CANCELS` (3) per question
  per player (`CANCEL_REFUSED`). Copieur: when the **target** cancels, the copies of its answer are
  removed too (copiers of copiers included) and redone when it answers again. Jokers already played
  stay played (still one per question) and apply to the new answer (Double, Bouclier, Voleur at the
  reveal; a Sablier halves the new time); a player who cancelled can be hit by a Gel / Brouilleur
  (no answer any more) and a frozen player can't answer again during the freeze.
- **Explanation** (T37, any question type, optional): `explanation` (≤ 300 characters,
  `EXPLANATION_MAX_LENGTH`, trimmed, empty = none) — « 💡 Le saviez-vous ? ». Sent **only from
  REVEAL on** (`question:reveal.explanation` to the TV, `player:result.explanation` to each phone,
  re-sent by both resyncs), never in `question:show` / `question:prompt`; saved on
  `QuestionResult.explanation` for the report.
- **« Select all »** (T37): an `MCQ` with **2 or more** correct choices, not played with the buzzer
  (`isMultipleAnswer`). Phones toggle the shapes and send them with « Valider » as
  `choiceIndexes`; right **only if the set equals the correct choices** (no partial points), then
  the usual time points (from the validation), streak, team averages, « Survie » heart. Every
  ticked choice counts in `distribution`; `RevealDetails.multiple.allFound` = players who ticked
  exactly the right set. Jokers as usual: 50/50 hides wrong choices, Copieur copies the whole
  selection, Brouilleur's moving buttons become toggles. Single-answer MCQ, TRUE_FALSE and POLL are
  unchanged (one tap).
- **Question types** (`Question.type`): `MCQ` and `TRUE_FALSE` (shape buttons, ≥ 1 correct
  choice), plus:
  - `TYPE_ANSWER` (réponse libre): players type ≤ 40 characters; correct if it matches one of the
    1–10 `acceptedAnswers` (`MAX_ACCEPTED_ANSWERS`) after normalizing both sides (trim, lower case, no accents /
    punctuation / extra spaces, leading article le/la/les/l'/un/une/des ignored). With
    `typoTolerance` (default on) a Levenshtein distance of 1 is accepted for normalized answers
    of 5–9 characters, 2 for 10+; answers containing a digit must match exactly
    (`apps/server/src/game/matching.ts`). Points as above.
  - `POLL` (sondage): 2–4 choices, no correct answer, 0 points for everyone; the streak is
    left **unchanged** (neither broken nor extended, answered or not).
  - `SLIDER` (curseur): `slider { min, max, step, correct, margin, unit? }`; a guess in
    [min, max] is correct if `|guess − correct| ≤ margin`, and earns the time-based points ×
    `(1 − 0.5 × distance / margin)` (exact = full, edge = half; margin 0 = exact only, full
    points). Outside the margin: wrong, 0 points, streak broken.
  - `ORDER` (remettre dans l'ordre, T27): 3–6 different `items`, stored in the right order; TV and
    phones show them shuffled (one shuffle per question, never leaving an item in its place) and
    labelled A, B, C…; players answer `order` = shown indexes, first to last. Points = time-based
    points × share of items in the right place; only a fully right order is correct (streak).
  - `PIN` (point sur l'image, T27): `imageUrl` required, no `imageEffect`, `zone { x, y, radius }`
    in picture fractions (x in widths, y in heights — an ellipse on a non-square picture). The
    phones get the picture for this type only. Inside the zone: correct, full time-based points;
    outside: wrong, half the points at the edge fading to 0 at 0.2 beyond it
    (`apps/server/src/game/questionTypes/pin.ts`).
  - `WHO_OF_US` (« Qui de nous ? », T27): players vote for a player of the game (oneself
    included). No right answer, streak unchanged; with `majorityBonus` the voters of the most
    voted player(s) (ties included) get +200 (`WHO_OF_US_MAJORITY_BONUS`), else 0.
  - `WORD_CLOUD` (nuage de mots, T27): free text ≤ 20 characters, grouped after normalization like
    typed answers; no right answer, 0 points, streak unchanged.
  - `BLUFF` (« Mytho ! », T26, Fibbage-like): `truth` (≤ 40 characters) + `voteTimeSec` (5–120,
    default 20; `timeLimitSec` default 45 = writing time). `ANSWERING` has two **stages** (same
    phase, new timer — the pause, the 3-2-1 and the rejoin work as usual): **write** — each phone
    sends a lie (`player:answer { text }`, stored, not scored, a new one replaces it; refused
    with `LIE_TOO_CLOSE` when `matchesAnswer(lie, [truth], typoTolerance = true)`); ends when
    every awaited player wrote one, on the timer or on `host:next` → **vote** — the lies (merged
    after normalization, first spelling kept) + the truth, shuffled once, are the options; each
    phone votes `{ choiceIndex }` (the scored answer, through `recordAnswer`), never for its own
    lie (`INVALID_PAYLOAD`). Finding the truth = `basePoints` (correct, streak); each player who
    voted for your lie = `basePoints × BLUFF_FOOL_SHARE` (+250), at most `basePoints ×
    BLUFF_FOOL_MAX_SHARE` (+500) in all (`bluffFoolPoints`), added at the reveal even without
    a vote. No time points. Phones never get which option is true before the reveal. A kicked
    player's lie is dropped while writing. Jokers: Copieur copies the vote (a copied vote for
    one's own lie scores nothing), 50/50 hides half of the others' lies once the vote starts, Gel
    blocks the first 5 s of the vote, no Brouilleur nor Sablier
    (`apps/server/src/game/questionTypes/bluff.ts`).
  - `DRAW` (« Dessine-moi », T30, Pictionary-like): `words` (0–30, ≤ 30 characters; none = the
    built-in French list `DRAW_WORDS`, no word twice in a game), `timeLimitSec` default 90, no
    `imageUrl` (the TV shows the drawing). At `QUESTION_INTRO` the server picks the **drawer**:
    among the connected players, one who drew the fewest times (everyone draws before anyone
    draws twice; join order; team mode: the teams take turns) and a word. Only the drawer's
    `question:prompt` has the word (TV: blanks `wordHint`); the drawer sends stroke chunks
    (`player:draw`, integer points in a 1000 × 750 space, throttled every 60 ms by the phone,
    ≤ 1000 strokes / 20 000 points), relayed to the host room (`draw:strokes`), never images.
    Drawer's pad (T56, `player/draw.tsx`): the biggest 4:3 pad that fits; phone held sideways = tools
    on the side (orientation unlocked while drawing, `allowRotation`); strokes drawn smoothed
    (quadratic curves through the midpoints, `lib/drawing.ts` `smoothSegments`, same on the TV's
    SVG); one finger draws (second finger / palm ignored); « Annuler le dernier trait » (also undoes
    « Tout effacer ») re-sends the whole drawing with `clear` (`drawMessages`, server limits kept).
    The others guess with `player:answer { text }` as often as they like: matched like typed
    answers (typo tolerance on), a wrong guess is not recorded (ack `guess: 'wrong'`, or
    `'close'` = « Presque ! »: one typo more than accepted, or a word of the answer), a right one
    is the scored answer (time-based points, streak; `game:state.draw.found` tells everyone who
    found it, never what was typed). ANSWERING ends when every guesser found it or on the timer.
    The drawer scores `basePoints` × the share of the guessers who found it (`drawerShare`;
    guessers = the other players connected, + those who found it — everyone found = `basePoints`), is
    left out of the answer count, keeps their streak, and is awaited like any player (offline →
    pause; drawing refused while paused). No joker (pending attacks wait), no buzzer; « Survie »:
    never costs a heart (a ghost who finds it earns a haunt). Rejoin: the TV and the drawer's
    phone get the whole drawing back (`draw:strokes` with `clear`). The reveal (and the report)
    keeps the word, the drawer, the strokes and the finders (`apps/server/src/game/questionTypes/draw.ts`).
  - `LIST` (« Liste chrono », T57, `apps/server/src/game/questionTypes/list.ts`): `items` (2–30,
    ≤ 80 characters, other spellings after « | », the first one shown), `typoTolerance` (default
    on), `timeLimitSec` default 60. Players type as many items as they can (`player:answer
    { text }`, as often as they like; ack `list: { result: found | already | wrong, item?, found }`),
    matched like typed answers against the items they haven't found (exact first, then with the
    typos). Nothing is recorded as the answer until a player found every item (then not awaited:
    ANSWERING ends when everyone found everything, or on the timer); at the reveal the others get
    theirs from what they found. Points = `basePoints` × share found (`listPoints`, no time
    factor); right (streak, « Survie » heart) = at least half (`listCorrect`). The TV sees per item
    how many found it — never which item — and per player how many (`game:state.list`); the phones
    only what they found. No joker (pending attacks wait), no buzzer, not cancellable, no accept.
  - `COLORS` (« Couleurs perdues », T58, `apps/server/src/game/questionTypes/colors.ts`, palette
    and board helpers `packages/shared/src/colors.ts`): a **generated** board (`cells` 4–12, default
    6: at QUESTION_INTRO the server draws `cells` shapes — circle, square, triangle, star, heart,
    diamond, hexagon, cross; every shape once before any twice — in a grid, each with a random
    color of `COLOR_PALETTE`, never all the same, through the game's random source) or **zones on
    a picture** (`imageUrl` + `zones` 2–12; picture ⇔ zones, no image effect). T65: a zone is a
    **paint-bucket** zone `{ x, y, tolerance 0–100, color '#rrggbb' }` (the editor flood-fills the
    picture from the tap point, `lib/paintBucket.ts`, takes the region's average color — snapped to
    an earlier zone's color when within 12 per channel — and uploads the picture with every region
    painted white as **`blankImageUrl`**, required with such zones), or a T58 **round** zone
    `{ x, y, radius, color }` (its color stored as a palette index before T65: read as that hex by
    the schema's preprocess and by `quizzes.service.ts`). `/uploads/*` answers
    `Access-Control-Allow-Origin: *` so the editor can read a picture's pixels. `memoSec` 5–60 (default 20), `timeLimitSec` default
    30. ANSWERING has two stages, like « Mytho ! » (same phase, new timer — `Game.startSecondStage`):
    **memo** (`memoSec`) — the TV shows the colored board (`question:show.colors.colors`), the phones
    get `{ stage: 'memo' }` only (nothing of the board) and can't answer (`NOT_ANSWERING`); **answer**
    (`timeLimitSec`) — the board without its colors everywhere: the blank picture (`board.blankImageUrl`,
    the colored `imageUrl` then never sent — not even in `question:show`) with numbered markers at
    the tap points, else the T58 grey picture / grey shapes; the phones get the zones' places
    (`board`, never the colors) and the **offered palette** (`colors.palette: { hex, name? }[]`, T65:
    only the distinct colors of the board — picture zones, or the palette colors drawn on a generated
    board —, sorted by hue, greys last, never in zone order; `offeredPalette`); tap a zone (on a
    picture: anywhere, the nearest marker) then a swatch, « Valider » sends `player:answer { colors }`
    (an index in the offered palette per zone, -1 = none; wrong length / unknown index →
    `INVALID_PAYLOAD`); the server judges the colors (hex), not the indexes. Points = time points (from the
    answer stage) × share of zones right (`colorsPoints`); right = every zone. Cancellable (T43).
    Reveal: the colored board, per zone how many got it, every player's board (best first, no
    answer last) — colors as hex everywhere (reveal, results with the whole `board`, 50/50 hints,
    report; reports saved before T65 keep palette indexes, read by the web). Jokers: 50/50 = half
    of the zones already colored right on that phone (`effects.colorHints`, hex, locked), Gel during the intro or the memo blocks the first 5 s of the
    answers, Double / Bouclier / Voleur / Sablier as usual; no Copieur, no Brouilleur; no buzzer,
    no accept. The remote's answer lists the colors (`colorDescription`: the palette name, or a rough
    French name + the hex; generated ones from the drawn board). `quiz:import` copies
    `blankImageUrl` (optional; missing file = error).
  - `MISSING` (« Qu'est-ce qui a disparu ? », T59, `apps/server/src/game/questionTypes/missing.ts`):
    two pictures of the same size — `imageUrl` (« avant », complete) and `missingImageUrl`
    (« après », one element removed by the author), both required and different, no image effect —
    + `zone { x, y, radius }` where the element was (like PIN), `memoSec` 5–60 (default 20).
    ANSWERING has two stages, like « Couleurs perdues » (`Game.startSecondStage`): **memo**
    (`memoSec`) — the TV shows « avant » (`question:show.imageUrl`, `missing: { stage: 'memo' }`),
    the phones get `{ stage: 'memo' }` only (no picture) and can't answer (`NOT_ANSWERING`);
    **answer** (`timeLimitSec`) — the TV goes black for 1 s and shows « après » (`missing.missingImageUrl`, no fade), each
    phone gets **only** « après » (`question:prompt.imageUrl` = `missingImageUrl`, never « avant »
    nor the zone) and taps the spot (the PIN screen, zoom included): `player:answer { point }`,
    scored exactly like PIN (`pinPoints`) from the start of the answer stage. Cancellable (T43).
    Reveal: « avant » with the zone and every pin (avatars) + an avant / après toggle on the TV.
    Jokers like PIN (no 50/50, no Brouilleur; Gel during the intro or the memo blocks the first 5 s
    of the answers); no buzzer, no accept. The remote gets « avant » and the zone (`remote:answer.pin`).
    `quiz:import` copies both pictures (a missing one is an error).
  - `POINTLESS` (« Pas évident ! », T60, after the BBC's « Pointless »,
    `apps/server/src/game/questionTypes/pointless.ts`): « Citez un pays d'Afrique » — `items` 2–100
    accepted answers (« | » spellings like LIST, `typoTolerance` default on), `timeLimitSec`
    default 30. Each phone types **one** answer (`player:answer { text }`, prompt `maxLength: 40`,
    cancellable T43), matched by `matchItem` (`matching.ts`, shared with LIST: exact first, then
    tolerant). Points only at the reveal (`settlePointless`, before the jokers): an item given by
    `k` players earns each `pointlessPoints = round(basePoints / k)` — no time factor; a unique
    right answer = full points (« 💎 Pas évident ! »); wrong / none = 0; `correct` = a right
    answer (streak, « Survie » heart). During ANSWERING the TV only shows the answer count, never
    what was typed. Reveal: right answers rarest first (avatars, points each, 💎), wrong ones
    struck, « Personne n'a pensé à : … » (`POINTLESS_MISSED_SHOWN` = 10 items nobody gave).
    Jokers: 50/50 = first letter of a random item (`effects.firstLetter`), Copieur copies the
    answer (they share it), Gel / Double / Bouclier / Voleur as usual; **no Sablier** (no time
    factor) nor Brouilleur. No buzzer. « ✅ Accepter » (T44, `acceptKind` = `text`): a refused
    typed group becomes right and counts as its own answer (grouped by normalized text).
  - `WAGER` (« Paris sur les réponses », T61, after « Wits & Wagers »,
    `apps/server/src/game/questionTypes/wager.ts`): `wager { correct, unit? }` (decimals allowed,
    |n| ≤ `WAGER_MAX_ABS` 10¹²), `timeLimitSec` default 30 (guessing), `betTimeSec` 5–60
    (default 20). `ANSWERING` has two **stages**, like « Mytho ! » (`startSecondStage`):
    **guess** — each phone types a number (`player:answer { value }`, stored, not scored, replaced
    by a new one until the stage ends; the TV sees who guessed in `game:state.wager.guessed`, never
    the numbers); ends when every awaited player guessed, on the timer or on `host:next` →
    **bet** — the guesses (equal ones merged, authors kept) sorted ascending after a first slot
    « Toutes les estimations sont trop hautes » are shown on the TV (with the authors' avatars) and on every phone
    (numbers only, `own` = the phone's own slot); each phone bets on **one** slot
    (`{ choiceIndex }`, the scored answer, its own guess allowed, final — not cancellable).
    Winning slot = the biggest guess **≤ `correct`** (none → « Toutes les estimations sont trop hautes »). A bet on it
    = `wagerBetPoints` = `basePoints` (×1.5 on the two outer slots: « Toutes les estimations sont trop hautes » and the
    biggest guess); the author(s) of the winning guess + `wagerAuthorPoints` = `basePoints / 2`
    (bet or not, never for « Toutes les estimations sont trop hautes »). No time points. `correct` = won the bet
    (streak, « Survie » heart). **Nobody guessed → no bet stage**, revealed at once (0 points). A
    player who didn't guess can still bet. Nobody — phones nor TV — gets `correct` before the
    reveal. Reveal: the right answer on a number line with every guess, the winning slot lit,
    who wrote and who bet on each slot, the points. Jokers: Copieur copies the bet (the copier
    still guesses), Gel lets the target guess and blocks the first 5 s of its bets, Double /
    Bouclier / Voleur as usual; no 50/50, Brouilleur nor Sablier. No buzzer, no accept.
  - `WAVELENGTH` (« Sur la même longueur d'onde », T62, after « Wavelength »,
    `apps/server/src/game/questionTypes/wavelength.ts`, constants and the built-in scales in
    `packages/shared/src/wavelength.ts`): `spectra: { left, right }[]` (0–30, ≤ 30 characters each;
    none = `WAVELENGTH_SPECTRA`, 70 French pairs, a scale never twice in a game when possible),
    `clueTimeSec` 10–120 (default 30), `timeLimitSec` default 30 (guessing). At QUESTION_INTRO the
    server picks the **psychic** with the « Dessine-moi » rule (`pickDrawer`: fewest turns first,
    join order, teams take turns; its own rotation), a scale and a secret integer **target** 10–90
    on 0–100 (the TV: « 🔮 X va voir la cible »). `ANSWERING` has two **stages**
    (`startSecondStage`): **clue** (`clueTimeSec`, `question:show` / `question:prompt` with that
    `timeLimitSec`) — only the psychic's prompt has `target`; they send **one** clue
    (`player:answer { text }`, ≤ 40, final; `CLUE_REFUSED` when a normalized word of the scale's
    ends is in it — small words like « de », « pas », « pour » ignored, a final plural « s / x »
    dropped); only the psychic is awaited (a guesser offline doesn't pause, the psychic does); the
    clue starts the guesses at once → **guess** — TV and phones get the clue; each other phone
    sends a needle `{ value }` 0–100 (the scored answer, cancellable, T43). Points (no time
    points): distance ≤ 5 → `basePoints`, ≤ 12 → 60 %, ≤ 20 → 30 %, else 0 (`wavelengthPoints`);
    `correct` = ≤ 12 (streak, « Survie »). The psychic scores the rounded **average** of the
    guessers' points (guessers = the others still connected + those who answered; one without a
    needle counts 0), keeps their streak, never loses a heart, is left out of « all answered » and
    of the count in the guess stage but still awaited when they drop (like the drawer), and can't
    place a needle. **No clue before the timer** (or the psychic kicked) → revealed at once, nobody
    scores, every streak kept, no heart lost. Nobody but the psychic — TV included — gets the
    target before the reveal; the remote gets it in `remote:answer` (« 63 sur 100 »). Reveal: the
    target with its bands (± 5 / 12 / 20), every needle with its avatar (closest first), « 🎯 Pile
    dessus » / « 👏 Le plus proche », the psychic's points. No joker, no buzzer, no accept.
  - `HOT_POTATO` (« Patate chaude », T63, `apps/server/src/game/questionTypes/hotPotato.ts`,
    constants in `packages/shared/src/potato.ts`): one question = one round. `potato: { questions
    (3–30 quick sub-questions `{ text ≤ 120, choices: 2–4 texts ≤ 75, correct }`), fuseMinSec,
    fuseMaxSec }` (10–300, defaults 30 / 60, min ≤ max); `timeLimitSec` and the picture are not
    used. When `ANSWERING` starts the server draws the **fuse** in [min, max] (it *is* the phase
    timer, so it freezes with the pause and the grace is given back) and gives the bomb to a random
    **connected** player with the first sub-question (quiz order, reshuffled once all were asked,
    never the same twice in a row). The fuse is **never sent**: during the round `game:state` has
    no `remainingMs` (paused or not), only `potato { holder?, from?, elapsedMs, passes }`
    (`elapsedMs` excludes the pauses: the TV's ticking speeds up until `fuseMinSec`, then stays at
    its fastest, so it never tells when it goes off). Only the **holder's** `question:prompt` has
    the sub-question (text + choices: this type's exception to « no text on phones »); the TV gets
    it in `question:show.potato`; nobody gets `correct`. The holder answers `{ choiceIndex }`
    (others → `INVALID_PAYLOAD`; ack `potato: 'pass' | 'wrong'`; nothing is recorded on the player
    during the round): **right** → a pass (+`basePoints / 10`, `potatoPassPoints`) and the bomb goes
    to a random other player — connected ones first, never straight back to the one who just passed
    it when there is another choice — with the next sub-question; **wrong** → the same holder gets
    the next sub-question, answerable after `POTATO_WRONG_LOCK_MS` (2 s; `FROZEN` meanwhile,
    `lockMs` in the prompt / show). Each turn re-sends `game:state`, `question:show`, every
    `question:prompt` and `remote:answer` (the current sub-question and its right choice). Only the
    holder is awaited: the holder offline → pause (fuse frozen); another player offline → nothing.
    « Continuer sans » the offline holder or kicking them → the bomb goes to someone else (new
    sub-question); nobody left → reveal. ANSWERING ends only with the fuse or `host:next`
    (« Passer » = **the bomb goes off now**). **Explosion:** the holder gets `correct = false`, 0
    points (passes lost; streak reset, « Survie » heart); every other player who took part
    (connected at the start, held the bomb, or connected at the end) is `correct` with
    `basePoints / 2` (`potatoSurvivorPoints`) + their passes (streak bonus as usual); absent ones
    get nothing. **Fewer than 2 players** at the start: revealed at once, nobody scores, streaks
    and hearts untouched (like a poll). Reveal: « 💥 BOUM ! X a explosé », the last sub-question with
    its answer, every player's passes and points (loser first). TV sounds `potato-tick` (faster and
    faster) and `potato-boom` (instead of the reveal sting). No joker, no buzzer, not cancellable,
    no accept.
  - `MATCH` (« Associer », T67, `apps/server/src/game/questionTypes/match.ts`, constants and helpers
    `packages/shared/src/match.ts`): `pairs` 3–6 `{ left, right }`, each side `{ text? (≤ 60),
    imageUrl? }` (at least one; all sides different), `timeLimitSec` default 45. At QUESTION_INTRO the
    server shuffles both columns (`MatchState { left, right }`: shown index → pair, never a partner
    straight across); `question:show.match` and `question:prompt.match` = the same `MatchColumns`
    (`{ left, right }` in the shown order — the phones get the pictures too, never which goes with
    which). Wire board (`components/WireBoard.tsx`): left items 1, 2, 3… with a colored plug, right
    items A, B, C… with a plug; on the phone a cable is dragged from a plug to its partner (or tap one
    then the other), a plugged cable dropped in the middle unplugs; « Valider (n/m) » once all are
    plugged; the TV draws the right cables one by one at the reveal, with every player's answer in
    the board's labels (« 1 C · 2 A… », green right / red wrong); the phone's result shows its own
    cables (green / red) and the missed right links dashed (`player:result.match.board`, shown
    indexes).
    `player:answer { matches }` = per shown left item the shown right one (-1 = none, a right item
    once) → `Answer.matchLinks[pair]`. Points = time points × share of the pairs right
    (`matchPoints`, like ORDER); right = every pair. Cancellable (T43). Reveal `match: { pairs,
    found (per pair), answers (links, right, points; best first, no answer last) }`; result
    `match: { right, total, yours? }`. Jokers like ORDER (no 50/50, no Brouilleur); no buzzer, no
    accept; « Enchères » allowed. `quiz:import` copies the pairs' pictures.
  `POLL`, `WHO_OF_US` and `WORD_CLOUD` are the types without a right answer
  (`NO_RIGHT_ANSWER_TYPES` / `hasRightAnswer`); the logic of the T27 / T26 / T30 types lives in
  `apps/server/src/game/questionTypes/` (hooks in `Game.ts`).
  Team averages (below) apply to every type (a poll adds 0 to every team).
- **Team mode** (`host:create` with `mode: 'teams'`, 2–4 teams = the first answer colors:
  Équipe Rouge ▲, Bleue ◆, Jaune ●, Verte ■; players pick their team in the lobby, empty teams
  are dropped at the start). Each player scores exactly as above. For each question a team earns
  `round(sum of its present members' points / number of present members)` (0 if nobody is
  present); team score = sum of these per-question averages, so teams of different sizes stay
  comparable. "Present" = connected when `ANSWERING` started, or answered anyway: a player who
  drops mid-question counts with 0, one absent for the whole question is left out. A kicked
  player stops counting from then on (points already earned by the team stay). Ties share a
  rank (competition ranks, like players).
- **Jokers** (T25; `host:create` with `jokers: true` — the start dialog's « 🃏 Jokers », on by
  default there; code `apps/server/src/game/jokers.ts`, ids/names/constants
  `packages/shared/src/jokers.ts`). Everyone gets **the same** 3 different random jokers at the start
  (drawn once per game, 2026-12-25) and 1 random one more each time their streak reaches 4, 8, 12…
  (max 5 in hand). One joker per
  question, played during `QUESTION_INTRO` / `ANSWERING`, not while paused (`JOKER_REFUSED` /
  `GAME_PAUSED` otherwise; a refused joker stays in hand). **After answering** (T42), during
  `ANSWERING`, the player can still play one (still one per question) among the jokers marked
  `afterAnswer` (Gel, Brouilleur, Voleur, Double ou rien, Bouclier, Sablier); 50/50 and Copieur are
  « before answering » only. Which jokers a question type takes comes from **one table**,
  `jokerAvailability(type)` in shared (+ `afterAnswer` per type), and the refusal reasons from
  `jokerRefusal` (server message = the phone's greyed-joker reason): `POLL` takes none (bar
  hidden), `TRUE_FALSE` no 50/50, Brouilleur only on MCQ (T52).
  - 🎯 **50/50** (`fifty`): hides `min(ceil(wrong / 2), wrong − 1)` wrong choices on that phone;
    SLIDER: a range half as wide containing the answer (random position); TYPE_ANSWER: the first
    letter of the first accepted answer (leading article skipped). Refused when it would hide
    nothing.
  - 🦜 **Copieur** (`copy`, target; team mode: own team): as soon as the target answers, the
    copier gives the same answer with `responseMs = max(target's + 1 s, elapsed when played,
    own Gel)`. Target never answers → nothing. A copier is never awaited by itself (it waits for
    its target; a kicked target / copy loop → not awaited). The target stays secret (`joker:used`
    has no `target`).
  - 🥶 **Gel** (`freeze`, attack, T42: **this** question): the target's answers are refused
    (`FROZEN`) for 5 s — from the start of `ANSWERING` when played during the intro, from the
    moment it lands when played during `ANSWERING` (`effects.frozen.ms` = elapsed ANSWERING time
    when it ends; pauses excluded). « Mytho ! »: it blocks the vote (not the writing).
  - 🌀 **Brouilleur** (`scramble`, attack, T42: **this** question, MCQ only — single answer or
    « select all », T52): right away (`joker:state` pushed), the target's colored shape buttons
    **move all over the phone screen** fast (`MOVING_SPEED` 0.65 of the smaller side per second,
    T66; bouncing off the edges and each other,
    `player/MovingButtons.tsx` + `movingPhysics.ts`), so the right one is hard to hit; « Valider »
    of a « select all » stays still. `effects.scrambled.choices` is still sent (unused).
  - Gel / Brouilleur on a target who already answered → `JOKER_REFUSED` « X a déjà répondu »
    (joker kept); on a type they can't hit → refused with the reason. « Survie » haunts (§ Survie)
    still land on the target's **next** question that takes them.
  - ✖️2 **Double ou rien** (`double`): right → `pointsEarned` ×2 (streak bonus included); wrong /
    no answer → −500 (the total never goes below 0).
  - 🛡️ **Bouclier** (`shield`): arms a shield that blocks the next attack aimed at the player
    (announced `blocked`), and a wrong answer on this question keeps the streak.
  - 🦹 **Voleur** (`thief`, T51: no target, not an attack): at the REVEAL a **wheel** of every player
    of the game (the thief included, ghosts too; kicked players out) is drawn on the server, through
    the settlement's random source (a T44 accept draws the same player). What the drawn player earned on
    **this question** (after Double, Enchères and earlier wheels; nothing when ≤ 0, never more than
    their total) moves to the thief — right answer or not (2026-12-25, was 10 % of the total); drawn
    = the thief → the thief loses their own; a Bouclier of the drawn player blocks it (used up). Several
    thieves: one wheel each, in the order played. The TV spins each wheel (`question:reveal.wheels`)
    ~3 s after the reveal, then keeps the result lines; after a reload only the lines.
  - ⏳ **Sablier** (`hourglass`): speed points computed with `responseMs / 2` (played after
    answering: the recorded answer is scored again with half its time).
  Attacks (Gel, Brouilleur): one per target per question; team mode: other teams only.
  Team averages use the points after the jokers (a negative member pulls the average down; a
  team score never goes below 0). Order at REVEAL: question points + streak bonus → Double →
  Voleur → new jokers for streaks.
- **Survie** (T31; `host:create` with `mode: 'survival'`, `hearts` 1–5, default 3 — the start
  dialog's « 💀 Survie », exclusive with Équipes, compatible with the Jokers option; code
  `apps/server/src/game/survival.ts`, hooks in `Game.ts`, constants `packages/shared/src/survival.ts`).
  Everyone starts with `hearts` ❤️. At REVEAL, a living player whose answer isn't `correct`
  (wrong or missing) loses one — so ORDER / PIN partial points count as wrong, and for BLUFF not
  voting for the truth costs one. Never on POLL / WHO_OF_US / WORD_CLOUD (`hasRightAnswer`), nor
  for a player excused with « Continuer sans » or absent for the whole question (not present, no
  answer — same "present" as the team averages). At 0 the player becomes a 👻 **fantôme**: keeps
  answering and scoring, and each correct ghost answer earns one **haunt**: `player:haunt` gives
  a living player a free Gel or Brouilleur (the T25 effects, through the joker engine — which every
  « Survie » game has, without hands when the Jokers option is off) landing on their next
  question; a Bouclier blocks it; one pending haunt of each kind per target; usable from the
  start to the podium, not while paused. Points are scored as usual. **End:** when at most one
  player is alive (none, for a game started alone) after a REVEAL, `host:next` on that
  LEADERBOARD goes to PODIUM (`survival:state.finished`); kicks count. **Ranking:** the living
  first, then the ghosts eliminated last; ties in the same group by points (then competition
  ranks). Bouclier doesn't save a heart (only the streak).
- **Buzzer** (T28; question option `buzzer: true`, on `BUZZER_QUESTION_TYPES` = MCQ, TRUE_FALSE,
  TYPE_ANSWER, SLIDER, ORDER — the types with an answer one can say out loud; code
  `apps/server/src/game/buzzer.ts` + hooks in `Game.ts`). The TV shows the question without its
  choices (ORDER keeps its items; picture, effect and sound clip as usual); phones get one BUZZ
  button. During `ANSWERING`, the first `player:buzz` the server processes takes the hand: the
  timer freezes (`game:state.buzzer.holder`, frozen `remainingMs`), the player answers out loud,
  the host judges with `host:judge { correct }` (allowed while paused). ✅ → that player's answer
  is right, `basePoints` (no time factor) + the usual streak bonus, REVEAL. ❌ → the player can't buzz
  again (`ALREADY_ANSWERED`), the timer and the sound clip go on from where they stopped; when
  everyone has answered wrong, the locks are lifted and everyone can buzz again (`game:state.buzzer.wrong`
  = who is locked right now; the reveal lists every wrong answer). Only a right answer or the
  timer ends the question (nobody scores); a wrong buzz counts once (streak, « Survie » heart). Usual streak rules (not buzzing =
  no answer = streak reset); team averages as usual; « Survie »: a wrong buzz costs a heart, not
  buzzing doesn't. Jokers: none can be played (`jokerAvailability(type, buzzer = true)`), but a
  pending Gel (or haunt) lands and refuses the BUZZ for 5 s of clock time (`FROZEN`); Brouilleur
  waits for a later question. Pause: a holder / host who drops pauses the game as usual (the
  clock stays frozen after the 3-2-1 until judged); kicking the holder frees the hand. The TV hides
  the answer behind « 👁 Voir la réponse (animateur) ».

- **« Enchères »** (T64; question option `auction: true` + optional `auctionTopic` ≤ 40, code
  `apps/server/src/game/auction.ts` + hooks in `Game.ts`, constants `packages/shared/src/auction.ts`).
  Allowed on the types with a right answer except `DRAW`, `WAVELENGTH` and `HOT_POTATO` (someone
  has nothing to answer / a round, not a question), never au buzzer (`auctionAllowed`). At the start
  of QUESTION_INTRO, the **bid stage** (10 s): the TV shows « 💰 Enchères ! », the topic (or the
  question type), the players and who has bid — **never the question nor the amounts**; each phone
  gets `auction:bid { index, max, amount }` and bids secretly with `player:bid` 0 … `max` by steps
  of 50, changeable until the stage ends; `max` = `min(score, 1000)` on a step, at least 200,
  fixed when the stage starts. Pause: the stage freezes like the intro (bids refused
  `GAME_PAUSED`); `host:next` / the timer close it (the bids so far count, others 0); jokers wait
  for the question (`JOKER_REFUSED`); a rejoin gets `auction:bid` back. **At the reveal**, after
  Double ou rien and before the Voleur wheels: right → + bid, wrong / no answer → − bid (the total
  never below 0); a player excused (« Continuer sans ») or absent for the whole question gets the
  bid cancelled. The bid is part of `pointsEarned` (so of `gained` and the team averages);
  « Survie » hearts are unaffected. `question:reveal.auction.bids` (biggest first, TV strip « 💰
  Alice avait misé 400 : + 400 »), `player:result.auction { bid, delta }`, saved in the report
  details. A « ✅ Accepter » re-settlement redoes the bids (a refused answer made right turns − bid
  into + bid).
- **« ✅ Accepter aussi cette réponse »** (T44; `host:accept`, code `apps/server/src/game/rejudge.ts`,
  hooks in `Game.ts`): at the REVEAL of an MCQ / TRUE_FALSE (a refused choice), a TYPE_ANSWER or a « Pas évident ! » (T60) (a
  refused typed group) or a SLIDER (a wider margin) — not au buzzer, not the other types
  (`acceptKind` in shared) — the host (TV or remote) makes a refused answer right too. Just before
  the reveal's settlement the game saves what it changes (`Settlement`: scores, correct counts,
  streaks, team scores / gains, joker hands / results / Sablier points, « Survie » lives, the report
  entry); an accept restores it, judges every answer again from the answer **as given** with all the
  accepts so far (`rejudgeAnswer`: a newly right answer gets its time-based points from its real
  time — halved by a Sablier —; an accept never makes a right answer wrong; SLIDER: every guess is
  scored again with the wider margin) and settles again: streak + bonus, Double / Bouclier / Voleur,
  team averages, « Survie » heart given back (an elimination undone, so `finished` may go back to
  false; haunts spent since the reveal stay spent), `gained` of the next leaderboard, the report
  entry replaced. Jokers earned for a streak come from the same random draws (`ReplayRandom`).
  « Select all »: the accepted choice joins the set to tick (players who ticked the quiz's own set
  stay right). Accepting what is already right is a no-op; only during the REVEAL of that question
  (`NOT_REVEALING` after « Suivant »); no undo. The fix isn't saved into the quiz (edit it in the
  editor).
- **TV themes** (T40; `QuizTheme` = `classic` (default) | `halloween` | `christmas` | `retro` |
  `space`, `Quiz.theme`, overridable per game by the start dialog → `host:create.theme`). The
  server resolves the game's theme (override, else the quiz's) and sends it in `game:state.theme`
  (absent = classic, so also in both resyncs). One file per theme in `apps/web/src/themes/`: CSS
  variables (`--color-brand`, `--theme-bg` / `-panel` / `-accent` / `-text` / `-timer` /
  `-font`, Tailwind `bg-panel`, `text-accent`, `stroke-timer`, `font-display`), a local display
  font (`@fontsource/*`, OFL), an animated background layer (`backgrounds.tsx` + `themes.css`:
  ≤ 30 elements, transforms / opacity only, moving pieces hidden with `prefers-reduced-motion`),
  confetti shapes, a lobby title and its own lobby music / reveal / podium sounds
  (`public/sounds/<name>-<theme>.wav`, synthesized CC0 by `generate-sounds.mjs`; `soundFile` in
  `host/sounds.ts`). **Never themed:** the answer colors and shapes, the question text, the
  explanation card, the scoring. Phones: only the waiting screens (lobby, get ready, answered,
  standings, podium) follow it (`followsTheme`); answer / result screens keep the classic look.

- **« 🇬🇧 Bilingue FR / EN »** (T70, `packages/shared/src/quiz.ts` `QuestionEnSchema`,
  `englishQuestion`, web `lib/i18n.tsx`): every question may carry `en` — `text`, `choices` (one
  per choice), `acceptedAnswers` (**more** accepted answers: French and English are both right),
  `items` (ORDER; LIST / POINTLESS: more spellings of each item), `pairs` (MATCH), `truth`
  (BLUFF, also refused as a lie), `unit` (SLIDER / WAGER), `auctionTopic`, `explanation`; empty /
  missing = the French one. The quiz may have `titleEn`. Stored in `Question.config.en` (JSON)
  and `Quiz.titleEn`. The server sends the English **whenever the question has some**:
  `question:show.en` (same shuffles / stages as the French: built by `showPayloadOf(englishQuestion(q))`),
  `question:prompt.en` (ORDER `items`, MATCH columns, slider unit), `question:reveal.en`
  (`explanation`, `acceptedAnswers`, ORDER `items`, BLUFF `truth`), `player:result.explanationEn`,
  `game:state.quizTitleEn`; never more than the French (no answer before the reveal). The start
  dialog's « 🇬🇧 Bilingue FR / EN » (remembered per browser, `host:create.bilingual`,
  `/host/new?…&bi=1`, absent = off also when chaining) → `game:state.bilingual`: the TV shows the
  question, choices, ORDER items, accepted answers and explanation in French with the English
  under it, smaller, and its main labels « Suivant · Next ». **Phones** always choose their
  language (🇫🇷 / 🇬🇧 on `/join` and in the header, `localStorage` `lbq:lang`, default French):
  their whole interface (`tr`), and the question content they show (« Sans TV », ORDER items,
  MATCH columns, explanation). Not translated: the built-in word lists (« Dessine-moi », « Sur la
  même longueur d'onde »), « Patate chaude » sub-questions, avatar names, the TV's other labels.

## 4. Socket protocol (source of truth = `packages/shared/src/events.ts`)

Rooms: `game:<PIN>` (everyone), `game:<PIN>:host` (host sockets only: the TV and the paired
remotes). Remote-only events (`remote:answer`, `remote:revoked`) and `tv:control` are sent to the
remote / TV sockets one by one (the game tracks them), never to a room.

**Host actions** (`host:start`, `next`, `kick`, `moveplayer`, `shuffle`, `pause`, `resume`, `judge`, `accept`,
`end`) carry `{ pin, hostToken }` **or** `{ pin, remoteToken }` (T39; `host:rejoin` and
`host:remote` need the `hostToken`). The tables below write `hostToken` for short.

Every client → server event takes an ack callback receiving
`{ ok: true, ...data }` or `{ ok: false, error: { code, message } }` (`Ack<T>` in shared).

### Host → server
| Event | Payload | Notes |
|---|---|---|
| `host:create` | `{ quizId, mode?: 'solo' \| 'teams' \| 'survival', teamCount?: 2 \| 3 \| 4, jokers?: boolean, hearts?: 1–5, theme?: QuizTheme, test?: true, questions?: number[], screen?: 'tv' \| 'phones', where?: 'room' \| 'remote', bilingual?: boolean }` | `screen: 'phones'` = « 📱 Sans TV » (T69, §2): the socket is not attached as host, the host then sends `player:join`; `test` / `questions`: « 🧪 Tester » (T66: not saved, only those question indexes, `INVALID_PAYLOAD` for an unknown one); default solo / 2 teams / no jokers / 3 hearts (« Survie » only) / the quiz's theme (T40); ack `{ pin, hostToken }`, then `game:state` + `lobby:players` (+ `lobby:teams`). Host = `lbq_session` cookie of the socket handshake (or handshake `auth.token`); own quizzes + quizzes shared with the host (T45) + other hosts' `PUBLIC` quizzes (`UNAUTHORIZED` / `QUIZ_NOT_FOUND`, also for another host's private quiz); `quizId: 'demo'` works without login |
| `host:start` | `{ pin, hostToken }` | LOBBY → QUESTION_INTRO. Team mode: `TEAMS_NOT_READY` unless every player has a team and ≥ 2 teams have players |
| `host:next` | `{ pin, hostToken }` | advance phase |
| `host:kick` | `{ pin, hostToken, playerId }` | |
| `host:moveplayer` | `{ pin, hostToken, playerId, teamId }` | team mode, LOBBY only (`GAME_ALREADY_STARTED`) |
| `host:shuffle` | `{ pin, hostToken }` | team mode, LOBBY only: random balanced teams for every player |
| `host:end` | `{ pin, hostToken }` | → ENDED |
| `host:judge` | `{ pin, hostToken, correct: boolean }` | « Buzzer » (§3): ✅ / ❌ on the answer said out loud by the player who has the hand (allowed while paused); `INVALID_PAYLOAD` when nobody has it |
| `host:accept` | `{ pin, hostToken, questionIndex }` + exactly one of `choiceIndex` (MCQ / TRUE_FALSE) \| `text` (TYPE_ANSWER, ≤ 40) \| `margin` (SLIDER, > 0) | « ✅ Accepter » (T44, §3), REVEAL of `questionIndex` only (`NOT_REVEALING` otherwise), `INVALID_PAYLOAD` for a type that doesn't take it; then `game:state`, `survival:state`, `question:reveal` and every `player:result` again |
| `host:resume` | `{ pin, hostToken }` | « Continuer sans… » while paused: the missing players become absent for the current question, then `game:resuming` (no-op when not paused) |
| `host:pause` | `{ pin, hostToken }` | « ⏸ Pause » (T39), QUESTION_INTRO / ANSWERING only (`NOT_ANSWERING` otherwise): see §2 « Manual pause » |
| `host:remote` | `{ pin, hostToken, revoke?: true }` | TV only: ack `{ remoteToken }` (created the first time); `revoke` = new token, paired remotes get `remote:revoked` and are dropped |
| `host:cast` | `{ pin, hostToken, code }` | « 📺 Afficher sur la TV » (T47), TV only: the `/tv` page showing that 4-digit `code` gets `tv:paired { pin, hostToken }` and becomes the host screen (`host:rejoin`); the code is used up. `TV_NOT_FOUND` for an unknown code (5 wrong codes / minute per socket, then refused) |
| `host:quizzes` | `{ pin, hostToken }` | « 🔁 Enchaîner un quiz » (T48): ack `{ quizzes: ChainQuiz[] }` (`{ id, title, questionCount, theme, coverImageUrl?, ownerName? }`) — the quizzes of the user who created the room (own, shared with them, the demo; only the demo for an anonymous host) |
| `host:chain` | `{ pin, hostToken, quizId, mode?, teamCount?, jokers?, hearts?, theme? }` | PODIUM / ENDED only (`GAME_ALREADY_STARTED` otherwise): new game in the same room (§2), then `game:state` (`round`), `lobby:players`, `lobby:teams`, `survival:state`, `remote:status`; `QUIZ_NOT_FOUND` like `host:create` |
| `host:rejoin` | `{ pin, hostToken }` | host screen reloaded / socket reconnected: re-attaches the socket as host (`GAME_NOT_FOUND` / `UNAUTHORIZED` otherwise), then re-sends to it `game:state`, `lobby:players`, `lobby:teams` (team mode), + `question:show` (question phases and LEADERBOARD), `answer:count` (ANSWERING, REVEAL), `question:reveal` (REVEAL), `leaderboard` (LEADERBOARD), `podium` (PODIUM, ENDED), `remote:status` |

### TV page → server (« 📺 Afficher sur la TV », T47)
| Event | Payload | Notes |
|---|---|---|
| `tv:register` | `{ code? }` | `/tv` page waiting for a game: ack `{ code }` (4 digits, unique among the waiting TVs; the given one again after a reconnection when still free). In memory (`socket/tvPairing.ts`), dropped on disconnect / once paired |

### Remote → server (« Télécommande », T39)
| Event | Payload | Notes |
|---|---|---|
| `remote:join` | `{ pin, remoteToken }` | pairs the socket (`UNAUTHORIZED` for a wrong / revoked token, `GAME_NOT_FOUND`), then the `host:rejoin` resync + `remote:answer`; sent again on every reconnection |
| `remote:tv` | `{ pin, remoteToken, action: 'mute' \| 'unmute' \| 'replay' \| 'music-down' \| 'music-up' \| 'evening' }` | relayed to the TV sockets as `tv:control` (🔇 / 🔊 « Tout couper », ↻ the sound clip, « Musique − / + » = the « Musique et effets » level by 20 %, T41; `evening` = podium ↔ « 🌙 Classement de la soirée », T66) |

### Player → server
| Event | Payload | Notes |
|---|---|---|
| `player:join` | `{ pin, nickname, avatar? }` | `avatar` = an `AvatarId` (`AVATARS` in `packages/shared/src/avatars.ts`, 20 Batman: The Animated Series portraits, images in `apps/web/public/avatars/<id>.jpg`; unknown id → `INVALID_PAYLOAD`, missing → random, preferably not taken); several players may share one. Ack `{ playerId, sessionToken, avatar }`. **Started game:** takes the place of the *disconnected* player with that nickname (case-insensitive) → ack `{ playerId, sessionToken, avatar, reclaimed: true, nickname, totalScore }` + the usual resync; the old session token is revoked. Connected player → `NICKNAME_TAKEN`, unknown nickname / ENDED → `GAME_ALREADY_STARTED` |
| `player:avatars` | `{ pin }` | join screen, before joining: ack `{ taken: AvatarId[], started: boolean }` (avatars already in that game, shown dimmed as a hint; `started` → the join screen offers to take a disconnected player's place); `GAME_NOT_FOUND` |
| `player:rejoin` | `{ pin, sessionToken }` | after disconnect; ack `{ playerId, nickname, avatar, totalScore }`, then server re-sends current `game:state` (+ `lobby:teams` in team mode, `question:prompt` if ANSWERING) |
| `player:team` | `{ pin, teamId }` | team mode, LOBBY only (`GAME_ALREADY_STARTED` afterwards); can switch until the start |
| `player:joker` | `{ pin, questionIndex, joker, targetId? }` | games with jokers (§3 "Jokers"): `joker` = `fifty` \| `copy` \| `freeze` \| `scramble` \| `double` \| `shield` \| `thief` \| `hourglass`, `targetId` for copy / freeze / scramble / thief; then `joker:used` + `joker:state`. `JOKER_REFUSED` (not in hand, one per question, 50/50 or Copieur after answering, Gel / Brouilleur on a target who answered, wrong target / phase / question type), `GAME_PAUSED` |
| `player:buzz` | `{ pin, questionIndex }` | « Buzzer » question during ANSWERING: takes the hand (first processed wins). `BUZZER_TAKEN` (someone has it), `ALREADY_ANSWERED` (out after a wrong answer), `FROZEN` (Gel), `GAME_PAUSED`, `NOT_ANSWERING` |
| `player:bid` | `{ pin, questionIndex, amount }` | « Enchères » (T64, §3), bid stage only: `amount` 0 … the player's max, by 50 (replaces the previous bid); ack `{ amount }`. `NOT_ANSWERING` (bids closed), `INVALID_PAYLOAD` (above the max / not on a step), `GAME_PAUSED` |
| `player:haunt` | `{ pin, haunt: 'freeze' \| 'scramble', targetId }` | « Survie » (§3): a ghost with a haunt in stock, on a living player (not oneself); then `joker:used` (`haunt: true`) + `survival:state`. `JOKER_REFUSED` (alive, no haunt, target a ghost / already haunted that way, LOBBY / PODIUM / ENDED), `GAME_PAUSED` |
| `player:answer` | `{ pin, questionIndex }` + exactly one of `choiceIndex` \| `choiceIndexes` (« select all » MCQ only, 1–4 indexes; a single `choiceIndex` there, or `choiceIndexes` elsewhere → `INVALID_PAYLOAD`) \| `text` \| `value` \| `order` \| `point` \| `playerId` \| `colors` (COLORS, T58: per zone an index in the offered palette (T65) or -1, 1–12) (MISSING, T59, answers with `point` like PIN) | accepted once, only during ANSWERING (`FROZEN` during a Gel, `ALREADY_ANSWERED` for a Copieur); `choiceIndex` for MCQ / TRUE_FALSE / POLL, `text` (≤ 40) for TYPE_ANSWER and WORD_CLOUD (cut at 20), `value` (in [min, max]) for SLIDER, `order` (permutation of the shown item indexes) for ORDER, `point { x, y }` (0–1) for PIN, `playerId` (a player of the game) for WHO_OF_US — another kind → `INVALID_PAYLOAD` « Dessine-moi »: a guess, ack `{ guess: 'found' \| 'close' \| 'wrong' }` (only `found` is recorded; the drawer → `INVALID_PAYLOAD`) « Liste chrono »: one guess, ack `{ list: { result: 'found' \| 'already' \| 'wrong', item?: { index, text }, found } }` « Paris sur les réponses »: `value` (finite, |n| ≤ 10¹²) in the guess stage (stored, replaceable), then `choiceIndex` (a slot) in the bet stage « Sur la même longueur d'onde » (T62): the psychic's `text` in the clue stage (final; `CLUE_REFUSED` for a word of the scale, `INVALID_PAYLOAD` from anyone else), then a needle `value` (0–100) from the others « Patate chaude » (T63): the holder's `choiceIndex` (as often as needed), ack `{ potato: 'pass' \| 'wrong' }`; `INVALID_PAYLOAD` from anyone else, `FROZEN` during the 2 s after a wrong answer |
| `player:unanswer` | `{ pin, questionIndex }` | « Annuler ma réponse » (T43, §3), ANSWERING: removes the answer; ack `{ cancelsLeft }`. `CANCEL_REFUSED` (« Buzzer » / DRAW / BLUFF question, copied answer, no answer, 3 cancels used), `GAME_PAUSED`, `NOT_ANSWERING` |
| `player:draw` | `{ pin, questionIndex, strokes: DrawStroke[] (≤ 20), clear? }` | « Dessine-moi », the drawer during ANSWERING: stroke chunks (`{ id, color, size, erase?, points }`, a known `id` = points appended), relayed to the TV as `draw:strokes`. `GAME_PAUSED`, `NOT_ANSWERING`, `INVALID_PAYLOAD` (not the drawer, drawing too big) |

### Server → clients
| Event | To | Payload |
|---|---|---|
| `game:state` | all | `{ phase, mode, questionIndex, totalQuestions, remainingMs?, paused? }` (`questionIndex` = -1 in LOBBY; `remainingMs` avoids clock skew, frozen value while paused; `paused` = `{ waitingFor: { id, nickname, avatar }[], hostMissing, sinceMs, byHost?: true }` (`byHost`: « ⏸ Pause » pressed by the host, T39), `waitingFor` empty during the resume countdown; `jokers: true` in games with jokers; `theme` = the TV theme, absent = `classic`; `quizTitle` = the quiz title (T47: TV lobby + header, phone lobby, remote); `introMs` during QUESTION_INTRO = its whole length, T42; `round` = quiz number in the room after a « 🔁 Enchaîner un quiz », absent = 1, T54; `evening` = « 🌙 Classement de la soirée » `{ nickname, avatar, score, quizzes }[]` from the 2nd quiz on, LOBBY / PODIUM / ENDED only, T66; `test: true` = « 🧪 Tester » game, T66) + « Buzzer » question during ANSWERING: `buzzer: { holder?: LobbyMember, wrong: LobbyMember[] }` (who has the hand — `remainingMs` is then the frozen value — and who answered wrong, in order) + « Dessine-moi » question during QUESTION_INTRO / ANSWERING: `draw: { drawer?: LobbyMember, found: LobbyMember[] }` + « Liste chrono » during ANSWERING: `list: { items: number[] (players who found each item, never its text), players: (LobbyMember & { found })[] }` + « Paris sur les réponses » during ANSWERING: `wager: { stage: 'guess' \| 'bet', guessed: LobbyMember[] }` (who guessed, never the numbers) + « Patate chaude » during ANSWERING: `potato: { holder?, from?, elapsedMs, passes }` and **no** `remainingMs` (the fuse is secret) + « Enchères » (T64) during QUESTION_INTRO / ANSWERING: `auction: { stage: 'bid' \| 'play', topic?, questionType, bidders: LobbyMember[] }` (who has bid, never the amounts) |
| `game:resuming` | all | `{ inMs }` — 3-2-1 countdown before a paused game resumes (also re-sent on rejoin) |
| `lobby:players` | host | `{ players: { id, nickname, avatar, teamId?, offline? }[] }` (re-sent when a player drops / comes back) |
| `lobby:teams` | all | team mode only: `{ teams: { id, name, members: { id, nickname, avatar }[] }[] }` — every team in LOBBY, the teams in play from the start on; re-sent on any change (join, team choice, kick) |
| `question:show` | host | `{ index, type, text, imageUrl?, choices: string[], timeLimitSec, slider?, audio?, audioOnReveal?, imageEffect? }` (`choices` empty for TYPE_ANSWER / SLIDER; `slider` = `{ min, max, step, unit? }`, never the answer; media of §3 "Media": `audio` = `{ url, startSec, durationSec }`, `audioOnReveal: true`, `imageEffect` = `blur` \| `zoom` \| `pixelate`, absent = none; ORDER `items` (shuffled, as on the phones), WHO_OF_US `candidates: LobbyMember[]`; BLUFF `bluff` = `{ stage: 'write' }` \| `{ stage: 'vote', options }` — re-sent when the vote starts, then with `timeLimitSec` = `voteTimeSec`); « Buzzer »: `buzzer: { answer: string[] }` (the right answer in words for the host to judge, `buzzerAnswer`), `choices` empty and no `slider` (ORDER keeps its `items`); DRAW `draw: { drawer?, hint }` (blanks, never the word); `multiple: true` for a « select all » MCQ (T37); LIST `list: { total }`; COLORS `colors: { stage: 'memo' \| 'answer', board, colors?, palette? }` (`board` = `{ imageUrl?, blankImageUrl?, cols?, rows?, spots: { x, y, radius?, shape? }[] }`, `radius` absent = a paint-bucket marker; `colors` (hex) only in `memo`, then `timeLimitSec` = `memoSec`; `answer`: the blank picture instead of `imageUrl` (also no top-level `imageUrl`) + the offered `palette`; re-sent when the answers start); MISSING `missing: { stage: 'memo' }` (`imageUrl` = « avant », `timeLimitSec` = `memoSec`) then `{ stage: 'answer', missingImageUrl }` (re-sent when the answers start); WAGER `wager: { stage: 'guess', unit? }` then `{ stage: 'bet', unit?, slots: { value: number \| null, authors: LobbyMember[] }[] }` (`null` = « Toutes les estimations sont trop hautes », ascending; re-sent when the bets start, then `timeLimitSec` = `betTimeSec`; never the answer); WAVELENGTH `wavelength: { stage: 'clue', psychic?, spectrum: { left, right } }` (`timeLimitSec` = `clueTimeSec`) then `{ stage: 'guess', psychic?, spectrum, clue }` (re-sent when the guesses start; never the target); HOT_POTATO `potato: { holder?, sub?: { number, text, choices }, lockMs?, fuseMinSec }` (re-sent at each pass / wrong answer; never the right choice nor the fuse); « Enchères » `auction: { topic? }` (only once the bid stage is over: no `question:show` during the bids) — never the `explanation` |
| `question:prompt` | players | `{ index, type, timeLimitSec }` + `choiceCount` (choice types) \| `slider: { min, max, step, unit?, start }` (`start` = where the phone slider starts, T49: random on a step, at least `margin + 10 %` of the range away from the answer) \| `maxLength: 40` (TYPE_ANSWER, POINTLESS) / `20` (WORD_CLOUD) \| `items` (ORDER, shuffled — never in the right order) \| `imageUrl` (PIN only — never the zone) \| `candidates: LobbyMember[]` (WHO_OF_US) \| `bluff` (BLUFF, per phone: `{ stage: 'write', maxLength: 40, lie? }`, then a new prompt `{ stage: 'vote', options, own? }` with `timeLimitSec` = `voteTimeSec` — never which option is true) — no text, no answer, no sound, no picture except PIN! « Buzzer » question: only `{ index, type, timeLimitSec, buzzer: true }` (one BUZZ button) DRAW: `draw: { drawer?, hint, maxLength: 40, word? }` — `word` for the drawer's phone only; `multiple: true` (« select all » MCQ, T37: toggles + « Valider ») \| `list: { total, maxLength: 40, found: { index, text }[] }` (LIST: what this phone found) \| `colors: { stage: 'memo' }` (COLORS while memorizing, `timeLimitSec` = `memoSec`: nothing of the board) then `{ stage: 'answer', board, palette }` (the places, never the colors; the blank picture; `palette` = the offered colors `{ hex, name? }[]`, T65) \| `missing: { stage: 'memo' }` (MISSING while memorizing: no picture) then `{ stage: 'answer' }` + `imageUrl` = the picture « après » (never « avant » nor the zone) \| `wager: { stage: 'guess', unit?, guess? }` (WAGER: `guess` = the phone's own guess after a rejoin) then `{ stage: 'bet', unit?, slots: (number \| null)[], own? }` (`timeLimitSec` = `betTimeSec`) \| `wavelength: { stage: 'clue', psychic?, spectrum, maxLength: 40, target? }` (`timeLimitSec` = `clueTimeSec`) then `{ stage: 'guess', psychic?, spectrum, clue, target? }` — `target` for the psychic's phone only \| `potato: { holder?, from?, sub?, lockMs?, passes }` (HOT_POTATO: `sub` = `{ number, text, choices }` for the holder's phone only, re-sent to everyone at each turn) — never the explanation |
| `answer:count` | host | `{ answered, total }` |
| `question:reveal` | host | `{ type, correctIndexes: number[], distribution: number[], wheels? }` (`wheels` = Voleur wheels, T51: `{ thief, candidates, drawn, points, blocked? }[]`) (both empty for TYPE_ANSWER / SLIDER; `correctIndexes` empty for POLL) + TYPE_ANSWER `acceptedAnswers`, `topAnswers: { text, count, correct }[]` (top 6, grouped after normalization); SLIDER `slider` (full settings), `correct`, `margin`, `guesses: number[]`, `closest?: { nickname, value, avatar? }` (`avatar` absent in reports saved before avatars); ORDER `order: { items (right order), placed: number[] (players with the right item at each position), answers?: { nickname, avatar, order (right-order item indexes as placed), placed, points }[] (T50: every player, best first, no answer last — the TV lists them beside the right order) }`; PIN `pin: { imageUrl, zone, pins: { x, y, nickname, avatar, correct }[] }`; WHO_OF_US `votes: { nickname, avatar, count }[]` (most voted first) + `majorityBonus?: true`; WORD_CLOUD `words: { text, count }[]` (top 40); BLUFF `bluff: { truth, options: { text, truth, authors, voters }[] }` (lies that fooled the fewest first, truth last — the TV reveals them one by one) (`RevealDetails`) « Buzzer »: `buzzer: { answer, winner?, wrong }` (`distribution` empty, no type details) DRAW: `draw: { word, drawer?, strokes, found: (LobbyMember & { ms })[] }`; « select all »: `distribution` counts every ticked choice + `multiple: { allFound }`; LIST `list: { items: { text, finders }[], players: (LobbyMember & { found })[] }`; COLORS `colors: { board, colors (hex), zones: number[] (players right per zone), answers: { nickname, avatar, colors: (hex \| null)[] \| null, right, points }[] }` (best first, no answer last); MISSING `missing: { imageUrl, missingImageUrl, zone, pins: { x, y, nickname, avatar, correct }[] }`; POINTLESS `pointless: { answers: { text, players: LobbyMember[], points, accepted? }[] (rarest first), wrong: { text, players }[], missed: string[] (≤ 10), missedCount }` + `typedAnswers` (for « ✅ Accepter »); WAGER `wager: { correct, unit?, slots: { value, authors, bettors }[], winning, betPoints, authorPoints }`; WAVELENGTH `wavelength: { spectrum, target, clue (null = none given), psychic?, needles: (LobbyMember & { value, points })[] (closest first), psychicPoints }`; HOT_POTATO `potato: { loser?, players: (LobbyMember & { passes, points })[] (loser first, then most passes), asked, last?: { text, answer } }`; « Enchères » `auction: { bids: (LobbyMember & { amount, correct, delta })[] }` (bids above 0, biggest first); `explanation?` (T37); T44: `accepted?: { choiceIndexes?, texts?, margin? }` (also in the report details; `correctIndexes` includes the accepted choices, `slider.margin` / `margin` = the accepted margin), TYPE_ANSWER groups `accepted?: true` and `typedAnswers` (every group, for the remote) |
| `player:result` | each player | `{ correct, pointsEarned, streak, streakBonus, totalScore, rank }` + `team?: { id, score, rank }` in team mode (`pointsEarned` includes `streakBonus`; `streak` = 0 if wrong / no answer) + `poll?: true` (POLL, WHO_OF_US, WORD_CLOUD: `correct` false; 0 points except the WHO_OF_US majority bonus) + SLIDER `yourValue?` (absent without an answer), `correctValue` + ORDER `placed?: { correct, total }` (partial points: `pointsEarned` > 0 with `correct` false, also for PIN near the zone) + WHO_OF_US `votesReceived`, `withMajority?` (absent without a vote) + BLUFF `bluff: { truth, found, lie?, fooled, fooledPoints, fellFor? }` + `jokers?: JokerResult[]` (what jokers did: `double`, `doubleLost`, `shieldSaved`, `stole`, `stolen`, `selfRobbed`, `stealBlocked`, `wheelShielded` (Voleur wheel, T51), `copied`, `copyMissed`, `hourglass`, `earned`; `pointsEarned` may then be negative) + « Survie » `survival: { hearts, lostHeart, eliminated?, ghost?, hauntEarned? }` (`rank` = survivor ranking) + « Buzzer » `buzzer: { answer, won, wrong, winner? }` (no type-specific fields) + DRAW `draw: { word, drawer?, drew, found, finders }` + « select all » `multiple: { correctIndexes, yours? }` + LIST `list: { found, total, missed: string[] }` + COLORS `colors: { right, total, colors, yours?, board? }` (hex; `board` = the whole board, T65) + POINTLESS `pointless: { yours?, sharedBy }` (`sharedBy` = players who gave the same right answer, self included; 1 = « 💎 Pas évident ! », 0 = wrong / none) + WAGER `wager: { correct, unit?, guess?, bet? (slot value, null = « Toutes les estimations sont trop hautes »), winning, won, author, authorPoints }` + WAVELENGTH `wavelength: { spectrum, target, clue, psychic (this player gave the clue), psychicName?, yours? }` + HOT_POTATO `potato: { exploded, loser?, passes, passPoints, survivorPoints }` + « Enchères » `auction: { bid, delta }` (T64) + `explanation?` (T37) + `accepted?: true` (refused, then accepted by the host: « ✅ Réponse acceptée par l’animateur ! », T44) |
| `leaderboard` | host | `{ top: { nickname, avatar, score, gained, jokers?, survival? }[], teams? }` (everyone, up to 15; `gained` (T41) = what the player earned on the question just played, after jokers — may be negative, 0 without an answer; `jokers` = `{ hand, used? }` in games with jokers; `survival` = `{ hearts, eliminatedAt? }` in « Survie », ordered by the survivor ranking; `teams` in team mode = `{ id, name, score, playerCount, gained }[]`, best first, `gained` = what the team's score moved by). `podium` never has `gained` |
| `podium` | all | `{ top: { nickname, avatar, score, survival? }[], teams? }` (every player up to `LEADERBOARD_SIZE`, best first — T66: the TV shows the top 3 then the rest; all teams in team mode) |
| `survival:state` | all | « Survie » only, from the lobby on, re-sent after each REVEAL, haunt, join, kick and in both rejoin resyncs: `{ hearts (at start), players: { id, nickname, avatar, hearts, eliminatedAt?, lastLoss?, haunts? }[], finished? }` |
| `draw:strokes` | host (+ the drawer on rejoin) | « Dessine-moi »: `{ index, clear?, strokes: DrawStroke[] }` — new chunks of the drawing (`mergeStrokes`); `clear` = start from empty (« Tout effacer », or the whole drawing re-sent on `host:rejoin` / `player:rejoin`) |
| `player:kicked` | that player | `{}` |
| `joker:state` | each player | games with jokers, sent at the start, each question, each joker played, REVEAL, kick and in the rejoin resync: `{ questionIndex, questionType?, hand, played?: { joker, target? }, shield?, others: { id, nickname, avatar, teamId? }[], attacked: string[], answered?: string[], effects }` (`answered` = who already answered this question, re-sent on each answer, T42) — `effects` (this phone only) = `hiddenChoices?`, `sliderRange?`, `firstLetter?`, `frozen?: { ms, by }` (answers refused until `ms` of ANSWERING), `scrambled?: { by, choices: { index, text }[] }`, `copied?`, `colorHints?: { zone, color }[]` (50/50 on « Couleurs perdues », T58; `color` = hex, T65) (`buzzer: true` on a « Buzzer » question: no joker playable) |
| `joker:used` | all | `{ questionIndex, joker, by, target?, blocked?, haunt? }` (TV announcement; no `target` for Copieur; `haunt: true` = a « Survie » ghost's Gel / Brouilleur; never re-sent) |
| `remote:answer` | each remote | `{ index, answer: string[], pin?: { imageUrl, zone } (PIN, and MISSING on « avant »), explanation? }` at each QUESTION_INTRO and in its resync — `answerText(q)` (« Dessine-moi »: the word drawn; [] without a right answer); never sent to the TV nor the phones |
| `auction:bid` | each player | « Enchères » (T64): `{ index, max, amount }` — the player's highest bid and own bid, at the start of the bid stage and in the rejoin resync (never the others' bids) |
| `remote:revoked` | each remote | `{}` — the TV revoked the token (the socket leaves the rooms) |
| `remote:status` | host room | `{ remotes }` — remotes connected (TV indicator + toast), also in the host resync |
| `tv:control` | the TV sockets | `{ action }` from `remote:tv` |
| `tv:paired` | that `/tv` page | `{ pin, hostToken }` (T47): save the token, open `/host/<pin>` |
| `error` | sender | `{ code, message }` |

Choice index ↔ shape/color (fixed): `0 = red ▲`, `1 = blue ◆`, `2 = yellow ●`, `3 = green ■`.
Team id = the same index (`TeamId` 0–3, names in `TEAM_NAMES`).

## 5. Data model (Prisma, `apps/server/prisma/schema.prisma`)

- `User` — id, email (unique, lowercased), name, passwordHash? (scrypt; null for accounts
  created through Firebase), firebaseUid? (unique, T46), createdAt
- `Session` — id (= SHA-256 of the host's session token), userId, expiresAt (30 days)
- `PasswordResetToken` — id (= SHA-256 of the token in the e-mailed link), userId, expiresAt
  (1 hour), usedAt? (single use), createdAt; a new request deletes the user's unused ones
- `Quiz` — id, ownerId → User, title, titleEn? (T70), description, coverImageUrl, backgroundImageUrl? (T68:
  a picture behind the whole game — `game:state.background`, shown on the TV and the phones'
  waiting screens under the theme's animated layer, darkened; the whole picture fitted to the screen
  over a blurred copy of itself, never cropped), visibility (`PRIVATE` |
  `PUBLIC`, default `PRIVATE`: public quizzes are in the library), theme (`QuizTheme` enum, default
  `classic`, T40), createdAt, updatedAt
- `QuizShare` (T45) — quizId → Quiz, userId → User (primary key = both, cascades on delete), role
  (`ShareRole`: `viewer` « Peut lancer » | `editor` « Peut modifier »), createdAt
- `Question` — id, quizId, order, text, imageUrl?, type (`MCQ` | `TRUE_FALSE` | `TYPE_ANSWER` |
  `POLL` | `SLIDER` | `ORDER` | `PIN` | `WHO_OF_US` | `WORD_CLOUD` | `BLUFF` | `DRAW` | `LIST` | `COLORS` | `MISSING` | `POINTLESS` | `WAGER` | `WAVELENGTH` | `HOT_POTATO` | `MATCH`), timeLimitSec (default 20),
  basePoints (default 1000), config? (JSON: TYPE_ANSWER `{ acceptedAnswers, typoTolerance }`,
  SLIDER `{ slider }`, ORDER `{ items }`, PIN `{ zone }`, WHO_OF_US `{ majorityBonus }`, BLUFF `{ truth, voteTimeSec }`, DRAW `{ words }`, LIST `{ items, typoTolerance }`, COLORS `{ memoSec, cells, zones, blankImageUrl? }`, MISSING `{ missingImageUrl, memoSec, zone }`, POINTLESS `{ items, typoTolerance }`, WAGER `{ wager, betTimeSec }`, WAVELENGTH `{ spectra, clueTimeSec }`, HOT_POTATO `{ potato }`, MATCH `{ pairs }`), audioUrl?, audioStartSec?,
  audioDurationSec?, audioOnReveal? (null = false), imageEffect? (`none` | `blur` | `zoom` |
  `pixelate`, null = none), buzzer (bool, default false: « Buzzer » option, T28), auction (bool, default false) +
  auctionTopic? (« Enchères », T64), explanation?
  (T37, null = none)
- `Choice` — id, questionId, order (0–3), text, isCorrect (MCQ / TRUE_FALSE / POLL; always false
  for a poll)
- `GameSession` — id, quizId? (null once the quiz is deleted), quizTitle (snapshot), hostId, pin,
  mode (`solo` | `teams` | `survival`), jokers (bool, default false), hearts? (« Survie »: hearts
  at start), startedAt, endedAt
- `PlayerResult` — id, gameSessionId, nickname, avatar? (null for games saved before avatars), score, correctCount, rank, teamId? (team mode), jokersUsed (`String[]`, default empty: joker ids played, in order), hearts? / eliminatedAt? (« Survie »: hearts left, question index of the elimination — null for a survivor)
- `TeamResult` — id, gameSessionId, teamId, name, score, playerCount, rank (team mode)
- `Media` — name (id: content hash + extension, the file name of `/uploads/<name>`), contentType,
  size, data (bytes), createdAt: uploaded pictures and sounds
- `QuestionResult` — id, gameSessionId, index, type (default MCQ), text, choices[],
  correctIndexes[], distribution[], playerCount, correctCount, answerCount? (null for older games
  = sum of distribution), details? (JSON `RevealDetails`: typed answers / slider guesses / order /
  pins / votes / words / lies / drawing / « select all » count / both « disparu » pictures / « Pas évident ! » groups / « Paris » slots and bets), explanation? (T37, snapshot)
  (snapshot of each revealed question, for the game report)

Live game state stays in memory (`Map<pin, Game>`) in a single server process (small games: ~6 players, 15 max).
Quiz loading, socket auth and result saving go through `GamePersistence`
(`apps/server/src/game/persistence.ts`). When a game reaches ENDED, a logged-in host's game
(if it left the lobby) is saved as `GameSession` + `PlayerResult`s + `QuestionResult`s (+ `TeamResult`s); anonymous
demo games are not. A game reaches ENDED by `host:end` (any phase), or through the sweep (`GameManager.sweep`, every
minute) when abandoned: nobody connected (no TV, no remote, no phone) for 10 min, no activity for 2 h
with nobody connected, or no activity for 8 h. A TV that sleeps while the players are still there
doesn't end the game. Players
kicked after the start are saved too, ranked below the remaining players (who keep the podium
order); players kicked in the lobby are not.

## 6. REST API (prefix `/api`)

Contract: `packages/shared/src/api.ts` (zod request bodies + response types). Errors are
`{ error: { code, message } }` (`ApiErrorBody`). Everything except register/login/logout and
forgot/reset-password requires a host session: httpOnly cookie `lbq_session` (set by register/login; web uses
`credentials: 'include'`) **or** `Authorization: Bearer <token>`. Another host's resources
answer 404. Code: routes in `apps/server/src/api`, auth helpers in `apps/server/src/auth`
(`getUserBySessionToken` is reusable for socket auth).

- `POST /auth/register` `{ email, name, password }` → 201 `AuthResponse { user, token }`;
  `POST /auth/login` `{ email, password }` → `AuthResponse`; `POST /auth/logout` → 204;
  `GET /auth/me` → `PublicUser`. Login: 10 failed attempts / 15 min per IP + e-mail → 429
  `TOO_MANY_ATTEMPTS` (in-memory counters, `apps/server/src/auth/rateLimit.ts`)
- Password (T24): `POST /auth/forgot-password` `{ email }` → **always 204** (no account
  enumeration; 3 requests / hour per e-mail and 10 / hour per IP, beyond = nothing sent) and, if
  the account exists, an e-mail (`apps/server/src/mail/`, nodemailer over `SMTP_URL`, Mailpit in
  dev, server log in production without SMTP) with `<PUBLIC_WEB_URL or CORS_ORIGIN or request
  Origin>/reset-password?token=…` (32 random bytes, 1 hour, single use);
  `POST /auth/reset-password` `{ token, password }` → `AuthResponse` + cookie (every other
  session revoked) or 400 `RESET_TOKEN_INVALID`; `POST /auth/change-password`
  `{ currentPassword, newPassword }` (logged in) → 204 (other sessions revoked, this one kept) or
  400 `WRONG_PASSWORD`
- **Firebase Auth** (T46, `apps/server/src/auth/firebase.ts`): on when the server has
  `FIREBASE_PROJECT_ID` + `FIREBASE_API_KEY`. `GET /auth/config` → `AuthConfig` (`{ firebase:
  FirebaseWebConfig }`, or `{}` for local accounts — the web app reads it, nothing is baked in
  the build). The web app signs in with the Firebase SDK (Google popup or e-mail / password) and
  sends the ID token: `POST /auth/firebase` `{ idToken, name? }` → `AuthResponse` + the usual
  `lbq_session` cookie (so sockets, quizzes, sharing… are unchanged). The token is checked
  without a service account (`jose`, Google's public keys, RS256, `aud` = project id, `iss` =
  `https://securetoken.google.com/<project>`, `auth_time` in the past). Account = the one with
  that `firebaseUid`, else the one with that e-mail — **linked only if Firebase verified the
  e-mail** (403 `EMAIL_NOT_VERIFIED` otherwise: the web app sends the confirmation e-mail) —,
  else a new one (name from the body, the token, or the e-mail). Invalid token → 401
  `FIREBASE_TOKEN_INVALID`; local mode → 404. In Firebase mode register / login /
  forgot-password / reset-password / change-password answer 404 `LOCAL_AUTH_DISABLED`
  (passwords and reset e-mails are Firebase's); `PublicUser.firebase: true` for linked accounts
- `GET/POST /quizzes`, `GET/PUT/DELETE /quizzes/:id`, `POST /quizzes/:id/duplicate`
  (body `QuizInput` = `QuizSchema` without `id` + optional `visibility` — absent = `PRIVATE` on
  creation, unchanged on update — and optional `theme`, same rule with `classic`; PUT replaces all
  questions). `QuizDetail`, `QuizSummary` and `LibraryQuiz` have `theme` (copies keep it).
  Access (T45): GET + duplicate = owner or any shared host; PUT = owner or `editor` (an editor's
  `visibility` is ignored); DELETE = owner only (others: 404). `QuizDetail.access` (`owner` |
  `editor` | `viewer`) + `ownerName`. Co-editing: PUT may carry `expectedUpdatedAt` (the
  `updatedAt` the client loaded) → 409 `QUIZ_CONFLICT` if the quiz was saved in between.
- Sharing (T45, owner only — others 404): `GET /quizzes/:id/shares` → `QuizShareInfo[]`
  (`{ user: { id, name, email }, role, createdAt }`); `POST /quizzes/:id/shares` `{ email, role? }`
  (default `viewer`; again = change the role) → 201 `QuizShareInfo`, 404 `USER_NOT_FOUND`, 400 for
  one's own e-mail; `DELETE /quizzes/:id/shares/:userId` → 204 (also allowed for the shared host
  itself: « Ne plus voir »). `GET /shared-quizzes` → `SharedQuizSummary[]` (`QuizSummary` + `role`,
  `ownerName`, `sharedAt`), never in `GET /quizzes`.
  `QuizSummary` has `visibility` and `playCount` (games played with it by any host); copies
  (duplicate, library copy) are always `PRIVATE`, title + " (copie)"
- `GET /library?search=&sort=popular|newest` → `LibraryQuiz[]`: `PUBLIC` quizzes of the **other**
  hosts (title search, case-insensitive; max 100), with `authorName`, `questionCount`,
  `playCount` — no questions, so never the answers. `POST /library/:id/copy` → 201
  `QuizDetail`: private copy owned by the current host (404 if the quiz is not public)
- `POST /uploads/image` (multipart, field `file`, PNG/JPEG/GIF/WebP ≤ 5 MB, checked by magic
  bytes) → 201 `{ url }`; stored **in the database** (`Media`: name = content hash + extension,
  bytes, type) and served at `/uploads/<name>` (`apps/server/src/media.ts`: memory cache, byte
  ranges, cached a year by browsers; a file still in the old `UPLOAD_DIR` is served from there —
  `media:to-db` copies them into the database).
  `POST /uploads/audio`: same, MP3/OGG/M4A/AAC/WAV ≤ 10 MB (`AUDIO_UPLOAD_MAX_BYTES`)
- `GET /games` (history, `GameSummary` with `winner`, `mode`, `jokers?: true`, `hearts?` for « Survie »), `GET /games/:id` (report: ranking
  with `teamId`, `avatar` (null before T20) + per-question `questions` with `type`, `answerCount`, `details`, empty for games
  saved before T12, + `teams` ranking,
  empty for solo games), `GET /games/:id/export.csv` (team games get a `team` column, games with jokers a `jokers`
  column = names of the jokers played, « Survie » games a `survival` column = hearts left or « fantôme (question n) »;
  report rows have `jokersUsed?`, `survival?: { hearts, eliminatedAt? }`)
  (UTF-8 BOM, formula-injection-safe)

## 7. Web routes (`apps/web`)

- `/` landing → "Join a game" / "Host"
- `/join?pin=123456` → phone join screen (QR code points here)
- `/play` → phone controller. Phone full screen (T41): « ⛶ Plein écran » on `/join`, in the lobby
  and in the header (Fullscreen API on a tap, never automatic; banner to come back after the
  browser drops it), `lib/fullscreen.ts`; iPhone Safari (no API): « Sur l'écran d'accueil » hint +
  web app manifest (`public/manifest.webmanifest`, `display: fullscreen`, `start_url: /join`, icons
  from `scripts/generate-icons.mjs`)
- `/tv` → « 📺 Afficher sur la TV » (T47): a TV browser (Fire TV: Silk) shows a 4-digit code; the
  host types it in the TV header's « 📺 Afficher sur la TV » dialog → this page becomes the host
  screen (same document, so the « 🔊 Activer le son » press unlocks the sound; wake lock) and the
  host's device reloads as the « Télécommande ». Linked from the home page
- `/remote/:pin#<remoteToken>` → « Télécommande » (T39): the host's phone drives the game (token
  kept in `localStorage` `lbq:remote:<pin>`, removed from the address bar)
- `/host/:pin` → shared screen; `/host/new?quizId=<id>&mode=teams&teams=<n>&jokers=1&theme=<theme>`
  (or `mode=survival&hearts=<n>`; no `theme` = the quiz's) creates a game (opened by the Solo / Équipes / Survie + Jokers dialog
  of the editor and of the home page; no `quizId` = demo, no `mode` = solo, no `jokers` = classic
  game; `test=1[&question=<n>]` = « 🧪 Tester » from the editor, T66)
- `/login`, `/register` → host account (`?next=` = page to return to); with Firebase (T46) also
  « Continuer avec Google », the e-mail forms go through Firebase (`apps/web/src/lib/firebase.ts`,
  SDK loaded lazily, never on the phones), « Mot de passe oublié » = Firebase's reset e-mail,
  « Mon compte » changes the Firebase password (nothing to change for a Google account)
- `/forgot-password` (« Mot de passe oublié ? » on `/login`), `/reset-password?token=` (link of
  the e-mail: new password ×2 → logged in → `/editor`), `/account` « Mon compte » (change
  password; link in the editor header, auth required)
- `/editor`, `/editor/new`, `/editor/:quizId` → quiz list (+ « 👥 Partagés avec moi », T45) / editor
  (auth required; « 👥 Partager » for the owner, read-only + « Copier dans mes quiz » for a viewer)
- `/reports` → past games, `/reports/:gameId` → game report (auth required)
- `/library` → public quizzes of the other hosts: search, sort, launch, copy (auth required)

## 8. Roadmap

| Phase | Goal | Content |
|---|---|---|
| 1. Realtime prototype | Prove the core | hardcoded quiz, PIN join, host + phones, answer, score, leaderboard, all in memory |
| 2. MVP | Usable for real | DB, host auth, editor, image upload, QR, reconnection, podium, deployment |
| 3. Polish | Feels like Kahoot | animations, sounds, streaks, mobile UX, reports (French only, no i18n) |
| 4. Extras | Growth | new question types, team mode, public library, AI-generated quizzes |

Advice: test phase 1 early with 3–4 real phones on local Wi-Fi — realtime sync and
reconnection are the hard parts.

## 9. Production & deployment

- **Build:** `pnpm build` — web: `tsc` + Vite → `apps/web/dist`; server: esbuild
  (`apps/server/build.mjs`) bundles `src/index.ts` + `@lbq/shared` + the generated Prisma client
  into `apps/server/dist` (npm deps stay external). Run with
  `node --import ./dist/instrument.js dist/index.js` (`pnpm --filter @lbq/server start`).
- **One process, one origin:** with `WEB_DIST_DIR` set, the server also serves the built web app
  (`apps/server/src/web.ts`, SPA fallback to `index.html`). Needed because the session cookie is
  `SameSite=Lax` and `*.fly.dev` is a public suffix. A production web build talks to
  `location.origin` unless `VITE_SERVER_URL` is set (`apps/web/src/lib/serverUrl.ts`).
- **Image:** root `Dockerfile` (multi-stage, `pnpm deploy --prod`; Prisma CLI kept for
  `migrate deploy`). **Fly.io:** `fly.toml` — 1 machine (in-memory games), volume `/data` for
  uploads, `release_command` = `prisma migrate deploy`, Managed Postgres via `DATABASE_URL`.
- **Old TV browsers:** the web CSS is built for Chromium 69+ / Safari 12+ (Tailwind through
  PostCSS with the `@layer` blocks flattened, `build.cssTarget`): a TV browser without cascade
  layers would otherwise get an unstyled page.
- **Sentry:** server `src/instrument.ts` (`SENTRY_DSN`), web `src/lib/sentry.ts`
  (`VITE_SENTRY_DSN` at build time); both off when unset.
- **Own server:** `deploy/docker-compose.yml` (app built from the `Dockerfile`, Postgres 17, Caddy
  for HTTPS; migrations at every start; `content/quizzes` mounted read-only at `/content`, imported
  with `node dist/import-quiz.js` — bundled by `build.mjs`). Step by step: `SELF-HOSTING.md`.
- **CI:** `.github/workflows/ci.yml` (Prettier, typecheck, tests with a Postgres service, build,
  Playwright e2e, Docker build); `deploy.yml` (manual `flyctl deploy`). Steps: `DEPLOY.md`.
