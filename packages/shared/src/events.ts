/**
 * Socket.IO protocol — THE contract between apps/web and apps/server.
 * Keep in sync with docs/PLAN.md §4. Any change must be noted in docs/TASKS.md.
 */
import { z } from 'zod';
import type { AcceptedAnswers } from './accept.js';
import { AvatarId } from './avatars.js';
import { MATCH_MAX_PAIRS, MATCH_MIN_PAIRS, type MatchPair, type MatchSide } from './match.js';
import { DRAW_MAX_CHUNKS, DrawStrokeSchema, type DrawStroke } from './draw.js';
import { COLORS_MAX_ZONES, type ColorBoard, type OfferedColor } from './colors.js';
import { GameMode, GamePhase, Nickname, Pin, TeamCount, TeamId } from './game.js';
import { JokerType } from './jokers.js';
import { HauntType, SurvivalHearts } from './survival.js';
import type { WavelengthSpectrum } from './wavelength.js';
import type { PotatoSub } from './potato.js';
import { AUCTION_MAX_BID, AUCTION_STEP } from './auction.js';
import {
  ORDER_MAX_ITEMS,
  ORDER_MIN_ITEMS,
  PinPointSchema,
  QuizTheme,
  TYPE_ANSWER_MAX_LENGTH,
  type ImageEffect,
  type PinPoint,
  type PinZone,
  type QuestionAudio,
  type QuestionType,
  type SliderSettings,
} from './quiz.js';

// ---------- Common ----------

export const ErrorCode = z.enum([
  'GAME_NOT_FOUND',
  'GAME_ALREADY_STARTED',
  'GAME_FULL',
  'NICKNAME_TAKEN',
  'INVALID_PAYLOAD',
  'UNAUTHORIZED',
  'QUIZ_NOT_FOUND',
  'NOT_ANSWERING',
  'ALREADY_ANSWERED',
  'SESSION_NOT_FOUND',
  /** Team mode: a player has no team, or fewer than 2 teams have players. */
  'TEAMS_NOT_READY',
  /** Answer sent while the game is paused (a player or the host screen lost the connection). */
  'GAME_PAUSED',
  /** Jokers: not in hand, already one this question, wrong moment / target / question type. */
  'JOKER_REFUSED',
  /** Gel: this player's answers are refused for the first seconds of the question. */
  'FROZEN',
  /** « Mytho ! »: the lie is (almost) the real answer. */
  'LIE_TOO_CLOSE',
  /** « Buzzer »: someone else has the hand (or buzzed first). */
  'BUZZER_TAKEN',
  /** « Annuler ma réponse »: not on this question / for a copied answer, or 3 cancels used. */
  'CANCEL_REFUSED',
  /** `host:accept` outside the REVEAL of that question (e.g. after « Suivant »). */
  'NOT_REVEALING',
  /** « 📺 Afficher sur la TV » (T47): no TV is waiting with that code (or too many wrong codes). */
  'TV_NOT_FOUND',
  /** « Sur la même longueur d'onde » (T62): the clue uses a word of the scale's ends. */
  'CLUE_REFUSED',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export interface ErrorPayload {
  code: ErrorCode;
  message: string;
}

/** Every ack callback receives either `{ ok: true, ...data }` or `{ ok: false, error }`. */
export type Ack<T extends object = object> =
  ({ ok: true } & T) | { ok: false; error: ErrorPayload };

export interface RankedPlayer {
  nickname: string;
  avatar: AvatarId;
  score: number;
  /**
   * `leaderboard` only (T41): what the player earned on the question just played, after jokers
   * (« Double ou rien » lost, stolen by a « Voleur »… can make it negative; no answer = 0).
   */
  gained?: number;
  /** `leaderboard` of a game with jokers: the player's hand and the joker played last question. */
  jokers?: { hand: JokerType[]; used?: JokerType };
  /** « Survie »: hearts left (0 = ghost) and the question index they were eliminated at. */
  survival?: { hearts: number; eliminatedAt?: number };
}

/** A player as listed in the lobby / team columns. */
export interface LobbyMember {
  id: string;
  nickname: string;
  avatar: AvatarId;
}

/** Team mode: one team's standing, best first. `score` = sum of per-question averages. */
export interface RankedTeam {
  id: TeamId;
  name: string;
  score: number;
  playerCount: number;
  /** `leaderboard` only (T41): what the team's score moved by on the question just played. */
  gained?: number;
}

export interface StandingsPayload {
  top: RankedPlayer[];
  /** Team mode only: every team still in the game, best first. */
  teams?: RankedTeam[];
}

// ---------- Client → server payloads (validated with zod on the server) ----------

/** T69: where the game is shown — a shared screen (TV), or only the phones (« 📱 Sans TV »). */
export const GameScreen = z.enum(['tv', 'phones']);
export type GameScreen = z.infer<typeof GameScreen>;
/** T69, « Sans TV »: the players are in the same room, or play remotely. */
export const PlayersWhere = z.enum(['room', 'remote']);
export type PlayersWhere = z.infer<typeof PlayersWhere>;

export const HostCreatePayload = z.object({
  quizId: z.string().min(1),
  /** Default `solo`. */
  mode: GameMode.optional(),
  /** Team mode only, default 2. */
  teamCount: TeamCount.optional(),
  /** Jokers (power-ups, PLAN.md §3). Default off (the start dialog turns them on). */
  jokers: z.boolean().optional(),
  /** « Survie » only: hearts per player, 1–5 (default 3). */
  hearts: SurvivalHearts.optional(),
  /** TV theme for this game (T40); absent = the quiz's own theme. */
  theme: QuizTheme.optional(),
  /**
   * « 🧪 Tester » from the editor (T66): a test game — never saved in the history nor counted as
   * played; the TV and the phones say so.
   */
  test: z.literal(true).optional(),
  /** Only these questions (indexes in the quiz, played in this order), e.g. the one being tested. */
  questions: z.array(z.number().int().min(0)).min(1).max(200).optional(),
  /**
   * « 📱 Sans TV » (T69): `phones` = no shared screen, every phone shows the question and the
   * host plays from their phone. Absent = `tv`. Kept by a chained game.
   */
  screen: GameScreen.optional(),
  /** « Sans TV » only: players in the same room (default) or remote (sound on every phone). */
  where: PlayersWhere.optional(),
  /**
   * « 🇬🇧 Bilingue FR / EN » (T70): the TV shows the questions in French and English. Phones
   * choose their language anyway. Absent = off (also for a chained game).
   */
  bilingual: z.boolean().optional(),
});
/** Actions only the TV can do (`host:rejoin`, `host:remote`): its `hostToken`. */
export const HostTokenPayload = z.object({ pin: Pin, hostToken: z.string().min(1) });
/**
 * A host action (start, next, pause…) carries the TV's `hostToken` **or** the `remoteToken` of a
 * paired « Télécommande » (T39).
 */
function hostAction<S extends z.ZodRawShape>(shape: S) {
  return z.union([
    z.object({ pin: Pin, hostToken: z.string().min(1), ...shape }),
    z.object({ pin: Pin, remoteToken: z.string().min(1), ...shape }),
  ]);
}
export const HostActionPayload = hostAction({});
export const HostKickPayload = hostAction({ playerId: z.string().min(1) });
export const HostMovePlayerPayload = hostAction({ playerId: z.string().min(1), teamId: TeamId });
/** « Buzzer »: the host judges the answer said out loud by the player who has the hand. */
export const HostJudgePayload = hostAction({ correct: z.boolean() });
/**
 * « ✅ Accepter » (T44), REVEAL of `questionIndex`: exactly one of `choiceIndex` (MCQ / TRUE_FALSE),
 * `text` (TYPE_ANSWER: a typed group) or `margin` (SLIDER: accept the guesses at ± margin).
 */
export const HostAcceptPayload = hostAction({
  questionIndex: z.number().int().min(0),
  choiceIndex: z.number().int().min(0).max(3).optional(),
  text: z.string().trim().min(1).max(TYPE_ANSWER_MAX_LENGTH).optional(),
  margin: z.number().positive().optional(),
}).refine(
  (p) => [p.choiceIndex, p.text, p.margin].filter((v) => v !== undefined).length === 1,
  'One of choiceIndex, text, margin',
);
/**
 * « 📱 Télécommande » dialog of the TV: the token to put in the remote's link (created the first
 * time); `revoke` = « Déconnecter la télécommande » (a new token, the paired remotes are dropped).
 */
export const HostRemotePayload = HostTokenPayload.extend({ revoke: z.literal(true).optional() });
/** A phone opened the remote link `/remote/<PIN>#<remoteToken>`. */
export const RemoteJoinPayload = z.object({ pin: Pin, remoteToken: z.string().min(1) });
export const TvAction = z.enum([
  'mute',
  'unmute',
  'replay',
  'music-down',
  'music-up',
  // T66: the TV switches between the podium and « 🌙 Classement de la soirée ».
  'evening',
]);
export type TvAction = z.infer<typeof TvAction>;
/**
 * Remote → TV: 🔇 / 🔊 the TV's sound (« Tout couper »), ↻ replay the question's sound clip,
 * « Musique − / + » the « Musique et effets » level by 20 % (T41).
 */
export const RemoteTvPayload = RemoteJoinPayload.extend({ action: TvAction });

/** « 📺 Afficher sur la TV » (T47): the code a waiting `/tv` page shows (4 digits). */
export const TvCode = z.string().regex(/^\d{4}$/);
/** `/tv` page (Fire TV…): asks for a code; `code` = the one it had before a reconnection. */
export const TvRegisterPayload = z.object({ code: TvCode.optional() });
/** TV header « 📺 Afficher sur la TV »: sends the game to the `/tv` page showing `code`. */
export const HostCastPayload = HostTokenPayload.extend({ code: TvCode });

/**
 * « 🔁 Enchaîner un quiz » (T48), PODIUM / ENDED: a new game with the same PIN, TV, remotes and
 * players, with this quiz and these options (same fields as `host:create`).
 */
export const HostChainPayload = z.union([
  HostCreatePayload.extend({ pin: Pin, hostToken: z.string().min(1) }),
  HostCreatePayload.extend({ pin: Pin, remoteToken: z.string().min(1) }),
]);

/** `avatar` missing (older clients) → the server picks a random one. */
export const PlayerJoinPayload = z.object({
  pin: Pin,
  nickname: Nickname,
  avatar: AvatarId.optional(),
});
/** Join screen hint: the avatars already taken in this game (before joining). */
export const PlayerAvatarsPayload = z.object({ pin: Pin });
export const PlayerRejoinPayload = z.object({ pin: Pin, sessionToken: z.string().min(1) });
export const PlayerTeamPayload = z.object({ pin: Pin, teamId: TeamId });
const answerTarget = { pin: Pin, questionIndex: z.number().int().min(0) };
/**
 * Exactly one of `choiceIndex` (MCQ, TRUE_FALSE, POLL), `choiceIndexes` (MCQ with
 * `question:prompt.multiple`: every choice the player ticked), `text` (TYPE_ANSWER, WORD_CLOUD), `value`
 * (SLIDER), `order` (ORDER: indexes of `question:prompt.items`, first to last), `point` (PIN:
 * picture fractions) or `playerId` (WHO_OF_US: the player voted for). The server answers
 * `INVALID_PAYLOAD` if the kind doesn't match the question.
 */
export const PlayerAnswerPayload = z.union([
  z.strictObject({ ...answerTarget, choiceIndex: z.number().int().min(0).max(3) }),
  z.strictObject({
    ...answerTarget,
    choiceIndexes: z.array(z.number().int().min(0).max(3)).min(1).max(4),
  }),
  z.strictObject({
    ...answerTarget,
    text: z.string().trim().min(1).max(TYPE_ANSWER_MAX_LENGTH),
  }),
  z.strictObject({ ...answerTarget, value: z.number() }),
  z.strictObject({
    ...answerTarget,
    order: z
      .array(
        z
          .number()
          .int()
          .min(0)
          .max(ORDER_MAX_ITEMS - 1),
      )
      .min(ORDER_MIN_ITEMS)
      .max(ORDER_MAX_ITEMS),
  }),
  z.strictObject({ ...answerTarget, point: PinPointSchema }),
  z.strictObject({ ...answerTarget, playerId: z.string().min(1).max(64) }),
  // « Couleurs perdues » (T58): per zone an index in the offered palette (T65), -1 = no color.
  z.strictObject({
    ...answerTarget,
    colors: z
      .array(
        z
          .number()
          .int()
          .min(-1)
          .max(COLORS_MAX_ZONES - 1),
      )
      .min(1)
      .max(COLORS_MAX_ZONES),
  }),
  // « Associer » (T67): per shown left item, the shown right item linked to it (-1 = none).
  z.strictObject({
    ...answerTarget,
    matches: z
      .array(
        z
          .number()
          .int()
          .min(-1)
          .max(MATCH_MAX_PAIRS - 1),
      )
      .min(MATCH_MIN_PAIRS)
      .max(MATCH_MAX_PAIRS),
  }),
]);

/** « Buzzer »: the player hits BUZZ on the current question. */
export const PlayerBuzzPayload = z.object({ pin: Pin, questionIndex: z.number().int().min(0) });

/** « Annuler ma réponse » (T43): removes the player's answer to the current question. */
export const PlayerUnanswerPayload = z.object({
  pin: Pin,
  questionIndex: z.number().int().min(0),
});

/**
 * « Dessine-moi », the drawer only, ANSWERING: new stroke chunks (throttled by the phone);
 * `clear` empties the drawing first.
 */
export const PlayerDrawPayload = z.object({
  pin: Pin,
  questionIndex: z.number().int().min(0),
  clear: z.literal(true).optional(),
  strokes: z.array(DrawStrokeSchema).max(DRAW_MAX_CHUNKS),
});

/** Plays a joker on the current question; `targetId` for Copieur, Gel, Brouilleur, Voleur. */
export const PlayerJokerPayload = z.object({
  pin: Pin,
  questionIndex: z.number().int().min(0),
  joker: JokerType,
  targetId: z.string().min(1).optional(),
});

/** « Survie »: a ghost uses a haunt earned by a correct answer on a living player. */
export const PlayerHauntPayload = z.object({
  pin: Pin,
  haunt: HauntType,
  targetId: z.string().min(1),
});

export type HostCreatePayload = z.infer<typeof HostCreatePayload>;
export type HostActionPayload = z.infer<typeof HostActionPayload>;
export type HostKickPayload = z.infer<typeof HostKickPayload>;
export type HostMovePlayerPayload = z.infer<typeof HostMovePlayerPayload>;
export type HostJudgePayload = z.infer<typeof HostJudgePayload>;
export type HostAcceptPayload = z.infer<typeof HostAcceptPayload>;
export type HostTokenPayload = z.infer<typeof HostTokenPayload>;
export type HostRemotePayload = z.infer<typeof HostRemotePayload>;
export type RemoteJoinPayload = z.infer<typeof RemoteJoinPayload>;
export type TvRegisterPayload = z.infer<typeof TvRegisterPayload>;
export type HostCastPayload = z.infer<typeof HostCastPayload>;
export type HostChainPayload = z.infer<typeof HostChainPayload>;

/** A quiz the host can chain (T48): their own, the ones shared with them, the demo. */
export interface ChainQuiz {
  id: string;
  title: string;
  questionCount: number;
  theme: QuizTheme;
  coverImageUrl?: string;
  /** Shared by another host (T45): their name. */
  ownerName?: string;
}
export type RemoteTvPayload = z.infer<typeof RemoteTvPayload>;
export type PlayerBuzzPayload = z.infer<typeof PlayerBuzzPayload>;
export type PlayerUnanswerPayload = z.infer<typeof PlayerUnanswerPayload>;
export type PlayerDrawPayload = z.infer<typeof PlayerDrawPayload>;
export type PlayerTeamPayload = z.infer<typeof PlayerTeamPayload>;
export type PlayerJoinPayload = z.infer<typeof PlayerJoinPayload>;
export type PlayerRejoinPayload = z.infer<typeof PlayerRejoinPayload>;
export type PlayerAvatarsPayload = z.infer<typeof PlayerAvatarsPayload>;
export type PlayerAnswerPayload = z.infer<typeof PlayerAnswerPayload>;
export type PlayerJokerPayload = z.infer<typeof PlayerJokerPayload>;
export type PlayerHauntPayload = z.infer<typeof PlayerHauntPayload>;

/**
 * « Enchères » (T64), the bid stage of QUESTION_INTRO: the player's secret bid on the coming
 * question (0 … its max, by steps of 50), changeable until the stage ends.
 */
export const PlayerBidPayload = z.object({
  pin: Pin,
  questionIndex: z.number().int().min(0),
  amount: z.number().int().min(0).max(AUCTION_MAX_BID).multipleOf(AUCTION_STEP),
});
export type PlayerBidPayload = z.infer<typeof PlayerBidPayload>;
/** « Associer » (T67): the left and the right column, in the shown order. */
export interface MatchColumns {
  left: MatchSide[];
  right: MatchSide[];
}

/** « Associer » (T67) reveal: the right pairs and every player's links. */
export interface MatchReveal {
  /** In the quiz's order: each left item with its partner. */
  pairs: MatchPair[];
  /** Per pair: how many players linked it right. */
  found: number[];
  /**
   * Every player, best first (no answer last): `links[pair]` = the pair index of the right item
   * they linked to that pair's left item (-1 = none).
   */
  answers: { nickname: string; avatar: AvatarId; links: number[]; right: number; points: number }[];
}

/** The answer itself, without `pin` / `questionIndex`. */
export type AnswerInput =
  | { choiceIndex: number }
  | { choiceIndexes: number[] }
  | { text: string }
  | { value: number }
  | { order: number[] }
  | { point: PinPoint }
  | { playerId: string }
  | { colors: number[] }
  | { matches: number[] };

/**
 * « Dessine-moi », `player:answer` ack: `found` (the guess is right — recorded, scored), `close`
 * (« Presque ! ») or `wrong` (not recorded: the player can try again).
 */
export type DrawGuess = 'found' | 'close' | 'wrong';

/** « Patate chaude » (T63): the holder's answer — right (the bomb goes on) or wrong. */
export type PotatoAnswerAck = 'pass' | 'wrong';

/**
 * « Liste chrono » (T57), `player:answer` ack: `found` (a new item: `item` = its index in the
 * list and its label), `already` (an item this player had found) or `wrong`.
 */
export interface ListGuessAck {
  result: 'found' | 'already' | 'wrong';
  item?: ListFoundItem;
  /** Items this player found so far. */
  found: number;
}

export interface ListFoundItem {
  index: number;
  text: string;
}

export interface PlayerJoinAck {
  playerId: string;
  sessionToken: string;
  avatar: AvatarId;
  /** Took the place of a disconnected player (started game): the fields below are theirs. */
  reclaimed?: true;
  nickname?: string;
  totalScore?: number;
}

export interface ClientToServerEvents {
  'host:create': (
    p: HostCreatePayload,
    ack: (r: Ack<{ pin: string; hostToken: string }>) => void,
  ) => void;
  'host:start': (p: HostActionPayload, ack: (r: Ack) => void) => void;
  'host:next': (p: HostActionPayload, ack: (r: Ack) => void) => void;
  'host:kick': (p: HostKickPayload, ack: (r: Ack) => void) => void;
  'host:end': (p: HostActionPayload, ack: (r: Ack) => void) => void;
  /** Team mode, LOBBY only: puts a player in another team. */
  'host:moveplayer': (p: HostMovePlayerPayload, ack: (r: Ack) => void) => void;
  /** Team mode, LOBBY only: random balanced teams for every player. */
  'host:shuffle': (p: HostActionPayload, ack: (r: Ack) => void) => void;
  /**
   * Host screen reloaded / reconnected: re-attaches this socket as host, then the server
   * re-sends everything the host screen needs for the current phase.
   */
  'host:rejoin': (p: HostTokenPayload, ack: (r: Ack) => void) => void;
  /**
   * QUESTION_INTRO / ANSWERING (`NOT_ANSWERING` otherwise): pauses the game like a lost
   * connection (`game:state.paused.byHost`), until `host:resume`. No-op when already paused.
   */
  'host:pause': (p: HostActionPayload, ack: (r: Ack) => void) => void;
  /** TV only: the « Télécommande » token (created lazily; `revoke` drops the paired remotes). */
  'host:remote': (p: HostRemotePayload, ack: (r: Ack<{ remoteToken: string }>) => void) => void;
  /**
   * « 📺 Afficher sur la TV » (T47), TV only: hands the host screen over to the `/tv` page that
   * shows `code` (it gets `tv:paired`). `TV_NOT_FOUND` for an unknown code.
   */
  'host:cast': (p: HostCastPayload, ack: (r: Ack) => void) => void;
  /**
   * « 🔁 Enchaîner un quiz » (T48): the quizzes of the user who created the room (own + shared
   * with them + the demo), so a TV that isn't logged in can chain too.
   */
  'host:quizzes': (p: HostActionPayload, ack: (r: Ack<{ quizzes: ChainQuiz[] }>) => void) => void;
  /**
   * PODIUM / ENDED only (`GAME_ALREADY_STARTED` otherwise): the game is saved, then replaced by a
   * new one with the same PIN (TV, remotes and players kept, scores at 0, LOBBY, `round` + 1).
   */
  'host:chain': (p: HostChainPayload, ack: (r: Ack) => void) => void;
  /**
   * « Continuer sans… »: while paused, the missing players become absent for the current
   * question and the game resumes (after the usual 3-2-1 countdown). No-op when not paused.
   */
  'host:resume': (p: HostActionPayload, ack: (r: Ack) => void) => void;

  /**
   * « Télécommande » (T39): pairs this socket as a remote (`UNAUTHORIZED` for a wrong / revoked
   * token), then the server re-sends what the TV gets on `host:rejoin` + `remote:answer`. A remote
   * gets the host events but never counts as the TV (the TV dropping still pauses the game).
   */
  'remote:join': (p: RemoteJoinPayload, ack: (r: Ack) => void) => void;
  /**
   * `/tv` page (T47): waits for a game; ack `{ code }` (the given one when still free). The code
   * lives as long as the socket and is dropped once paired.
   */
  'tv:register': (p: TvRegisterPayload, ack: (r: Ack<{ code: string }>) => void) => void;
  /** Relayed to the TV as `tv:control`. */
  'remote:tv': (p: RemoteTvPayload, ack: (r: Ack) => void) => void;
  /**
   * « Buzzer »: ✅ / ❌ on the answer of the player who has the hand (allowed while paused).
   * Right → REVEAL; wrong → that player can't buzz again, the timer goes on (everyone wrong → all can buzz again).
   * `INVALID_PAYLOAD` when nobody has the hand.
   */
  'host:judge': (p: HostJudgePayload, ack: (r: Ack) => void) => void;
  /**
   * « ✅ Accepter aussi cette réponse » (T44), REVEAL of that question only (`NOT_REVEALING`
   * otherwise): the question is scored again with the extra right answer (points from each
   * player's real answer time, streak, jokers, teams, « Survie »), then `question:reveal`, every
   * `player:result` and `survival:state` are re-sent. `INVALID_PAYLOAD` on a type that doesn't
   * take it (`acceptKind`). Accepting what is already right is a no-op.
   */
  'host:accept': (p: HostAcceptPayload, ack: (r: Ack) => void) => void;

  /**
   * In LOBBY: joins. In a started game: takes the place of the disconnected player with that
   * nickname (`reclaimed: true`, their score / team / avatar / streak; the old session token is
   * revoked), `NICKNAME_TAKEN` if that player is connected, `GAME_ALREADY_STARTED` otherwise.
   */
  'player:join': (p: PlayerJoinPayload, ack: (r: Ack<PlayerJoinAck>) => void) => void;
  'player:rejoin': (
    p: PlayerRejoinPayload,
    ack: (
      r: Ack<{ playerId: string; nickname: string; avatar: AvatarId; totalScore: number }>,
    ) => void,
  ) => void;
  /**
   * Join screen, before joining: the avatars already taken in that game (shown dimmed, still
   * selectable). `GAME_NOT_FOUND` for an unknown PIN.
   */
  'player:avatars': (
    p: PlayerAvatarsPayload,
    ack: (r: Ack<{ taken: AvatarId[]; started: boolean }>) => void,
  ) => void;
  /** Team mode, LOBBY only (else `GAME_ALREADY_STARTED`): picks / switches team. */
  'player:team': (p: PlayerTeamPayload, ack: (r: Ack) => void) => void;
  /** « Dessine-moi »: a guess (`text`); the ack tells whether it is right (`guess`). */
  'player:answer': (
    p: PlayerAnswerPayload,
    ack: (r: Ack<{ guess?: DrawGuess; list?: ListGuessAck; potato?: PotatoAnswerAck }>) => void,
  ) => void;
  /**
   * « Annuler ma réponse » (T43), ANSWERING: the answer is removed, the phone answers again (scored
   * from the new answer's time). `CANCEL_REFUSED` on « Buzzer » / « Dessine-moi » / « Mytho ! »
   * questions, for a copied answer (Copieur), without an answer or after MAX_ANSWER_CANCELS;
   * `GAME_PAUSED`, `NOT_ANSWERING`. Ack: cancels left on this question.
   */
  'player:unanswer': (
    p: PlayerUnanswerPayload,
    ack: (r: Ack<{ cancelsLeft: number }>) => void,
  ) => void;
  /**
   * « Dessine-moi », the drawer during ANSWERING: stroke chunks, relayed to the TV
   * (`draw:strokes`). `GAME_PAUSED` while paused (the canvas freezes), `INVALID_PAYLOAD` for the
   * other players or a drawing over DRAW_MAX_STROKES / DRAW_MAX_POINTS.
   */
  'player:draw': (p: PlayerDrawPayload, ack: (r: Ack) => void) => void;
  /**
   * « Buzzer » question, ANSWERING: takes the hand (first one processed by the server wins),
   * which freezes the timer until the host judges. `BUZZER_TAKEN` (someone has the hand),
   * `ALREADY_ANSWERED` (out after a wrong answer), `FROZEN` (Gel), `GAME_PAUSED`, `NOT_ANSWERING`.
   */
  'player:buzz': (p: PlayerBuzzPayload, ack: (r: Ack) => void) => void;
  /**
   * Games with jokers: plays one joker of the hand on the current question (QUESTION_INTRO /
   * ANSWERING, before answering, not paused, one per question). `JOKER_REFUSED` otherwise (the
   * joker stays in hand). The server then sends `joker:used` to everyone and `joker:state`.
   */
  'player:joker': (p: PlayerJokerPayload, ack: (r: Ack) => void) => void;
  /**
   * « Survie »: a ghost with a haunt in stock gives a living player a Gel / Brouilleur for their
   * next question (any time between the start and the podium, not while paused). `JOKER_REFUSED`
   * otherwise (no haunt, target a ghost / oneself / already haunted that way), `GAME_PAUSED`.
   * The server then sends `joker:used` (`haunt: true`) and `survival:state`.
   */
  'player:haunt': (p: PlayerHauntPayload, ack: (r: Ack) => void) => void;
  /**
   * « Enchères » (T64), bid stage only: the player's bid (replaces the previous one); ack = the
   * bid kept. `NOT_ANSWERING` (the bids are closed), `INVALID_PAYLOAD` (above the player's max),
   * `GAME_PAUSED`.
   */
  'player:bid': (p: PlayerBidPayload, ack: (r: Ack<{ amount: number }>) => void) => void;
}

// ---------- Server → client payloads ----------

/** One line of « 🌙 Classement de la soirée » (T66): the sum of the chained quizzes' scores. */
export interface EveningStanding {
  nickname: string;
  avatar: AvatarId;
  score: number;
  /** Quizzes of the evening this player took part in (0 = joined this quiz's lobby). */
  quizzes: number;
}

export interface GameStatePayload {
  phase: GamePhase;
  mode: GameMode;
  /** -1 in LOBBY. */
  questionIndex: number;
  totalQuestions: number;
  /**
   * « 📱 Sans TV » (T69): every phone gets what the TV would show (`question:show`,
   * `question:reveal`, `leaderboard`, `answer:count`, `lobby:players`…). Absent = a TV.
   */
  screen?: 'phones';
  /** « Sans TV » only: `remote` = the players aren't in the same room (sound on every phone). */
  where?: PlayersWhere;
  /** Title of the quiz being played (T47: lobby, phone lobby, remote header). */
  quizTitle?: string;
  /** T70: the title in English, when the quiz has one. */
  quizTitleEn?: string;
  /** « 🇬🇧 Bilingue FR / EN » (T70): the TV shows French and English. */
  bilingual?: true;
  /**
   * Time left in the current timed phase (QUESTION_INTRO / ANSWERING), in ms. Avoids clock skew.
   * While paused: the frozen value.
   */
  remainingMs?: number;
  /** QUESTION_INTRO only: its whole duration in ms (`introDurationMs`, T42), for a progress bar. */
  introMs?: number;
  /** QUESTION_INTRO / ANSWERING only: the game is paused, the timer frozen (PLAN.md §2). */
  paused?: GamePause;
  /** The game is played with jokers. */
  jokers?: true;
  /** TV theme (T40): the start dialog's choice or the quiz's theme; absent = `classic`. */
  theme?: QuizTheme;
  /**
   * « 🔁 Enchaîner un quiz » (T48): number of the game in this room (absent = 1). Changes when the
   * host chains a new quiz: clients start over from an empty state.
   */
  round?: number;
  /**
   * « 🌙 Classement de la soirée » (T66): from the 2nd chained quiz on, in LOBBY (the quizzes before
   * this one) and at PODIUM / ENDED (this one included). Every player of the room, best first.
   */
  evening?: EveningStanding[];
  /** « 🧪 Tester » (T66): a test game, not saved. */
  test?: true;
  /** T68: the quiz's background picture (TV, phones' waiting screens); absent = the theme's. */
  background?: string;
  /**
   * « Buzzer » question, ANSWERING: who has the hand (the timer is then frozen, `remainingMs` =
   * frozen value) and who answered wrong and can't buzz right now (emptied when everyone has).
   */
  buzzer?: BuzzerStatus;
  /**
   * « Dessine-moi » question (QUESTION_INTRO / ANSWERING): who draws and who already found the
   * word, in order (never what they typed).
   */
  draw?: DrawStatus;
  /** « Liste chrono » question during ANSWERING: how many items each player found so far. */
  list?: ListStatus;
  /**
   * « Paris sur les réponses » (T61) during ANSWERING: the stage, and in the guess stage who has
   * guessed already (never the numbers).
   */
  wager?: WagerStatus;
  /**
   * « Patate chaude » (T63) during ANSWERING: who holds the bomb (the TV and every phone). No
   * `remainingMs` then: the fuse length is secret.
   */
  potato?: PotatoStatus;
  /**
   * « Enchères » (T64), QUESTION_INTRO / ANSWERING of a question with bids: the stage (`bid`:
   * the question isn't shown yet), the topic, who has bid (never the amounts).
   */
  auction?: AuctionStatus;
}

/** « Enchères » (T64), `game:state.auction`. */
export interface AuctionStatus {
  stage: 'bid' | 'play';
  /** The topic given by the quiz (absent: show the question type). */
  topic?: string;
  questionType: QuestionType;
  /** Players with a bid above 0, in the order they bid. */
  bidders: LobbyMember[];
}

/**
 * « Enchères » (T64), `auction:bid` to each player at the start of the bid stage (and in the
 * rejoin resync): their highest possible bid and their bid so far.
 */
export interface AuctionBidPayload {
  index: number;
  max: number;
  amount: number;
}

/** « Enchères » (T64): one player's bid at the reveal. */
export interface AuctionBid extends LobbyMember {
  amount: number;
  correct: boolean;
  /** What it did to the score: + bid, − bid (less when the total would go below 0), 0. */
  delta: number;
}

/**
 * « Patate chaude » (T63), `game:state.potato`: the holder (absent: nobody — a game alone), who
 * passed it to them, the round's time so far (pauses excluded: the TV speeds its ticking up) and
 * the passes so far. Never the fuse.
 */
export interface PotatoStatus {
  holder?: LobbyMember;
  from?: LobbyMember;
  elapsedMs: number;
  passes: number;
}

/**
 * « Patate chaude » on the TV (`question:show.potato`, re-sent at each pass / wrong answer): the
 * holder and their sub-question with its choices — never the right one. `lockMs`: the holder just
 * answered wrong and waits that long. `fuseMinSec`: the shortest fuse (the ticking reaches its
 * fastest pace there).
 */
export interface PotatoShow {
  holder?: LobbyMember;
  sub?: PotatoSub;
  lockMs?: number;
  fuseMinSec: number;
}

/**
 * « Patate chaude » on a phone: who holds the bomb; `sub` (+ `lockMs` after a wrong answer) for the
 * holder's phone only — the others never get the sub-question. `passes` = this player's passes.
 * The holder answers with `player:answer { choiceIndex }` (ack `potato: 'pass' | 'wrong'`).
 */
export interface PotatoPrompt {
  holder?: LobbyMember;
  from?: LobbyMember;
  sub?: PotatoSub;
  lockMs?: number;
  passes: number;
}

/**
 * « Patate chaude » reveal (and report): who held the bomb when it went off (absent: a game
 * alone), every player's passes and points (loser first, then most passes), how many
 * sub-questions were asked and the last one with its answer.
 */
export interface PotatoReveal {
  loser?: LobbyMember;
  players: (LobbyMember & { passes: number; points: number })[];
  asked: number;
  last?: { text: string; answer: string };
}

/** « Paris sur les réponses » (T61): stage + who guessed (`game:state.wager`). */
export interface WagerStatus {
  stage: 'guess' | 'bet';
  guessed: LobbyMember[];
}

/**
 * « Paris sur les réponses »: a bet slot — `value` = a guess (several players may share it), `null`
 * = the first slot « Plus petit que tout ». Slots are sorted ascending, « Plus petit que tout » first.
 */
export interface WagerSlot {
  value: number | null;
  authors: LobbyMember[];
}

/** « Paris sur les réponses » on the TV: the guess stage, then the slots to bet on (with authors). */
export type WagerShow =
  { stage: 'guess'; unit?: string } | { stage: 'bet'; unit?: string; slots: WagerSlot[] };

/**
 * « Paris sur les réponses » on a phone: guess (its current guess, after a reload), then bet on a
 * slot (numbers only; `own` = the slot of its own guess). Never the right answer.
 */
export type WagerPrompt =
  | { stage: 'guess'; unit?: string; guess?: number }
  | { stage: 'bet'; unit?: string; slots: (number | null)[]; own?: number };

/**
 * « Paris sur les réponses » reveal: the right answer, every slot with its authors and who bet on
 * it, the winning slot, what a winning bet earned and what its authors earned.
 */
export interface WagerReveal {
  correct: number;
  unit?: string;
  slots: (WagerSlot & { bettors: LobbyMember[] })[];
  winning: number;
  betPoints: number;
  authorPoints: number;
}

/**
 * « Sur la même longueur d'onde » (T62) on the TV: the scale and the psychic, then (stage
 * `guess`, `timeLimitSec` = guessing time) the clue — never the target before the reveal. Stage
 * `clue` has `timeLimitSec` = `clueTimeSec`.
 */
export type WavelengthShow =
  | { stage: 'clue'; psychic?: LobbyMember; spectrum: WavelengthSpectrum }
  | { stage: 'guess'; psychic?: LobbyMember; spectrum: WavelengthSpectrum; clue: string };

/**
 * « Sur la même longueur d'onde » on a phone: the scale and the psychic; `target` (0–100) for the
 * psychic's phone only. Stage `clue`: the psychic types the clue (`player:answer { text }`, ≤
 * `maxLength`, final); stage `guess`: the others move a needle (`player:answer { value }` 0–100).
 */
export type WavelengthPrompt =
  | {
      stage: 'clue';
      psychic?: LobbyMember;
      spectrum: WavelengthSpectrum;
      maxLength: number;
      target?: number;
    }
  | {
      stage: 'guess';
      psychic?: LobbyMember;
      spectrum: WavelengthSpectrum;
      clue: string;
      target?: number;
    };

/**
 * « Sur la même longueur d'onde » reveal (and report): the scale, the target, the clue (null: the
 * psychic gave none, nobody scored), every needle (closest first) and the psychic's points.
 */
export interface WavelengthReveal {
  spectrum: WavelengthSpectrum;
  target: number;
  clue: string | null;
  psychic?: LobbyMember;
  needles: (LobbyMember & { value: number; points: number })[];
  psychicPoints: number;
}

/**
 * « Liste chrono » (T57), live on the TV: per item of the list (quiz order), how many players
 * found it — never its text —, and per player how many items they found.
 */
export interface ListStatus {
  items: number[];
  players: (LobbyMember & { found: number })[];
}

export interface DrawStatus {
  /** Absent only when nobody could draw (no player left). */
  drawer?: LobbyMember;
  found: LobbyMember[];
}

export interface BuzzerStatus {
  holder?: LobbyMember;
  wrong: LobbyMember[];
}

/** « Survie », one player: hearts left (0 = 👻 ghost), haunts in stock. */
export interface SurvivalPlayer extends LobbyMember {
  hearts: number;
  /** Question index where the player lost their last heart (absent while alive). */
  eliminatedAt?: number;
  /** Question index where the player last lost a heart (absent if never). */
  lastLoss?: number;
  /** Ghost: haunts earned by correct answers and not used yet. */
  haunts?: number;
}

/**
 * « Survie », to everyone: hearts of every player (lobby included), re-sent after each reveal,
 * haunt, join, kick and in the rejoin resyncs.
 */
export interface SurvivalStatePayload {
  /** Hearts each player started with. */
  hearts: number;
  players: SurvivalPlayer[];
  /** Only one player (or nobody) is left alive: the next `host:next` after LEADERBOARD = PODIUM. */
  finished?: true;
}

export interface GamePause {
  /** Players who still have to answer and are offline (empty while resuming). */
  waitingFor: LobbyMember[];
  /** The host screen lost its connection. */
  hostMissing: boolean;
  /** How long the game has been paused, in ms. */
  sinceMs: number;
  /** « ⏸ Pause » pressed by the host (TV or remote): lasts until `host:resume`. */
  byHost?: true;
}

/**
 * « Télécommande » only (never the TV nor the phones), at each QUESTION_INTRO and in its resync:
 * the right answer of the current question, to read out discreetly.
 */
export interface RemoteAnswerPayload {
  index: number;
  /** `answerText` (« Dessine-moi »: the word drawn); [] for the types without a right answer. */
  answer: string[];
  /** PIN (and « Qu'est-ce qui a disparu ? », on « avant »): the picture and its zone. */
  pin?: { imageUrl: string; zone: PinZone };
  explanation?: string;
}

/** To the TV: how many remotes are paired and connected right now. */
export interface RemoteStatusPayload {
  remotes: number;
}

/** To the TV: a control pressed on the remote. */
export interface TvControlPayload {
  action: TvAction;
}

/** Everyone is back (or the host continued without them): resumes in `inMs` (3-2-1). */
export interface GameResumingPayload {
  inMs: number;
}

export interface LobbyPlayersPayload {
  /**
   * `teamId`: team mode, once the player has a team. `offline`: the player's phone lost the
   * connection (re-sent when it drops / comes back).
   */
  players: (LobbyMember & { teamId?: TeamId; offline?: true })[];
}

/**
 * Team mode only, to everyone: the teams and their members. In LOBBY every team of the game is
 * listed (empty ones too); from the start on, only the teams in play (those that had players).
 */
export interface LobbyTeamsPayload {
  teams: { id: TeamId; name: string; members: LobbyMember[] }[];
}

/** What a phone needs to draw a slider: never the correct value nor the margin. */
/** ORDER reveal (T50): one player's list. */
export interface OrderAnswer {
  nickname: string;
  avatar: AvatarId;
  /** Item indexes in the right-order list, as the player placed them; [] = no answer. */
  order: number[];
  /** Items in the right place. */
  placed: number;
  /** Points of this question (before streak bonus and jokers). */
  points: number;
}

export type SliderPrompt = Pick<SliderSettings, 'min' | 'max' | 'step' | 'unit'> & {
  /**
   * `question:prompt` only (T49): where the phone slider starts — random, on a step, always at
   * least `margin + 10 %` of the range away from the right answer. Never on the TV.
   */
  start?: number;
};

/**
 * « Mytho ! » on the TV: writing the lies, then voting among `options` (lies + the real answer,
 * shuffled — which one is true is only told at the reveal).
 */
export type BluffShow = { stage: 'write' } | { stage: 'vote'; options: string[] };

/**
 * « Mytho ! » on a phone. `write`: type a lie (`lie` = the one already sent, after a rejoin).
 * `vote`: tap one of `options` (same order as on the TV), never `own` (this player's lie).
 */
export type BluffPrompt =
  | { stage: 'write'; maxLength: number; lie?: string }
  | { stage: 'vote'; options: string[]; own?: number };

/** « Mytho ! » reveal: every answer offered, who wrote it and who voted for it. */
export interface BluffOption {
  text: string;
  truth: boolean;
  /** Players who wrote this lie (merged when they typed the same thing); empty for the truth. */
  authors: LobbyMember[];
  voters: LobbyMember[];
}

/** To the host only: full question (but not the answer, revealed by `question:reveal`). */
export interface QuestionShowPayload {
  index: number;
  type: QuestionType;
  text: string;
  imageUrl?: string;
  /** Choice texts (MCQ, TRUE_FALSE, POLL); empty for TYPE_ANSWER / SLIDER. */
  choices: string[];
  timeLimitSec: number;
  /** SLIDER: the range shown during the question. */
  slider?: SliderPrompt;
  /** MCQ with 2+ right choices: « Plusieurs réponses possibles » (like the phones' prompt). */
  multiple?: true;
  /** Sound clip played by the host screen (never sent to the phones). */
  audio?: QuestionAudio;
  /** Play `audio` at REVEAL instead of during ANSWERING. */
  audioOnReveal?: true;
  /** Picture reveal effect (only with `imageUrl`; absent = none). */
  imageEffect?: Exclude<ImageEffect, 'none'>;
  /** BLUFF: current stage (re-sent when the vote starts). */
  bluff?: BluffShow;
  /** ORDER: the items, shuffled (never in the right order), as shown on the phones. */
  items?: string[];
  /** WHO_OF_US: the players one can vote for (everyone in the game). */
  candidates?: LobbyMember[];
  /**
   * « Buzzer »: the question is played with the buzzer (`choices` then empty). `answer` = the
   * right answer in words, for the host to judge (`buzzerAnswer`; the TV hides it until asked).
   */
  buzzer?: { answer: string[] };
  /** DRAW: who draws, and the word as blanks (`wordHint`) — never the word itself. */
  draw?: { drawer?: LobbyMember; hint: string };
  /** « Liste chrono »: the number of items to find (never the items). */
  list?: { total: number };
  /**
   * « Couleurs perdues » (T58): the board; its `colors` (hex per zone, T65) only while memorizing
   * (stage `memo`, `timeLimitSec` = `memoSec`); in stage `answer` the board without its colors
   * (the blank picture when there is one) and the offered `palette` (T65).
   */
  colors?: {
    stage: 'memo' | 'answer';
    board: ColorBoard;
    colors?: string[];
    palette?: OfferedColor[];
  };
  /**
   * « Qu'est-ce qui a disparu ? » (T59): `imageUrl` is the picture « avant » (stage `memo`,
   * `timeLimitSec` = `memoSec`); stage `answer` adds the picture « après » (`missingImageUrl`).
   */
  missing?: { stage: 'memo' } | { stage: 'answer'; missingImageUrl: string };
  /**
   * « Paris sur les réponses » (T61): guess stage, then bet stage (`timeLimitSec` = `betTimeSec`)
   * with the slots — never the right answer.
   */
  wager?: WagerShow;
  /** « Sur la même longueur d'onde » (T62): the scale, the psychic, then the clue. */
  wavelength?: WavelengthShow;
  /** « Patate chaude » (T63): the holder and their sub-question (never the right choice). */
  potato?: PotatoShow;
  /** « Associer » (T67): both columns, shuffled (the same on the TV and every phone). */
  match?: MatchColumns;
  /** « Enchères » (T64): the question had bids (sent once the bid stage is over). */
  auction?: { topic?: string };
  /** T70: the English texts of the question (sent whenever the quiz has some). */
  en?: QuestionShowEn;
}

/** T70: the English version of a `question:show` (each missing field = the French one). */
export type QuestionShowEn = Pick<QuestionShowPayload, 'text' | 'choices'> &
  Partial<Pick<QuestionShowPayload, 'items' | 'slider' | 'buzzer' | 'match' | 'wager' | 'auction'>>;

/**
 * « Dessine-moi » on a phone: `word` for the drawer only (the others get the blanks), `maxLength`
 * of a guess.
 */
export interface DrawPrompt {
  drawer?: LobbyMember;
  word?: string;
  hint: string;
  maxLength: number;
}

/**
 * « Dessine-moi », to the host room (live) and to the drawer's phone (on rejoin): new stroke
 * chunks of question `index` (`mergeStrokes`); `clear` = start from an empty drawing (also used
 * to re-send the whole drawing).
 */
export interface DrawStrokesPayload {
  index: number;
  clear?: true;
  strokes: DrawStroke[];
}

/** To players only: never contains the question text or the correct answer. */
export interface QuestionPromptPayload {
  index: number;
  type: QuestionType;
  timeLimitSec: number;
  /** Choice types (MCQ, TRUE_FALSE, POLL): number of shape buttons. */
  choiceCount?: number;
  /**
   * MCQ with 2+ right choices (« select all », `isMultipleAnswer`): the shapes are toggles and the
   * answer is sent with « Valider » as `choiceIndexes` — never which ones nor how many are right.
   */
  multiple?: true;
  /** SLIDER: range of the slider. */
  slider?: SliderPrompt;
  /** TYPE_ANSWER / WORD_CLOUD: max length of the typed answer. */
  maxLength?: number;
  /** ORDER: the items to put in order, shuffled (same order as on the TV, never the answer). */
  items?: string[];
  /** PIN: the picture to tap (the only type whose phones get the picture; never the zone). */
  imageUrl?: string;
  /** WHO_OF_US: the players one can vote for (everyone in the game, oneself included). */
  candidates?: LobbyMember[];
  /** BLUFF: writing or voting (a new prompt, with `timeLimitSec` = vote time, starts the vote). */
  bluff?: BluffPrompt;
  /** « Buzzer »: one BUZZ button instead of the answer screen (no other field of the type). */
  buzzer?: true;
  /** DRAW: the canvas + the word (drawer), or the guess field (the others). */
  draw?: DrawPrompt;
  /** « Liste chrono »: the number of items, the max length and what this player found already. */
  list?: { total: number; maxLength: number; found: ListFoundItem[] };
  /**
   * « Couleurs perdues » (T58): nothing of the board while memorizing (`memo`, `timeLimitSec` =
   * `memoSec`), then the board without its colors — the zones' places, never their colors — and
   * the colors to pick from (T65: only the board's colors, sorted by hue; answers are indexes in
   * this `palette`).
   */
  colors?: { stage: 'memo' } | { stage: 'answer'; board: ColorBoard; palette: OfferedColor[] };
  /**
   * « Qu'est-ce qui a disparu ? » (T59): nothing of the picture while memorizing (`memo`,
   * `timeLimitSec` = `memoSec`), then `imageUrl` = the picture « après » only (never « avant »
   * nor the zone).
   */
  missing?: { stage: 'memo' | 'answer' };
  /**
   * « Paris sur les réponses » (T61): type a number (`player:answer { value }`, can be changed until
   * the stage ends), then bet on a slot (`{ choiceIndex }`, final; `timeLimitSec` = `betTimeSec`).
   */
  wager?: WagerPrompt;
  /** « Sur la même longueur d'onde » (T62): clue (psychic) or needle (the others). */
  wavelength?: WavelengthPrompt;
  /** « Patate chaude » (T63): the holder; the sub-question for the holder's phone only. */
  potato?: PotatoPrompt;
  /** « Associer » (T67): both columns as on the TV — never which goes with which. */
  match?: MatchColumns;
  /** T70: the English texts the phone may show (ORDER items, « Associer » columns, unit). */
  en?: Partial<Pick<QuestionPromptPayload, 'items' | 'match' | 'slider'>>;
}

export interface AnswerCountPayload {
  answered: number;
  total: number;
}

/** TYPE_ANSWER reveal: one group of typed answers (grouped after normalization). */
export interface TypedAnswerGroup {
  /** How the first player of the group typed it. */
  text: string;
  count: number;
  correct: boolean;
  /** Made right by the host (« ✅ Réponse acceptée », T44). */
  accepted?: true;
}

/** Type-specific part of a reveal, also saved in the game report (`QuestionResult.details`). */
export interface RevealDetails {
  /** TYPE_ANSWER: the accepted answers. */
  acceptedAnswers?: string[];
  /** TYPE_ANSWER: the most typed answers (top 6), most frequent first. */
  topAnswers?: TypedAnswerGroup[];
  /** SLIDER: the settings, correct value and margin included. */
  slider?: SliderSettings;
  /** SLIDER: every guess. */
  guesses?: number[];
  /** SLIDER: who made each guess (same order as `guesses`; absent in older reports). */
  guessers?: { nickname: string; avatar: AvatarId }[];
  /**
   * SLIDER: the guess closest to the correct value (fastest one on a tie). `avatar` is absent in
   * games saved before avatars existed.
   */
  closest?: { nickname: string; value: number; avatar?: AvatarId };
  /** ORDER: the items in the right order, and per position how many players got it right. */
  order?: {
    items: string[];
    placed: number[];
    /** T50: every player's list, best first, players without an answer last (absent before T50). */
    answers?: OrderAnswer[];
  };
  /** PIN: the picture, the correct zone and every player's pin (earliest first). */
  pin?: { imageUrl: string; zone: PinZone; pins: PinMark[] };
  /** WHO_OF_US: the players who got votes, most voted first (ties: by nickname). */
  votes?: VoteCount[];
  /** WHO_OF_US: the voters of the most voted player(s) got WHO_OF_US_MAJORITY_BONUS. */
  majorityBonus?: true;
  /** WORD_CLOUD: the words typed (grouped after normalization), most frequent first (top 40). */
  words?: { text: string; count: number }[];
  /**
   * BLUFF: the real answer and every option, in the order they will be revealed (the lies that
   * fooled the fewest players first, the truth last).
   */
  bluff?: { truth: string; options: BluffOption[] };
  /** « Buzzer »: the right answer, who found it (absent: nobody) and who answered wrong, in order. */
  buzzer?: BuzzerReveal;
  /** DRAW: the word, the drawer, the whole drawing (vector) and who found it, fastest first. */
  draw?: DrawReveal;
  /** « Liste chrono »: every item and who found it, then every player's count (most first). */
  list?: ListReveal;
  /** « Couleurs perdues »: the colored board, per zone how many got it, every player's board. */
  colors?: ColorsReveal;
  /** « Qu'est-ce qui a disparu ? »: both pictures, the zone (on « avant ») and every pin. */
  missing?: { imageUrl: string; missingImageUrl: string; zone: PinZone; pins: PinMark[] };
  /** « Pas évident ! »: right answers given (rarest first), wrong ones, items nobody gave. */
  pointless?: PointlessReveal;
  /** « Paris sur les réponses » (T61): the answer, the slots, the winning one, the points. */
  wager?: WagerReveal;
  /** « Sur la même longueur d'onde » (T62): target, clue, every needle. */
  wavelength?: WavelengthReveal;
  /** « Patate chaude » (T63): the loser, everyone's passes and points. */
  potato?: PotatoReveal;
  /** « Associer » (T67). */
  match?: MatchReveal;
  /** « Enchères » (T64): every bid above 0, biggest first. */
  auction?: { bids: AuctionBid[] };
  /** « Select all » MCQ: how many players ticked exactly the right choices. */
  multiple?: { allFound: number };
  /** Answers the host accepted at the reveal (T44; `correctIndexes` already includes the choices). */
  accepted?: AcceptedAnswers;
}

export interface ColorsReveal {
  /** Everything: the colored picture and the blank one. */
  board: ColorBoard;
  /** The right color of each zone (`#rrggbb`, T65; palette indexes in reports saved before). */
  colors: string[];
  /** Per zone, how many players put the right color. */
  zones: number[];
  /** Every player, best first, no answer last (`colors` null). */
  answers: {
    nickname: string;
    avatar: AvatarId;
    /** The color put on each zone (null = none). */
    colors: (string | null)[] | null;
    right: number;
    points: number;
  }[];
}

/**
 * « Pas évident ! » (T60) reveal: every right answer given (one per item, `players` = who gave
 * it, `points` each), rarest first; the wrong answers (grouped after normalization, as the first
 * player typed them); up to `POINTLESS_MISSED_SHOWN` items nobody gave (`missedCount` = all of them).
 */
export interface PointlessReveal {
  answers: { text: string; players: LobbyMember[]; points: number; accepted?: true }[];
  wrong: { text: string; players: LobbyMember[] }[];
  missed: string[];
  missedCount: number;
}

export interface ListReveal {
  items: { text: string; finders: LobbyMember[] }[];
  players: (LobbyMember & { found: number })[];
}

export interface DrawReveal {
  word: string;
  drawer?: LobbyMember;
  strokes: DrawStroke[];
  /** `ms` = time taken to find (pauses excluded). */
  found: (LobbyMember & { ms: number })[];
}

export interface BuzzerReveal {
  answer: string[];
  winner?: LobbyMember;
  wrong: LobbyMember[];
}

export interface PinMark extends PinPoint {
  nickname: string;
  avatar: AvatarId;
  /** Inside the zone. */
  correct: boolean;
}

export interface VoteCount {
  nickname: string;
  avatar: AvatarId;
  count: number;
}

/**
 * Voleur (T51): one wheel spun at the reveal. `candidates` = every player of the game (the
 * thief included), `drawn` = where it landed; `points` moved from `drawn` to `thief` (lost when
 * `drawn` is the thief, 0 when `blocked` by a Bouclier).
 */
export interface ThiefWheel {
  thief: LobbyMember;
  candidates: LobbyMember[];
  drawn: LobbyMember;
  points: number;
  blocked?: true;
}

/** T70: the English texts of a `question:reveal` (each missing one = the French). */
export interface RevealEn {
  explanation?: string;
  /** TYPE_ANSWER: the accepted answers, English first. */
  acceptedAnswers?: string[];
  /** ORDER: the items in the right order. */
  items?: string[];
  /** BLUFF: the true answer. */
  truth?: string;
}

export interface QuestionRevealPayload extends RevealDetails {
  type: QuestionType;
  /** Voleur wheels of this question, in the order played (T51); absent when nobody played it. */
  wheels?: ThiefWheel[];
  /** Correct choice indexes (empty for POLL, TYPE_ANSWER and SLIDER). */
  correctIndexes: number[];
  /**
   * Number of players who picked each choice index (empty for TYPE_ANSWER / SLIDER). « Select
   * all »: every ticked choice counts (a player can be in several bars).
   */
  distribution: number[];
  /** « 💡 Le saviez-vous ? »: the question's explanation (never sent before the reveal). */
  explanation?: string;
  /** T70: the English texts of the reveal, when the question has some. */
  en?: RevealEn;
  /** SLIDER: same as `slider.correct` / `slider.margin` (the accepted margin, T44). */
  correct?: number;
  margin?: number;
  /**
   * TYPE_ANSWER / « Pas évident ! »: every group of typed answers (not only the top 6), for the
   * host to accept one.
   */
  typedAnswers?: TypedAnswerGroup[];
}

export interface PlayerResultPayload {
  correct: boolean;
  /** Includes `streakBonus`. */
  pointsEarned: number;
  /** Consecutive correct answers including this one; 0 if wrong / no answer. */
  streak: number;
  /** Streak bonus already included in `pointsEarned` (PLAN.md §3). */
  streakBonus: number;
  totalScore: number;
  rank: number;
  /** Team mode: the player's team after this question (score = sum of averages, PLAN.md §3). */
  team?: { id: TeamId; score: number; rank: number };
  /**
   * POLL, WHO_OF_US, WORD_CLOUD: no right or wrong (`correct` false, streak unchanged; 0 points
   * except the WHO_OF_US majority bonus).
   */
  poll?: true;
  /** SLIDER: the player's guess (absent without an answer) and the correct value. */
  yourValue?: number;
  correctValue?: number;
  /**
   * Games with jokers: what jokers did to this player on this question (included in
   * `pointsEarned`, which can then be negative: Double ou rien lost, Voleur victim).
   */
  jokers?: JokerResult[];
  /**
   * ORDER: how many items the player put in the right place (absent without an answer). Partial
   * points: `pointsEarned` can be > 0 with `correct` false.
   */
  placed?: { correct: number; total: number };
  /**
   * « Survie »: hearts left after this question, whether one was lost, `eliminated` = the last
   * one was lost just now (the player is now a ghost), `hauntEarned` = a ghost's correct answer.
   */
  survival?: {
    hearts: number;
    lostHeart: boolean;
    eliminated?: true;
    ghost?: true;
    hauntEarned?: true;
  };
  /** WHO_OF_US: votes the player got, and whether they voted for the most voted player. */
  votesReceived?: number;
  withMajority?: boolean;
  /**
   * BLUFF: `found` the truth; the players `fooled` by your lie and the points they earned you
   * (included in `pointsEarned`); `fellFor` = authors of the lie you voted for.
   */
  bluff?: {
    truth: string;
    found: boolean;
    lie?: string;
    fooled: LobbyMember[];
    fooledPoints: number;
    fellFor?: LobbyMember[];
  };
  /**
   * « Buzzer »: the right answer, `won` (this player found it), `wrong` (buzzed and answered
   * wrong), `winner` (whoever found it, absent: nobody).
   */
  buzzer?: { answer: string[]; won: boolean; wrong: boolean; winner?: LobbyMember };
  /**
   * DRAW: the word; `drew` = this player was the drawer (streak unchanged; `pointsEarned` =
   * `drawerShare`: basePoints × share of the guessers who found it); `finders` = players who found it.
   */
  draw?: { word: string; drawer?: LobbyMember; drew: boolean; found: boolean; finders: number };
  /** « Liste chrono »: how many items this player found, out of how many, and the ones missed. */
  list?: { found: number; total: number; missed: string[] };
  /**
   * « Couleurs perdues »: zones right out of how many, the right colors and the player's (hex,
   * T65), and the whole board (T65: the colored picture, now that it can be seen).
   */
  colors?: {
    right: number;
    total: number;
    colors: string[];
    yours?: (string | null)[];
    board?: ColorBoard;
  };
  /**
   * « Pas évident ! »: what the player answered (the item's label when right), how many players
   * gave that same right answer (themselves included, 0 when wrong / none) — 1 = « 💎 Pas évident ! ».
   */
  pointless?: { yours?: string; sharedBy: number };
  /**
   * « Paris sur les réponses » (T61): the right answer, the player's guess and bet (slot value,
   * `null` = « Plus petit que tout »; absent without one), the winning slot's value, `won` = the bet
   * was right, `author` = their guess was the winning one (+ `authorPoints`).
   */
  wager?: {
    correct: number;
    unit?: string;
    guess?: number;
    bet?: number | null;
    winning: number | null;
    won: boolean;
    author: boolean;
    authorPoints: number;
  };
  /**
   * « Sur la même longueur d'onde » (T62): the scale, the target, the clue (null: none given);
   * `psychic` = this player gave the clue (streak unchanged; `pointsEarned` = the average of the
   * guessers' points); `yours` = the needle (absent without one).
   */
  wavelength?: {
    spectrum: WavelengthSpectrum;
    target: number;
    clue: string | null;
    psychic: boolean;
    psychicName?: string;
    yours?: number;
  };
  /**
   * « Patate chaude » (T63): `exploded` = the bomb went off in this player's hands (0 points);
   * `loser` = who held it (absent: nobody, a game alone); the passes and what they earned;
   * `survivorPoints` = the share for not holding it at the end (0 for the loser).
   */
  /**
   * « Associer » (T67): pairs linked right; `yours` = the player's links in pair indexes (like the
   * reveal); `board` (in the shown order, for the phone's board): `yours[left]` = the shown right
   * item the player plugged (-1), `right[left]` = the shown right item that was its partner.
   */
  match?: {
    right: number;
    total: number;
    yours?: number[];
    board?: { yours: number[]; right: number[] };
  };
  potato?: {
    exploded: boolean;
    loser?: LobbyMember;
    passes: number;
    passPoints: number;
    survivorPoints: number;
  };
  /**
   * « Select all » MCQ: the right choices (« Il fallait cocher : … ») and the player's ticks
   * (absent without an answer).
   */
  multiple?: { correctIndexes: number[]; yours?: number[] };
  /** « 💡 Le saviez-vous ? »: the question's explanation. */
  explanation?: string;
  /** T70: the explanation in English. */
  explanationEn?: string;
  /** The answer was refused, then accepted by the host (T44): « ✅ Réponse acceptée … ». */
  accepted?: true;
  /** « Enchères » (T64): the player's bid and what it did to the score (+ bid / − bid / 0). */
  auction?: { bid: number; delta: number };
}

/** What a joker does to one phone's controls on the current question (that phone only). */
export interface JokerEffects {
  /** 50/50, choice questions: choice indexes to hide (wrong ones only). */
  hiddenChoices?: number[];
  /** 50/50, SLIDER: a narrower range that contains the answer. */
  sliderRange?: { min: number; max: number };
  /** 50/50, TYPE_ANSWER: first letter of the expected answer. */
  firstLetter?: string;
  /**
   * Gel: answers refused until `ms` of ANSWERING have elapsed (pauses excluded) — 5 s when played
   * before ANSWERING, elapsed time + 5 s when it lands during ANSWERING (T42).
   */
  frozen?: { ms: number; by: LobbyMember };
  /**
   * Brouilleur (MCQ only): the shape buttons move all over the phone screen. `choices` (shuffled,
   * with the texts) is kept for older phones; the current phone only uses the indexes.
   */
  scrambled?: { by: LobbyMember; choices: { index: number; text: string }[] };
  /** Copieur: the target answered, so did you (copied answer, not shown). */
  copied?: true;
  /** 50/50, « Couleurs perdues » (T58): zones already colored right on this phone. */
  colorHints?: { zone: number; color: string }[];
}

/** To each player of a game with jokers: their hand and what jokers do to them right now. */
export interface PlayerJokersPayload {
  /** Question these effects / `played` refer to (-1 in LOBBY). */
  questionIndex: number;
  /** Its type, so the phone greys out the jokers it doesn't take (`jokerAvailability`). */
  questionType?: QuestionType;
  /** The question is a « Buzzer » one: no joker (`jokerAvailability(type, true)`). */
  buzzer?: true;
  hand: JokerType[];
  /** Joker played on `questionIndex`, with its target (Copieur, Gel, Brouilleur, Voleur). */
  played?: { joker: JokerType; target?: LobbyMember };
  /** A Bouclier is armed: it blocks the next attack aimed at this player. */
  shield?: true;
  /** The other players (possible targets), with their team in team mode. */
  others: (LobbyMember & { teamId?: TeamId })[];
  /** Ids of the players already attacked on this question (one attack per target). */
  attacked: string[];
  /**
   * Ids of the players who already answered this question (T42: Gel / Brouilleur can't target
   * them; re-sent on each answer). This player answered: their own id is in it.
   */
  answered?: string[];
  effects: JokerEffects;
}

/** To everyone (big announcement on the TV): someone played a joker. */
export interface JokerUsedPayload {
  questionIndex: number;
  joker: JokerType;
  by: LobbyMember;
  /** Gel, Brouilleur, Voleur (never Copieur: whom you copy stays secret). */
  target?: LobbyMember;
  /** The target's Bouclier blocked this attack. */
  blocked?: true;
  /** « Survie »: a ghost's free Gel / Brouilleur (not taken from a hand). */
  haunt?: true;
}

/** What jokers changed for one player at the reveal (`player:result.jokers`). */
export type JokerResult =
  | { kind: 'double'; points: number } // right answer, `points` = extra points (×2)
  | { kind: 'doubleLost'; points: number } // wrong / no answer, `points` = points lost (≤ 500)
  | { kind: 'shieldSaved' } // wrong answer, the streak was kept
  | { kind: 'stole'; points: number; player: LobbyMember }
  | { kind: 'stolen'; points: number; player: LobbyMember }
  // Voleur wheel (T51): the thief drawn by their own wheel lost `points`.
  | { kind: 'selfRobbed'; points: number }
  // Voleur wheel (T51): the drawn `player` had a Bouclier (nothing stolen).
  | { kind: 'stealBlocked'; player: LobbyMember }
  // Voleur wheel (T51): your Bouclier protected you from `player`'s wheel.
  | { kind: 'wheelShielded'; player: LobbyMember }
  | { kind: 'copied'; player: LobbyMember }
  | { kind: 'copyMissed'; player: LobbyMember }
  | { kind: 'hourglass'; points: number } // extra points thanks to the Sablier
  | { kind: 'earned'; joker: JokerType }; // new joker for a streak of 4, 8, 12…

export interface ServerToClientEvents {
  'game:state': (p: GameStatePayload) => void; // all
  'game:resuming': (p: GameResumingPayload) => void; // all
  'lobby:players': (p: LobbyPlayersPayload) => void; // host
  'lobby:teams': (p: LobbyTeamsPayload) => void; // all (team mode)
  'question:show': (p: QuestionShowPayload) => void; // host
  'question:prompt': (p: QuestionPromptPayload) => void; // players
  'answer:count': (p: AnswerCountPayload) => void; // host
  'question:reveal': (p: QuestionRevealPayload) => void; // host
  'player:result': (p: PlayerResultPayload) => void; // each player
  leaderboard: (p: StandingsPayload) => void; // host
  podium: (p: StandingsPayload) => void; // all
  'player:kicked': (p: Record<string, never>) => void; // that player
  'joker:state': (p: PlayerJokersPayload) => void; // each player (games with jokers)
  'joker:used': (p: JokerUsedPayload) => void; // all (games with jokers, « Survie » haunts)
  'survival:state': (p: SurvivalStatePayload) => void; // all (« Survie »)
  'draw:strokes': (p: DrawStrokesPayload) => void; // host (+ the drawer on rejoin)
  'remote:answer': (p: RemoteAnswerPayload) => void; // remotes only
  'remote:revoked': (p: Record<string, never>) => void; // remotes only (then dropped)
  'remote:status': (p: RemoteStatusPayload) => void; // host room
  'tv:control': (p: TvControlPayload) => void; // the TV sockets only
  'tv:paired': (p: { pin: string; hostToken: string }) => void; // that `/tv` page (T47)
  'auction:bid': (p: AuctionBidPayload) => void; // each player (« Enchères », T64)
  error: (p: ErrorPayload) => void; // sender
}

// ---------- Room names ----------

export const roomAll = (pin: string) => `game:${pin}`;
export const roomHost = (pin: string) => `game:${pin}:host`;
