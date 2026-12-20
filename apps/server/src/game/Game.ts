import { randomBytes, randomUUID } from 'node:crypto';
import {
  AUCTION_BID_MS,
  DEFAULT_TEAM_COUNT,
  LEADERBOARD_SIZE,
  MAX_PLAYERS_PER_GAME,
  ALL_ANSWERED_GRACE_MS,
  PAUSE_GRACE_MS,
  answerCancellable,
  introDurationMs,
  jokerAvailability,
  RESUME_COUNTDOWN_MS,
  SURVIVAL_DEFAULT_HEARTS,
  TEAM_NAMES,
  TYPE_ANSWER_MAX_LENGTH,
  answerText,
  buzzerAnswer,
  choiceTexts,
  acceptedChoiceIndexes,
  correctChoiceIndexes,
  hasRightAnswer,
  isMultipleAnswer,
  questionExplanation,
  randomAvatarId,
  type AcceptedAnswers,
  type AnswerInput,
  type AvatarId,
  type DrawGuess,
  type ListGuessAck,
  type ListQuestion,
  type DrawStroke,
  type DrawStrokesPayload,
  type HotPotatoQuestion,
  type PotatoAnswerAck,
  type GameMode,
  type GamePause,
  type GamePhase,
  type EveningStanding,
  type GameStatePayload,
  type HauntType,
  type JokerType,
  type LobbyMember,
  type LobbyTeamsPayload,
  type PinPoint,
  type PlayerResultPayload,
  type Question,
  type QuestionPromptPayload,
  type QuestionRevealPayload,
  type RemoteAnswerPayload,
  type TvAction,
  type QuestionShowPayload,
  type RankedPlayer,
  type RevealDetails,
  type Quiz,
  type QuizTheme,
  type RankedTeam,
  type ServerToClientEvents,
  type SliderPrompt,
  type SliderSettings,
  type StandingsPayload,
  type TeamCount,
  type TeamId,
  type GameScreen,
  type PlayersWhere,
  englishQuestion,
  hasEnglish,
  type RevealEn,
  allAcceptedAnswers,
} from '@lbq/shared';
import { phonesShow, phonesTransport, withoutBuzzer } from './phones.js';
import {
  buzzerAnswerOf,
  buzzerResult,
  buzzerReveal,
  buzzerStatus,
  newBuzzerRound,
  type BuzzerRound,
} from './buzzer.js';
import { AnswerCancels, checkCancellable } from './answerCancel.js';
import { GameError } from './errors.js';
import { sliderStart } from './sliderStart.js';
import { checkVote, otherLies, startVote, writeLie } from './questionTypes/bluff.js';
import {
  addStrokes,
  checkGuess,
  drawStatus,
  newRotation,
  startDraw,
} from './questionTypes/draw.js';
import { checkListGuess, foundAll, listStatus } from './questionTypes/list.js';
import { colorsHints, newColors, startColorsAnswer } from './questionTypes/colors.js';
import { startMissingAnswer } from './questionTypes/missing.js';
import { startBets, wagerStatus, writeGuess } from './questionTypes/wager.js';
import { startGuesses, startWavelength, writeClue } from './questionTypes/wavelength.js';
import {
  answerPotato,
  handOff,
  potatoRemoteAnswer,
  potatoStatus,
  startPotato,
} from './questionTypes/hotPotato.js';
import { Jokers } from './jokers.js';
import {
  auctionReveal,
  auctionStatus,
  bidOf,
  newAuction,
  placeBid,
  settleBid,
  type AuctionRound,
} from './auction.js';
import {
  ReplayRandom,
  Settlement,
  addAccept,
  groupTypedAnswers,
  hasAccepts,
  rejudgeAnswer,
  type AcceptInput,
} from './rejudge.js';
import { matchesAnswer } from './matching.js';
import { Survival } from './survival.js';
import {
  NO_SETUP,
  extraBonusPoints,
  extraPromptFields,
  extraResultFields,
  extraRevealDetails,
  extraShowFields,
  isExtraQuestion,
  judgeExtra,
  prepareQuestion,
  settleExtra,
  type ClassicQuestion,
  type QuestionSetup,
} from './questionTypes/index.js';
import {
  computePoints,
  sliderPoints,
  rankPlayers,
  rankTeams,
  streakBonus,
  teamQuestionPoints,
} from './scoring.js';

type ServerEvent = keyof ServerToClientEvents;
type EventArgs<E extends ServerEvent> = Parameters<ServerToClientEvents[E]>;

/**
 * How a game talks to the outside world. Implemented with Socket.IO rooms in
 * `socket/index.ts`, and with a recorder in tests.
 */
export interface GameTransport {
  /** Everyone in the game (host + players). */
  toAll<E extends ServerEvent>(event: E, ...args: EventArgs<E>): void;
  /** Host sockets only. */
  toHost<E extends ServerEvent>(event: E, ...args: EventArgs<E>): void;
  /** One socket (a player). */
  toSocket<E extends ServerEvent>(socketId: string, event: E, ...args: EventArgs<E>): void;
  /** Removes a socket from the game's rooms (kick). */
  detachSocket(socketId: string): void;
}

/** Sends one event to some audience (host room, one socket…). */
type Send = GameTransport['toAll'];

/**
 * A player's answer to the current question: one of choice / typed text / slider value, or for
 * the types of `questionTypes/`: order (shown indexes), point on the picture, player voted for.
 */
export interface Answer {
  choiceIndex: number | null;
  /** « Select all » MCQ: every ticked choice (sorted). */
  choiceIndexes?: number[];
  text: string | null;
  value: number | null;
  order?: number[];
  point?: PinPoint;
  votedFor?: string;
  /** COLORS: the color put on each zone (`#rrggbb`, null = none). */
  colors?: (string | null)[];
  /** POINTLESS: the item a right answer names (index in `items`; absent for an accepted text). */
  item?: number;
  /** MATCH (T67): `matchLinks[pair]` = the pair of the right item linked to its left one (-1). */
  matchLinks?: number[];
  responseMs: number;
  correct: boolean;
  points: number;
}

/** Typed answers shown at the reveal (TYPE_ANSWER). */
const TOP_ANSWERS = 6;

export interface Player {
  id: string;
  sessionToken: string;
  nickname: string;
  avatar: AvatarId;
  /** `null` while disconnected — the player can come back with `player:rejoin`. */
  socketId: string | null;
  /** When the player lost the connection (null while connected): starts the pause grace. */
  offlineSince: number | null;
  totalScore: number;
  correctCount: number;
  /** Consecutive correct answers up to the last revealed question (0 after a wrong / no answer). */
  streak: number;
  /** Answer to the current question, if any. Reset at each QUESTION_INTRO. */
  answer: Answer | null;
  /** Result of the last revealed question, re-sent on rejoin during REVEAL. */
  lastResult: { correct: boolean; pointsEarned: number; streakBonus: number } | null;
  /** Team mode: chosen in the lobby (null until then). Always null in solo mode. */
  teamId: TeamId | null;
  /**
   * « 🌙 Classement de la soirée » (T66): points and quizzes of the chained quizzes before this
   * one (absent: none, e.g. joined this quiz's lobby).
   */
  evening?: { score: number; quizzes: number };
}

/** Final standing of one player (kicked ones included), as saved in `PlayerResult`. */
export interface PlayerStanding {
  nickname: string;
  avatar: AvatarId;
  score: number;
  correctCount: number;
  rank: number;
  teamId: TeamId | null;
  /** Games with jokers: the jokers played during the game. */
  jokersUsed?: JokerType[];
  /** « Survie »: hearts left, and the question index of the elimination (null: survivor). */
  hearts?: number;
  eliminatedAt?: number | null;
}

/** Final standing of one team, as saved in `TeamResult`. */
export interface TeamStanding {
  teamId: TeamId;
  name: string;
  score: number;
  playerCount: number;
  rank: number;
}

/** How one revealed question went, as saved in `QuestionResult` (for the game report). */
export interface QuestionStats {
  index: number;
  type: Question['type'];
  text: string;
  choices: string[];
  correctIndexes: number[];
  distribution: number[];
  playerCount: number;
  correctCount: number;
  answerCount: number;
  details: RevealDetails;
  /** « 💡 Le saviez-vous ? » (null: none). */
  explanation: string | null;
}

/** A paused timed phase (QUESTION_INTRO / ANSWERING). */
interface Pause {
  /** When the pause started. */
  since: number;
  /** Moment the timer was frozen at: the first drop (the grace period is given back). */
  frozenAt: number;
  /** Time left in the phase at `frozenAt`. */
  remainingMs: number;
  /** Set during the 3-2-1 countdown before resuming. */
  resumeAt: number | null;
}

export interface GameSettings {
  mode: GameMode;
  /** Team mode: number of teams offered in the lobby (default 2). */
  teamCount?: TeamCount;
  /** Jokers (power-ups, PLAN.md §3). */
  jokers?: boolean;
  /** Random source of the jokers and of the « Dessine-moi » words (tests). */
  random?: () => number;
  /** Random source of the slider start positions (T49, tests). */
  sliderRandom?: () => number;
  /** Same fixed starting hand for every player (e2e tests, `E2E_JOKER_HAND`). */
  jokerHand?: JokerType[];
  /** « Survie »: hearts per player (default SURVIVAL_DEFAULT_HEARTS). */
  hearts?: number;
  /** TV theme chosen in the start dialog (T40); absent = the quiz's own theme. */
  theme?: QuizTheme;
  /**
   * Everyone answered: how long the reveal waits so answers can still be cancelled (T43,
   * default ALL_ANSWERED_GRACE_MS; 0 = at once, tests written before T43).
   */
  allAnsweredGraceMs?: number;
  /** User who created the room (null: anonymous demo host): whose quizzes can be chained (T48). */
  ownerId?: string | null;
  /** « Enchaîner un quiz » (T48): what this game takes over from the finished one. */
  carry?: GameCarry;
  /** « 🧪 Tester » (T66): a test game from the editor (not saved; told to the clients). */
  test?: boolean;
  /** « 📱 Sans TV » (T69): `phones` = no TV, the phones show everything. Default `tv`. */
  screen?: GameScreen;
  /** « Sans TV »: players in the same room (default) or remote. */
  where?: PlayersWhere;
  /** « 🇬🇧 Bilingue FR / EN » (T70): the TV shows French and English. */
  bilingual?: boolean;
}

/**
 * « 🔁 Enchaîner un quiz » (T48): what a new game in the same room keeps from the finished one —
 * the TV, the remotes and the players (scores start over).
 */
export interface GameCarry {
  round: number;
  hostToken: string;
  remoteToken: string | null;
  hostSockets: string[];
  remoteSockets: string[];
  hostGoneSince: number | null;
  players: Pick<
    Player,
    | 'id'
    | 'sessionToken'
    | 'nickname'
    | 'avatar'
    | 'socketId'
    | 'offlineSince'
    | 'teamId'
    | 'evening'
  >[];
}

export interface GameHooks {
  /** Called once when the game enters ENDED (e.g. to save the results). */
  onEnded?(game: Game): void;
}

/**
 * One live game, fully server-authoritative (PLAN.md §2–§3).
 *
 * LOBBY → QUESTION_INTRO → ANSWERING → REVEAL → LEADERBOARD → (next question | PODIUM) → ENDED
 * (the last question's REVEAL goes straight to the PODIUM, T66)
 *
 * QUESTION_INTRO ends by itself after `introDurationMs` (5–15 s) and ANSWERING when the timer expires or
 * every player has answered (2 s later when answers can be cancelled, T43); the host may also skip
 * both with `next()`.
 *
 * Pause: during QUESTION_INTRO / ANSWERING, a player who still has to answer (or the host screen)
 * offline for more than PAUSE_GRACE_MS freezes the timer at its value when they dropped. Once
 * everyone is back (or the host continues without them), a 3-2-1 countdown resumes it.
 *
 * Team mode: players pick a team in the lobby; each player scores as in solo, and a team earns
 * per question the average of its present members' points (PLAN.md §3).
 */
export class Game {
  readonly hostToken: string;
  /** User who created the room (null: anonymous demo host). */
  readonly ownerId: string | null;
  /** Number of the game in this room: 1, then + 1 each time the host chains a quiz (T48). */
  readonly round: number;
  /** « 🧪 Tester » (T66). */
  readonly test: boolean;
  readonly players = new Map<string, Player>();
  phase: GamePhase = 'LOBBY';
  questionIndex = -1;
  lastActivityAt = Date.now();
  /** When the first question started; null while in LOBBY. */
  startedAt: Date | null = null;
  /** Since when no host socket is connected; null while one is. */
  hostGoneSince: number | null = null;
  /** One entry per revealed question, in play order. */
  readonly questionStats: QuestionStats[] = [];

  /** Players kicked after the start: out of the game, but kept in the saved results. */
  private readonly kicked: Player[] = [];
  private readonly hostSockets = new Set<string>();
  /** « Télécommande » (T39): token of the remote link, created the first time the TV asks. */
  private remoteToken: string | null = null;
  /** Paired remotes: they get the host events, but never count as the TV. */
  private readonly remoteSockets = new Set<string>();
  /** « ⏸ Pause » pressed by the host: the game stays paused until `resume()`. */
  private hostPause = false;
  /** Reveal of the current question, re-sent to a host that rejoins. */
  private reveal: QuestionRevealPayload | null = null;
  /** Drawn when the current question starts (ORDER shuffle), see `questionTypes/`. */
  private setup: QuestionSetup = NO_SETUP;
  /** « Enchères » (T64): the bids of the current question (null: no bids on it). */
  private auction: AuctionRound | null = null;
  /** SLIDER: where the phone sliders start for the current question (T49), null otherwise. */
  private sliderStartValue: number | null = null;
  private phaseEndsAt: number | null = null;
  private phaseStartedAt = 0;
  /** ANSWERING start, pushed forward by the paused time: `responseMs` excludes the pauses. */
  private answeringStartedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pause: Pause | null = null;
  /** Fires when the earliest offline awaited player's grace period ends. */
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private resumeTimer: ReturnType<typeof setTimeout> | null = null;
  /** Players the host continued without, for the current question only (absent, not awaited). */
  private readonly excused = new Set<string>();
  /** « Buzzer » question: who has the hand, who answered wrong (`game/buzzer.ts`). */
  private buzzer: BuzzerRound | null = null;
  /** « Buzzer »: ANSWERING timer frozen while the player who has the hand answers out loud. */
  private hold: { remainingMs: number } | null = null;
  /** « Annuler ma réponse » (T43): cancels used on the current question. */
  private readonly cancels = new AnswerCancels();
  /** Everyone answered: the reveal waits ALL_ANSWERED_GRACE_MS so they can still cancel (T43). */
  private allAnsweredTimer: ReturnType<typeof setTimeout> | null = null;

  readonly mode: GameMode;
  readonly quiz: Quiz;
  private readonly transport: GameTransport;
  /** « 📱 Sans TV » (T69): no shared screen, every phone shows the question. */
  readonly phones: boolean;
  /** « Sans TV »: the players are in the same room, or remote. */
  readonly where: PlayersWhere;
  /** « 🇬🇧 Bilingue FR / EN » (T70). */
  readonly bilingual: boolean;
  /** TV theme (T40): the start dialog's override, else the quiz's theme. */
  readonly theme: QuizTheme;
  /** Team mode: the teams offered in the lobby, then (from the start) the ones that have players. */
  private teamIds: TeamId[] = [];
  private readonly teamScores = new Map<TeamId, number>();
  /** Team mode: what each team's score moved by on the last revealed question (leaderboard). */
  private readonly teamGains = new Map<TeamId, number>();
  /** Players connected when the current ANSWERING phase started (team averages). */
  private readonly presentIds = new Set<string>();
  /**
   * Joker engine (`game/jokers.ts`): games with jokers, and « Survie » games (the ghosts' haunts
   * reuse its Gel / Brouilleur) — without hands when the Jokers option is off.
   */
  readonly jokers: Jokers | null;
  /** The Jokers option: players get jokers. */
  readonly withJokers: boolean;
  /** « Survie » mode only (`game/survival.ts`). */
  readonly survival: Survival | null;
  /** > 0 while copied answers are being recorded (`recordAnswer`). */
  private recordingCopies = 0;
  /** « Dessine-moi »: who drew how often, so everyone draws in turn (`questionTypes/draw.ts`). */
  private readonly drawRotation = newRotation();
  /** « Sur la même longueur d'onde »: the psychics' turns (same rule) and the scales used. */
  private readonly wavelengthRotation = newRotation();
  /** Random source (« Dessine-moi » words; tests can fix it). */
  private readonly random: () => number;
  private readonly sliderRandom: () => number;
  private readonly allAnsweredGraceMs: number;
  /** The joker engine's random source: a reveal's draws come out again after an accept (T44). */
  private readonly jokerRandom: ReplayRandom;
  /** REVEAL: the state before the settlement and the host's accepts (`game/rejudge.ts`, T44). */
  private settlement: Settlement | null = null;

  constructor(
    readonly pin: string,
    quiz: Quiz,
    transport: GameTransport,
    private readonly hooks: GameHooks = {},
    settings: GameSettings = { mode: 'solo' },
  ) {
    this.mode = settings.mode;
    this.phones = settings.screen === 'phones';
    this.where = settings.where ?? 'room';
    this.bilingual = settings.bilingual ?? false;
    // « 📱 Sans TV » (T69): no buzzer (the host plays too), and the phones get the TV's events.
    this.quiz = this.phones ? withoutBuzzer(quiz) : quiz;
    this.transport = this.phones ? phonesTransport(transport) : transport;
    const carry = settings.carry;
    this.hostToken = carry?.hostToken ?? randomUUID();
    this.ownerId = settings.ownerId ?? null;
    this.round = carry ? carry.round + 1 : 1;
    this.test = !!settings.test;
    this.theme = settings.theme ?? quiz.theme ?? 'classic';
    this.random = settings.random ?? Math.random;
    this.sliderRandom = settings.sliderRandom ?? Math.random;
    this.allAnsweredGraceMs = settings.allAnsweredGraceMs ?? ALL_ANSWERED_GRACE_MS;
    this.jokerRandom = new ReplayRandom(settings.random ?? Math.random);
    if (this.mode === 'teams') {
      const count = settings.teamCount ?? DEFAULT_TEAM_COUNT;
      this.teamIds = ([0, 1, 2, 3] as const).slice(0, count);
      for (const id of this.teamIds) this.teamScores.set(id, 0);
    }
    this.withJokers = !!settings.jokers;
    this.jokers =
      this.withJokers || this.mode === 'survival'
        ? new Jokers(
            {
              mode: this.mode,
              phase: () => this.phase,
              questionIndex: () => this.questionIndex,
              question: () => this.currentQuestion,
              paused: () => this.paused,
              players: () => this.players,
              elapsedMs: () =>
                this.phase === 'ANSWERING' ? Date.now() - this.answeringStartedAt : 0,
              recordAnswer: (player, given, responseMs) =>
                this.recordAnswer(player, given, responseMs),
              rescore: (player, given) =>
                this.scoreAnswer(player, given, player.answer!.responseMs),
              memorizing: () =>
                this.setup.colors?.stage === 'memo' ||
                this.setup.missing?.stage === 'memo' ||
                this.setup.wager?.stage === 'guess',
              colorHints: () =>
                this.setup.colors ? colorsHints(this.setup.colors, this.jokerRandom.next) : null,
              bluffLies: (playerId) =>
                this.setup.bluff?.stage === 'vote' ? otherLies(this.setup.bluff, playerId) : null,
              transport: this.transport,
            },
            this.jokerRandom.next,
            settings.jokerHand,
            this.withJokers,
          )
        : null;
    this.survival =
      this.mode === 'survival' && this.jokers
        ? new Survival(
            {
              phase: () => this.phase,
              paused: () => this.paused,
              players: () => this.players,
              jokers: this.jokers,
              transport: this.transport,
            },
            settings.hearts ?? SURVIVAL_DEFAULT_HEARTS,
          )
        : null;
    if (carry) this.takeOver(carry);
  }

  /** Takes over the room of the finished game (T48): host, remotes, players with scores at 0. */
  private takeOver(carry: GameCarry): void {
    this.remoteToken = carry.remoteToken;
    for (const sid of carry.hostSockets) this.hostSockets.add(sid);
    for (const sid of carry.remoteSockets) this.remoteSockets.add(sid);
    this.hostGoneSince = carry.hostGoneSince;
    for (const p of carry.players) {
      this.players.set(p.id, {
        ...p,
        // Team mode: the team chosen before is kept when it still exists.
        teamId: p.teamId !== null && this.teamIds.includes(p.teamId) ? p.teamId : null,
        totalScore: 0,
        correctCount: 0,
        streak: 0,
        answer: null,
        lastResult: null,
      });
    }
  }

  /**
   * « 🔁 Enchaîner un quiz » (T48), PODIUM / ENDED: ends the game (saved by `onEnded`) without
   * telling the clients — the next game's state follows at once — and hands over what the next
   * game keeps. Kicked players stay out.
   */
  handOver(): GameCarry {
    if (this.phase !== 'PODIUM' && this.phase !== 'ENDED')
      throw new GameError('GAME_ALREADY_STARTED', 'Termine d’abord ce quiz');
    if (this.phase === 'PODIUM') {
      this.setPhase('ENDED', null);
      this.hooks.onEnded?.(this);
    }
    this.dispose();
    const started = this.startedAt !== null;
    return {
      round: this.round,
      hostToken: this.hostToken,
      remoteToken: this.remoteToken,
      hostSockets: [...this.hostSockets],
      remoteSockets: [...this.remoteSockets],
      hostGoneSince: this.hostGoneSince,
      players: [...this.players.values()].map(
        ({ id, sessionToken, nickname, avatar, socketId, offlineSince, teamId, ...p }) => ({
          id,
          sessionToken,
          nickname,
          avatar,
          socketId,
          offlineSince,
          teamId,
          // « Classement de la soirée » (T66): this quiz's score joins the evening's.
          evening: {
            score: (p.evening?.score ?? 0) + p.totalScore,
            quizzes: (p.evening?.quizzes ?? 0) + (started ? 1 : 0),
          },
        }),
      ),
    };
  }

  /** New game of a chained room (T48): tells everyone (state first, so clients start over). */
  announce(): void {
    this.broadcastState();
    this.sendLobbyPlayers();
    this.sendTeams();
    this.sendSurvival();
    this.sendRemoteStatus();
  }

  get totalQuestions(): number {
    return this.quiz.questions.length;
  }

  get currentQuestion(): Question | undefined {
    return this.quiz.questions[this.questionIndex];
  }

  get paused(): boolean {
    return this.pause !== null;
  }

  // ---------- Host actions ----------

  assertHost(hostToken: string): void {
    if (hostToken !== this.hostToken) throw new GameError('UNAUTHORIZED', 'Invalid host token');
  }

  /** « Télécommande »: the token must be the current one (a revoked one is refused). */
  assertRemote(remoteToken: string): void {
    if (this.remoteToken === null || remoteToken !== this.remoteToken)
      throw new GameError('UNAUTHORIZED', 'Télécommande non reconnue');
  }

  /**
   * TV « 📱 Télécommande » dialog: the token of the remote link, created the first time.
   * `revoke`: a new token, and the paired remotes are told (`remote:revoked`) and dropped.
   */
  remoteTokenFor(revoke = false): string {
    if (revoke) {
      for (const sid of this.remoteSockets) {
        this.transport.toSocket(sid, 'remote:revoked', {});
        this.transport.detachSocket(sid);
      }
      this.remoteSockets.clear();
      this.remoteToken = null;
      this.sendRemoteStatus();
    }
    this.remoteToken ??= randomBytes(24).toString('base64url');
    return this.remoteToken;
  }

  remoteConnected(socketId: string): void {
    this.remoteSockets.add(socketId);
    this.sendRemoteStatus();
  }

  remoteDisconnected(socketId: string): void {
    if (this.remoteSockets.delete(socketId)) this.sendRemoteStatus();
  }

  /** A paired remote's socket: what the TV gets on `host:rejoin`, plus the answer. */
  resyncRemote(socketId: string): void {
    this.resyncHost(socketId);
    const answer = this.remoteAnswerPayload();
    if (answer) this.transport.toSocket(socketId, 'remote:answer', answer);
  }

  /** Remote → TV (🔇 / 🔊 / ↻): to the TV sockets only, not to the other remotes. */
  tvControl(action: TvAction): void {
    for (const sid of this.hostSockets) this.transport.toSocket(sid, 'tv:control', { action });
  }

  /**
   * « ⏸ Pause » (TV or remote), QUESTION_INTRO / ANSWERING: the game pauses like when someone
   * drops (timer frozen, answers refused) until `resume()`. No-op when already paused by the host.
   */
  pauseByHost(): void {
    if (!this.isTimedPhase())
      throw new GameError('NOT_ANSWERING', 'Pause possible seulement pendant une question');
    if (this.hostPause) return;
    this.touch();
    this.hostPause = true;
    this.checkPause({ immediate: true });
  }

  start(): void {
    if (this.phase !== 'LOBBY') throw new GameError('GAME_ALREADY_STARTED', 'Game already started');
    if (this.mode === 'teams') this.startTeams();
    this.touch();
    this.jokers?.deal();
    this.survival?.start();
    this.sendSurvival();
    this.enterQuestionIntro(0);
  }

  /** Advances to the next phase (host-driven). */
  next(): void {
    this.touch();
    switch (this.phase) {
      case 'LOBBY':
        return this.start();
      case 'QUESTION_INTRO':
        // « Enchères »: « Passer » closes the bids first (the bids so far count).
        return this.auction?.stage === 'bid' ? this.closeBids() : this.enterAnswering();
      case 'ANSWERING':
        return this.finishAnswering();
      case 'REVEAL':
        // Last question: no ranking, the podium reveals it (T66).
        return this.questionIndex + 1 < this.totalQuestions
          ? this.enterLeaderboard()
          : this.enterPodium();
      case 'LEADERBOARD':
        // « Survie »: one survivor left (or nobody) → straight to the podium.
        return this.questionIndex + 1 < this.totalQuestions && !this.survival?.finished()
          ? this.enterQuestionIntro(this.questionIndex + 1)
          : this.enterPodium();
      case 'PODIUM':
        return this.end();
      case 'ENDED':
        return;
    }
  }

  end(): void {
    if (this.phase === 'ENDED') return;
    this.touch();
    this.setPhase('ENDED', null);
    this.broadcastState();
    this.hooks.onEnded?.(this);
  }

  kick(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) return; // idempotent
    this.touch();
    this.players.delete(playerId);
    this.setup.bluff?.lies.delete(playerId); // « Mytho ! »: their lie goes with them
    if (this.setup.wager?.stage === 'guess') this.setup.wager.guesses.delete(playerId);
    // « Patate chaude »: a kicked holder hands the bomb to someone else.
    const potatoMoved = this.setup.potato?.holderId === playerId && this.potatoHandOff();
    // « Buzzer »: the hand is free again, the timer goes on.
    if (this.buzzer?.holder === playerId) {
      this.buzzer.holder = null;
      this.releaseHold();
    }
    if (this.phase !== 'LOBBY') this.kicked.push(player);
    this.excused.delete(playerId);
    if (player.socketId) {
      this.transport.toSocket(player.socketId, 'player:kicked', {});
      this.transport.detachSocket(player.socketId);
      player.socketId = null;
    }
    this.sendLobbyPlayers();
    this.sendTeams();
    this.sendSurvival();
    this.jokers?.onKick();
    if (potatoMoved) this.sendPotatoTurn();
    this.checkPause();
    if (this.phase === 'ANSWERING' && !this.pause) this.onAnswersChanged();
  }

  /**
   * « Continuer sans… »: the offline players the game waits for become absent for the current
   * question (they don't block it and, in team mode, don't count as present), then the game
   * resumes after the countdown. No-op when not paused.
   */
  resume(): void {
    if (!this.pause) return;
    this.touch();
    // « ▶ Reprendre » after a « ⏸ Pause »: players still missing keep the game paused (a second
    // `resume()` = « Continuer sans… »).
    if (this.hostPause) {
      this.hostPause = false;
      return this.checkPause();
    }
    for (const p of this.awaitedOffline()) {
      this.excused.add(p.id);
      this.presentIds.delete(p.id);
    }
    // « Patate chaude »: the host continued without the holder — someone else gets the bomb.
    const holderId = this.setup.potato?.holderId;
    if (this.phase === 'ANSWERING' && holderId && this.excused.has(holderId)) {
      this.potatoHandOff(this.excused);
      this.sendPotatoTurn();
    }
    if (this.phase === 'ANSWERING') this.sendAnswerCount();
    this.checkPause();
  }

  /** Team mode, LOBBY only: puts a player in a team (their own choice or the host's). */
  setTeam(playerId: string, teamId: TeamId): void {
    this.assertTeamLobby();
    const player = this.players.get(playerId);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Joueur introuvable');
    if (!this.teamIds.includes(teamId)) throw new GameError('INVALID_PAYLOAD', 'Équipe invalide');
    this.touch();
    if (player.teamId === teamId) return;
    player.teamId = teamId;
    this.sendLobbyPlayers();
    this.sendTeams();
  }

  /** Team mode, LOBBY only: random balanced teams (sizes differ by at most one). */
  shuffleTeams(random: () => number = Math.random): void {
    this.assertTeamLobby();
    const players = [...this.players.values()];
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [players[i], players[j]] = [players[j]!, players[i]!];
    }
    players.forEach((p, i) => (p.teamId = this.teamIds[i % this.teamIds.length]!));
    this.touch();
    this.sendLobbyPlayers();
    this.sendTeams();
  }

  /** A host socket joined the game's rooms (create / rejoin / any host action). */
  hostConnected(socketId: string): void {
    this.hostSockets.add(socketId);
    this.hostGoneSince = null;
    this.checkPause();
  }

  hostDisconnected(socketId: string): void {
    if (!this.hostSockets.delete(socketId)) return;
    if (this.hostSockets.size === 0) this.hostGoneSince = Date.now();
    this.checkPause();
  }

  /**
   * Sends everything the host screen needs for the current phase to one host socket
   * (`host:rejoin`), in the order the host reducer expects: state first.
   */
  resyncHost(socketId: string): void {
    const send: Send = (event, ...args) => this.transport.toSocket(socketId, event, ...args);
    send('game:state', this.statePayload());
    this.sendResuming(send);
    this.sendLobbyPlayers(send);
    this.sendTeams(send);
    this.sendSurvival(send);
    const phase = this.phase;
    if (this.currentQuestion && phase !== 'PODIUM' && phase !== 'ENDED' && !this.biddingNow())
      send('question:show', this.showPayload());
    if (phase === 'ANSWERING' && this.setup.draw) send('draw:strokes', this.drawingPayload());
    if (phase === 'ANSWERING' || phase === 'REVEAL') this.sendAnswerCount(send);
    if (phase === 'REVEAL' && this.reveal) send('question:reveal', this.reveal);
    if (phase === 'LEADERBOARD') send('leaderboard', this.standingsPayload('leaderboard'));
    if (phase === 'PODIUM' || phase === 'ENDED') send('podium', this.standingsPayload('podium'));
    this.sendRemoteStatus(send);
  }

  /**
   * « ✅ Accepter aussi cette réponse » (T44), REVEAL of that question only: scores the question
   * again with the extra right answer, then re-sends the reveal, every result and the hearts.
   */
  accept(questionIndex: number, input: AcceptInput): void {
    const question = this.currentQuestion;
    const settlement = this.settlement;
    if (this.phase !== 'REVEAL' || questionIndex !== this.questionIndex || !question || !settlement)
      throw new GameError('NOT_REVEALING', 'Trop tard : la question est terminée');
    const accepted = addAccept(question, settlement.accepted, input);
    if (!accepted) return; // already right
    this.touch();
    settlement.restore();
    settlement.accepted = accepted;
    const limitMs = question.timeLimitSec * 1000;
    const timePoints = (ms: number) => computePoints(question.basePoints, ms, limitMs);
    for (const p of this.players.values()) {
      const original = settlement.original(p.id);
      if (!original) continue;
      const scoringMs = this.jokers?.scoringMs(p.id, original.responseMs) ?? original.responseMs;
      p.answer = rejudgeAnswer(question, original, accepted, timePoints, scoringMs);
      if (p.answer.correct && !original.correct) settlement.acceptedIds.add(p.id);
      if (scoringMs !== original.responseMs) {
        const unhalved = rejudgeAnswer(
          question,
          original,
          accepted,
          timePoints,
          original.responseMs,
        );
        this.jokers?.setHourglassExtra(p.id, p.answer.points - unhalved.points);
      }
    }
    this.settleReveal(question, true);
  }

  // ---------- Player actions ----------

  /** `avatar` missing (older clients) → a random one, not taken yet if possible. */
  join(nickname: string, socketId: string, avatar?: AvatarId): Player {
    if (this.phase !== 'LOBBY')
      throw new GameError('GAME_ALREADY_STARTED', 'La partie a déjà commencé');
    if (this.players.size >= MAX_PLAYERS_PER_GAME)
      throw new GameError('GAME_FULL', 'La partie est complète');
    const name = nickname.trim();
    const key = name.toLocaleLowerCase();
    for (const p of this.players.values()) {
      if (p.nickname.toLocaleLowerCase() === key)
        throw new GameError('NICKNAME_TAKEN', 'Ce pseudo est déjà pris');
    }
    const player: Player = {
      id: randomUUID(),
      sessionToken: randomUUID(),
      nickname: name,
      avatar: avatar ?? randomAvatarId(this.takenAvatars()),
      socketId,
      offlineSince: null,
      totalScore: 0,
      correctCount: 0,
      streak: 0,
      answer: null,
      lastResult: null,
      teamId: null,
    };
    this.touch();
    this.players.set(player.id, player);
    this.sendLobbyPlayers();
    this.sendTeams();
    this.sendSurvival();
    return player;
  }

  /**
   * Re-attaches a player to a new socket, then re-sends what the phone needs for the current
   * phase. The caller must send the ack *before* calling `resync()`.
   */
  rejoin(sessionToken: string, socketId: string): Player {
    const player = this.findBySession(sessionToken);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Session introuvable');
    return this.reattach(player, socketId);
  }

  /**
   * Started game, from another phone / a fresh browser: takes the place of the *disconnected*
   * player with this nickname (score, team, avatar, streak kept). Their old session token is
   * revoked, so the lost phone can't come back as a duplicate. Like `rejoin`, the caller sends
   * the ack then calls `resync()`.
   */
  reclaim(nickname: string, socketId: string): Player {
    const key = nickname.trim().toLocaleLowerCase();
    const player = [...this.players.values()].find((p) => p.nickname.toLocaleLowerCase() === key);
    if (this.phase === 'LOBBY' || this.phase === 'ENDED' || !player)
      throw new GameError('GAME_ALREADY_STARTED', 'La partie a déjà commencé');
    if (player.socketId)
      throw new GameError('NICKNAME_TAKEN', 'Ce joueur est encore connecté à la partie');
    player.sessionToken = randomUUID();
    return this.reattach(player, socketId);
  }

  private reattach(player: Player, socketId: string): Player {
    if (player.socketId && player.socketId !== socketId)
      this.transport.detachSocket(player.socketId);
    const wasOffline = player.socketId === null;
    player.socketId = socketId;
    player.offlineSince = null;
    this.touch();
    if (wasOffline) this.sendLobbyPlayers();
    if (this.phase === 'ANSWERING') this.sendAnswerCount();
    this.checkPause();
    return player;
  }

  /**
   * Sends the current state (+ phase-specific payload) to one player, after join/rejoin.
   * Beyond PLAN.md §4: `question:prompt` is only re-sent if the player has not
   * answered yet; during REVEAL / PODIUM their `player:result` / `podium` is re-sent too.
   */
  resync(player: Player): void {
    if (!player.socketId) return;
    const sid = player.socketId;
    const send: Send = (event, ...args) => this.transport.toSocket(sid, event, ...args);
    send('game:state', this.statePayload());
    this.sendResuming(send);
    this.sendTeams(send);
    this.sendSurvival(send);
    this.jokers?.sendState(player, send);
    if (this.auction && this.isTimedPhase()) this.sendBid(player);
    if (this.phase === 'ANSWERING' && !player.answer) {
      this.transport.toSocket(sid, 'question:prompt', this.promptPayload(player));
      // « Dessine-moi »: the drawer's phone gets its drawing back.
      if (this.isDrawer(player))
        this.transport.toSocket(sid, 'draw:strokes', this.drawingPayload());
    } else if (this.phase === 'REVEAL' && player.lastResult) {
      this.transport.toSocket(sid, 'player:result', this.resultPayload(player));
    } else if (this.phase === 'PODIUM') {
      this.transport.toSocket(sid, 'podium', this.standingsPayload('podium'));
    }
    if (this.phones) this.resyncScreen(player, send);
  }

  /**
   * « 📱 Sans TV » (T69): what the TV would show, to a phone that (re)joins — the same events as
   * `resyncHost`, but never the « Dessine-moi » drawing to the drawer (their pad has it).
   */
  private resyncScreen(player: Player, send: Send): void {
    this.sendLobbyPlayers(send);
    const phase = this.phase;
    if (this.currentQuestion && phase !== 'PODIUM' && phase !== 'ENDED' && !this.biddingNow())
      send('question:show', phonesShow(this.showPayload()));
    if (phase === 'ANSWERING' && this.setup.draw && !this.isDrawer(player))
      send('draw:strokes', this.drawingPayload());
    if (phase === 'ANSWERING' || phase === 'REVEAL') this.sendAnswerCount(send);
    if (phase === 'REVEAL' && this.reveal) send('question:reveal', this.reveal);
    if (phase === 'LEADERBOARD') send('leaderboard', this.standingsPayload('leaderboard'));
  }

  disconnect(socketId: string): void {
    for (const player of this.players.values()) {
      if (player.socketId !== socketId) continue;
      player.socketId = null;
      player.offlineSince = Date.now();
      this.sendLobbyPlayers();
      if (this.phase === 'ANSWERING') this.sendAnswerCount();
      this.checkPause();
    }
  }

  /**
   * `input`: a choice index (shorthand for `{ choiceIndex }`), a typed text or a slider value;
   * it must match the question type (`INVALID_PAYLOAD` otherwise). « Dessine-moi »: `guess` tells
   * whether the word was found (wrong guesses aren't recorded).
   */
  answer(
    playerId: string,
    questionIndex: number,
    input: number | AnswerInput,
  ): { guess?: DrawGuess; list?: ListGuessAck; potato?: PotatoAnswerAck } {
    const player = this.players.get(playerId);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Joueur introuvable');
    const question = this.currentQuestion;
    if (this.phase !== 'ANSWERING' || questionIndex !== this.questionIndex || !question)
      throw new GameError('NOT_ANSWERING', 'Trop tard !');
    if (player.answer) throw new GameError('ALREADY_ANSWERED', 'Réponse déjà envoyée');
    if (this.pause) throw new GameError('GAME_PAUSED', 'Partie en pause');
    if (question.buzzer)
      throw new GameError('INVALID_PAYLOAD', 'Question au buzzer : appuie sur BUZZ');

    const given = typeof input === 'number' ? { choiceIndex: input } : input;
    // « Patate chaude »: only the holder answers, to pass the bomb on (nothing recorded yet).
    if (question.type === 'HOT_POTATO')
      return { potato: this.potatoAnswer(player, question, given) };
    // « Mytho ! », stage 1: the lie is stored, not scored (nor copied); stage 2 is the vote.
    const bluff = this.setup.bluff;
    if (question.type === 'BLUFF' && bluff?.stage === 'write') {
      if (!('text' in given)) throw new GameError('INVALID_PAYLOAD', 'Écris un mytho');
      writeLie(question, bluff, player.id, given.text);
      this.touch();
      this.onAnswersChanged();
      return {};
    }
    // « Paris sur les réponses », stage 1: the guess is stored (replaceable), not scored.
    const wager = this.setup.wager;
    if (question.type === 'WAGER' && wager?.stage === 'guess') {
      if (!('value' in given)) throw new GameError('INVALID_PAYLOAD', 'Donne un nombre');
      writeGuess(wager, player.id, given.value);
      this.touch();
      this.broadcastState(); // who guessed, for the TV
      this.onAnswersChanged();
      return {};
    }
    // « Sur la même longueur d'onde », stage 1: the psychic's clue (final) starts the guesses.
    const wavelength = this.setup.wavelength;
    if (question.type === 'WAVELENGTH' && wavelength?.stage === 'clue') {
      if (!('text' in given)) throw new GameError('INVALID_PAYLOAD', 'Attends l’indice !');
      writeClue(wavelength, player.id, given.text);
      this.touch();
      this.finishAnswering();
      return {};
    }
    if (wavelength && player.id === wavelength.psychicId)
      throw new GameError('INVALID_PAYLOAD', 'C’est toi qui as donné l’indice !');
    if (question.type === 'DRAW') return { guess: this.guess(player, given) };
    if (question.type === 'LIST') return { list: this.listGuess(player, question, given) };
    if (bluff && 'choiceIndex' in given) checkVote(bluff, player.id, given.choiceIndex);
    const responseMs = Date.now() - this.answeringStartedAt;
    this.jokers?.checkAnswer(player, responseMs);
    this.recordAnswer(player, given, responseMs);
    return {};
  }

  /**
   * « Annuler ma réponse » (`player:unanswer`, T43): removes the player's answer (and the Copieur
   * copies of it) so they can answer again, scored from the new answer's time. Jokers already
   * played stay played and apply to the new answer.
   */
  unanswer(playerId: string, questionIndex: number): { cancelsLeft: number } {
    const player = this.players.get(playerId);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Joueur introuvable');
    const question = this.currentQuestion;
    if (this.phase !== 'ANSWERING' || questionIndex !== this.questionIndex || !question)
      throw new GameError('NOT_ANSWERING', 'Trop tard !');
    if (this.pause) throw new GameError('GAME_PAUSED', 'Partie en pause');
    checkCancellable(question);
    if (this.jokers?.copyTargetOf(player.id) !== undefined)
      throw new GameError('CANCEL_REFUSED', 'Tu copies la réponse d’un autre joueur');
    if (!player.answer) throw new GameError('CANCEL_REFUSED', 'Pas de réponse à annuler');
    const cancelsLeft = this.cancels.take(player.id);
    this.touch();
    this.clearAllAnsweredTimer();
    this.removeAnswer(player, new Set());
    this.jokers?.sendStates();
    this.onAnswersChanged();
    return { cancelsLeft };
  }

  /** Removes an answer, and the copies of it (copiers of copiers too). */
  private removeAnswer(player: Player, done: Set<string>): void {
    if (done.has(player.id)) return;
    done.add(player.id);
    player.answer = null;
    for (const copier of this.jokers?.onUnanswered(player) ?? []) this.removeAnswer(copier, done);
  }

  /** « Dessine-moi »: a guess — recorded (and scored) only when right; a wrong one can be retried. */
  private guess(player: Player, given: AnswerInput): DrawGuess {
    const draw = this.setup.draw!;
    if (this.isDrawer(player)) throw new GameError('INVALID_PAYLOAD', 'C’est toi qui dessines !');
    if (!('text' in given)) throw new GameError('INVALID_PAYLOAD', 'Cette question attend un mot');
    const guess = checkGuess(draw, given.text);
    this.touch();
    if (guess !== 'found') return guess;
    const index = this.questionIndex;
    this.recordAnswer(player, given, Date.now() - this.answeringStartedAt);
    // Who found it (never what they typed), for the TV and the phones.
    if (this.phase === 'ANSWERING' && this.questionIndex === index) this.broadcastState();
    return guess;
  }

  /**
   * « Liste chrono »: one guess — a new item is kept (and told to the TV); the answer is recorded
   * once every item is found, the others get theirs at the reveal (`questionTypes/list.ts`).
   */
  private listGuess(player: Player, question: ListQuestion, given: AnswerInput): ListGuessAck {
    if (!('text' in given))
      throw new GameError('INVALID_PAYLOAD', 'Cette question attend une réponse écrite');
    const ms = Date.now() - this.answeringStartedAt;
    const ack = checkListGuess(question, this.setup.list!, player.id, given.text, ms);
    this.touch();
    if (ack.result !== 'found') return ack;
    const index = this.questionIndex;
    if (foundAll(question, this.setup.list!, player.id)) this.recordAnswer(player, given, ms);
    if (this.phase === 'ANSWERING' && this.questionIndex === index) this.broadcastState();
    return ack;
  }

  /**
   * « Dessine-moi » (`player:draw`): the drawer's new strokes, relayed to the TV. Refused while
   * paused (the canvas freezes) and outside ANSWERING.
   */
  draw(playerId: string, questionIndex: number, strokes: DrawStroke[], clear = false): void {
    const player = this.players.get(playerId);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Joueur introuvable');
    const draw = this.setup.draw;
    if (this.phase !== 'ANSWERING' || questionIndex !== this.questionIndex || !draw)
      throw new GameError('NOT_ANSWERING', 'Trop tard !');
    if (this.pause) throw new GameError('GAME_PAUSED', 'Partie en pause');
    if (!this.isDrawer(player))
      throw new GameError('INVALID_PAYLOAD', 'Ce n’est pas toi qui dessines');
    const added = addStrokes(draw, strokes, clear);
    this.touch();
    const chunk = {
      index: this.questionIndex,
      ...(clear && { clear: true as const }),
      strokes: added,
    };
    // « Sans TV » (T69): the guessers watch the drawing on their phones (never echoed back to the
    // drawer, whose pad already has it).
    if (this.phones) {
      for (const p of this.players.values())
        if (p.socketId && p !== player) this.transport.toSocket(p.socketId, 'draw:strokes', chunk);
    } else this.transport.toHost('draw:strokes', chunk);
  }

  /**
   * « Buzzer » (`player:buzz`): the first player processed takes the hand and the timer freezes
   * until the host judges their answer said out loud (`judge`).
   */
  buzz(playerId: string, questionIndex: number): void {
    const player = this.players.get(playerId);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Joueur introuvable');
    const round = this.buzzer;
    if (this.phase !== 'ANSWERING' || questionIndex !== this.questionIndex || !round)
      throw new GameError('NOT_ANSWERING', 'Trop tard !');
    if (this.pause) throw new GameError('GAME_PAUSED', 'Partie en pause');
    if (player.answer || round.locked.includes(player.id))
      throw new GameError('ALREADY_ANSWERED', 'Tu t’es trompé : attends les autres');
    if (round.holder) {
      const holder = this.players.get(round.holder)?.nickname ?? 'Quelqu’un';
      throw new GameError('BUZZER_TAKEN', `${holder} a buzzé avant toi !`);
    }
    // Gel: the BUZZ is refused for its first seconds (clock time: pauses and holds excluded).
    this.jokers?.checkAnswer(player, this.timerElapsedMs());
    this.touch();
    round.holder = player.id;
    this.hold = { remainingMs: this.timerRemainingMs() };
    this.clearTimer();
    this.broadcastState();
  }

  /**
   * « Buzzer » (`host:judge`), allowed while paused: right → the player wins the question
   * (REVEAL); wrong → they can't buzz again and the question (timer, sound) goes on. When
   * everyone has answered wrong, everyone can buzz again: only a right answer or the timer ends
   * the question.
   */
  judge(correct: boolean): void {
    const round = this.buzzer;
    const holder = round?.holder ? this.players.get(round.holder) : undefined;
    if (this.phase !== 'ANSWERING' || !round || !holder)
      throw new GameError('INVALID_PAYLOAD', 'Personne n’a la main');
    this.touch();
    round.holder = null;
    if (correct) {
      holder.answer = buzzerAnswerOf(true, this.currentQuestion!.basePoints, this.timerElapsedMs());
      round.winner = holder.id;
      return this.finishAnswering();
    }
    // Wrong answers are recorded on the players at REVEAL (`recordBuzzerWrongs`), so they can
    // buzz again after a reset.
    if (!round.wrong.includes(holder.id)) round.wrong.push(holder.id);
    round.locked.push(holder.id);
    if (this.everyoneLockedOut(round)) round.locked = [];
    this.releaseHold();
    this.checkPause(); // an offline holder is no longer awaited
    this.sendAnswerCount();
  }

  /** « Buzzer »: nobody who can still play is left to buzz (offline, excused ones aside). */
  private everyoneLockedOut(round: BuzzerRound): boolean {
    for (const p of this.players.values())
      if (!round.locked.includes(p.id) && (p.socketId !== null || !this.excused.has(p.id)))
        return false;
    return true;
  }

  /** « Buzzer », at REVEAL: a wrong buzz counts as a wrong answer (streak, « Survie » heart). */
  private recordBuzzerWrongs(round: BuzzerRound): void {
    const basePoints = this.currentQuestion?.basePoints ?? 0;
    for (const id of round.wrong) {
      const p = this.players.get(id);
      if (p && !p.answer) p.answer = buzzerAnswerOf(false, basePoints, this.timerElapsedMs());
    }
  }

  /** « Buzzer »: the hand is free again — the frozen timer goes on (or stays paused). */
  private releaseHold(): void {
    const hold = this.hold;
    if (!hold) return;
    this.hold = null;
    if (this.pause) this.pause.remainingMs = hold.remainingMs;
    else {
      this.phaseEndsAt = Date.now() + hold.remainingMs;
      this.timer = setTimeout(() => this.onPhaseTimeout(), hold.remainingMs);
    }
    this.broadcastState();
  }

  /** Time left on the clock of the timed phase: frozen while paused / while someone has the hand. */
  private timerRemainingMs(): number {
    if (this.pause) return this.pause.remainingMs;
    if (this.hold) return this.hold.remainingMs;
    return this.phaseEndsAt === null ? 0 : Math.max(0, this.phaseEndsAt - Date.now());
  }

  /** ANSWERING time used on the clock (pauses and buzzer holds excluded). */
  private timerElapsedMs(): number {
    const limitMs = (this.currentQuestion?.timeLimitSec ?? 0) * 1000;
    return Math.max(0, limitMs - this.timerRemainingMs());
  }

  /** Plays a joker (games with jokers, `player:joker`). */
  useJoker(playerId: string, questionIndex: number, joker: JokerType, targetId?: string): void {
    const player = this.players.get(playerId);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Joueur introuvable');
    if (!this.jokers || !this.withJokers)
      throw new GameError('JOKER_REFUSED', 'Pas de jokers dans cette partie');
    if (this.biddingNow())
      throw new GameError('JOKER_REFUSED', 'Attends la fin des enchères pour jouer un joker');
    this.touch();
    this.jokers.use(player, questionIndex, joker, targetId);
  }

  /** « Survie »: a ghost haunts a living player (`player:haunt`). */
  haunt(playerId: string, haunt: HauntType, targetId: string): void {
    const player = this.players.get(playerId);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Joueur introuvable');
    if (!this.survival) throw new GameError('JOKER_REFUSED', 'Pas une partie « Survie »');
    this.touch();
    this.survival.haunt(player, haunt, targetId);
  }

  /** Judges and stores an answer (sent by the player, or copied with a Copieur). */
  private recordAnswer(player: Player, given: AnswerInput, responseMs: number): void {
    const extra = this.scoreAnswer(player, given, responseMs);
    this.touch();
    // Copieur: the copiers' answers are recorded too, before checking whether all answered.
    this.recordingCopies++;
    try {
      this.jokers?.onAnswered(player, given, extra);
    } finally {
      this.recordingCopies--;
    }
    if (this.recordingCopies === 0) this.onAnswersChanged();
  }

  /**
   * Judges an answer and stores it on the player (also again, when a Sablier is played after
   * answering). Returns the Sablier's extra points.
   */
  private scoreAnswer(player: Player, given: AnswerInput, responseMs: number): number {
    const question = this.currentQuestion!;
    const limitMs = question.timeLimitSec * 1000;
    const points = (ms: number) => computePoints(question.basePoints, ms, limitMs);
    // T27 types (ordre, point, « Qui de nous ? », nuage de mots) have their own judge.
    const judge = (timePoints: number) =>
      isExtraQuestion(question)
        ? judgeExtra(question, given, timePoints, this.setup, this.players, player.id)
        : judgeAnswer(question, given, timePoints);
    const scoringMs = this.jokers?.scoringMs(player.id, responseMs) ?? responseMs;
    player.answer = { ...judge(points(scoringMs)), responseMs };
    return scoringMs === responseMs ? 0 : player.answer.points - judge(points(responseMs)).points;
  }

  /** « Patate chaude »: the holder's answer — a pass or a wrong answer, then the new turn. */
  private potatoAnswer(
    player: Player,
    question: HotPotatoQuestion,
    given: AnswerInput,
  ): PotatoAnswerAck {
    const potato = this.setup.potato;
    if (!potato) throw new GameError('NOT_ANSWERING', 'Trop tard !');
    const result = answerPotato(
      question,
      potato,
      player.id,
      given,
      Date.now(),
      [...this.players.values()],
      this.random,
    );
    this.touch();
    this.sendPotatoTurn();
    return result;
  }

  /** « Patate chaude »: the holder leaves — the bomb goes to another player (true: it moved). */
  private potatoHandOff(exclude?: ReadonlySet<string>): boolean {
    const question = this.currentQuestion;
    const potato = this.setup.potato;
    if (this.phase !== 'ANSWERING' || question?.type !== 'HOT_POTATO' || !potato) return false;
    const others = [...this.players.values()].filter((p) => p.id !== potato.holderId);
    handOff(question, potato, others, this.random, exclude);
    return true;
  }

  /**
   * « Patate chaude »: a new turn (pass, wrong answer, new holder) — the holder for everyone, the
   * sub-question to the TV and the holder's phone, the right choice to the remotes.
   */
  private sendPotatoTurn({ prompts = true } = {}): void {
    if (this.phase !== 'ANSWERING') return;
    if (prompts) this.broadcastState();
    this.transport.toHost('question:show', this.showPayload());
    if (prompts) this.sendPrompts();
    const answer = this.remoteAnswerPayload();
    if (answer)
      for (const sid of this.remoteSockets) this.transport.toSocket(sid, 'remote:answer', answer);
  }

  // ---------- Queries ----------

  findBySession(sessionToken: string): Player | undefined {
    for (const p of this.players.values()) if (p.sessionToken === sessionToken) return p;
    return undefined;
  }

  /**
   * Final ranking: the remaining players (same order as the podium), then the players kicked
   * after the start, ranked among themselves below them.
   */
  standings(): PlayerStanding[] {
    const standing =
      (offset: number) =>
      ({ player, rank }: { player: Player; rank: number }) => ({
        nickname: player.nickname,
        avatar: player.avatar,
        score: player.totalScore,
        correctCount: player.correctCount,
        rank: rank + offset,
        teamId: player.teamId,
        ...(this.withJokers && this.jokers && { jokersUsed: this.jokers.usedBy(player.id) }),
        ...(this.survival && {
          hearts: this.survival.info(player.id).hearts,
          eliminatedAt: this.survival.info(player.id).eliminatedAt ?? null,
        }),
      });
    return [
      ...this.ranked(this.players.values()).map(standing(0)),
      ...this.ranked(this.kicked).map(standing(this.players.size)),
    ];
  }

  /** Competition ranking: by score, or the survivor ranking in « Survie ». */
  private ranked(players: Iterable<Player>): { player: Player; rank: number }[] {
    return this.survival ? this.survival.rank(players) : rankPlayers(players);
  }

  /** Team mode: the teams in play, best first (empty in solo mode). */
  teamStandings(): TeamStanding[] {
    return rankTeams(this.rankedTeams()).map(({ team, rank }) => ({
      teamId: team.id,
      name: team.name,
      score: team.score,
      playerCount: team.playerCount,
      rank,
    }));
  }

  /**
   * « 🌙 Classement de la soirée » (T66), from the 2nd quiz of the room on: in the lobby the quizzes
   * before this one, at the podium this one too. Null otherwise.
   */
  eveningStandings(): EveningStanding[] | null {
    if (this.round < 2) return null;
    const done = this.phase === 'PODIUM' || this.phase === 'ENDED';
    if (!done && this.phase !== 'LOBBY') return null;
    const started = this.startedAt !== null;
    return [...this.players.values()]
      .map((p) => ({
        nickname: p.nickname,
        avatar: p.avatar,
        score: (p.evening?.score ?? 0) + (done ? p.totalScore : 0),
        quizzes: (p.evening?.quizzes ?? 0) + (done && started ? 1 : 0),
      }))
      .sort((a, b) => b.score - a.score);
  }

  /** Avatars of the players in the game (several players may share one). */
  takenAvatars(): AvatarId[] {
    return [...new Set([...this.players.values()].map((p) => p.avatar))];
  }

  statePayload(): GameStatePayload {
    const state: GameStatePayload = {
      phase: this.phase,
      mode: this.mode,
      questionIndex: this.questionIndex,
      totalQuestions: this.totalQuestions,
      ...(this.quiz.title && { quizTitle: this.quiz.title }),
      ...(this.quiz.titleEn?.trim() && { quizTitleEn: this.quiz.titleEn.trim() }),
      ...(this.bilingual && { bilingual: true as const }),
      ...(this.withJokers && { jokers: true as const }),
      ...(this.theme !== 'classic' && { theme: this.theme }),
      ...(this.round > 1 && { round: this.round }),
      ...(this.test && { test: true as const }),
      ...(this.phones && { screen: 'phones' as const, where: this.where }),
      ...(this.quiz.backgroundImageUrl && { background: this.quiz.backgroundImageUrl }),
    };
    const evening = this.eveningStandings();
    if (evening) state.evening = evening;
    if (this.pause) {
      state.remainingMs = this.pause.remainingMs;
      state.paused = this.pausePayload(this.pause);
    } else if (this.hold) {
      state.remainingMs = this.hold.remainingMs;
    } else if (this.phaseEndsAt !== null) {
      state.remainingMs = Math.max(0, this.phaseEndsAt - Date.now());
    }
    if (this.phase === 'QUESTION_INTRO' && this.currentQuestion && !this.biddingNow())
      state.introMs = this.introMs(this.currentQuestion);
    if (this.auction && this.currentQuestion && this.isTimedPhase())
      state.auction = auctionStatus(this.auction, this.currentQuestion, this.players);
    if (this.phase === 'ANSWERING' && this.buzzer)
      state.buzzer = buzzerStatus(this.buzzer, this.players);
    if (this.isTimedPhase() && this.setup.draw)
      state.draw = drawStatus(this.setup.draw, this.players);
    const q = this.currentQuestion;
    if (this.phase === 'ANSWERING' && q?.type === 'LIST' && this.setup.list)
      state.list = listStatus(q, this.setup.list, this.players.values());
    if (this.phase === 'ANSWERING' && this.setup.wager)
      state.wager = wagerStatus(this.setup.wager, this.players);
    // « Patate chaude »: the holder, never the fuse (so no time left either).
    if (this.phase === 'ANSWERING' && this.setup.potato) {
      delete state.remainingMs;
      const end = this.pause?.frozenAt ?? Date.now();
      state.potato = potatoStatus(this.setup.potato, this.players, end - this.answeringStartedAt);
    }
    return state;
  }

  /** Clears pending timers. Call before dropping the game. */
  dispose(): void {
    this.clearTimer();
    this.clearPause();
  }

  // ---------- Transitions ----------

  private enterQuestionIntro(index: number): void {
    const question = this.quiz.questions[index];
    if (!question) return this.enterPodium();
    this.startedAt ??= new Date();
    this.questionIndex = index;
    this.reveal = null;
    this.settlement = null;
    this.setup = prepareQuestion(question);
    this.sliderStartValue =
      question.type === 'SLIDER' && !question.buzzer
        ? sliderStart(question.slider, this.sliderRandom)
        : null;
    // « Dessine-moi »: the next drawer in turn and a word (only their phone will get it).
    if (question.type === 'DRAW') {
      const players = [...this.players.values()];
      const draw = startDraw(question, players, this.drawRotation, this.teamIds, this.random);
      this.setup = { ...this.setup, draw };
    }
    // « Sur la même longueur d'onde »: the psychic in turn, a scale and the secret target.
    if (question.type === 'WAVELENGTH') {
      const players = [...this.players.values()];
      const wavelength = startWavelength(
        question,
        players,
        this.wavelengthRotation,
        this.teamIds,
        this.random,
      );
      this.setup = { ...this.setup, wavelength };
    }
    // « Couleurs perdues »: a generated board is drawn now (the game's random source).
    if (question.type === 'COLORS')
      this.setup = { ...this.setup, colors: newColors(question, this.random) };
    this.buzzer = question.buzzer ? newBuzzerRound() : null;
    this.auction = newAuction(question, this.players.values());
    this.excused.clear();
    this.cancels.reset();
    for (const p of this.players.values()) {
      p.answer = null;
      p.lastResult = null;
    }
    // « Enchères »: the bids first, without the question (it comes with `closeBids`).
    this.setPhase('QUESTION_INTRO', this.auction ? AUCTION_BID_MS : this.introMs(question));
    this.broadcastState();
    if (this.auction) for (const p of this.players.values()) this.sendBid(p);
    else this.transport.toHost('question:show', this.showPayload());
    const answer = this.remoteAnswerPayload();
    if (answer)
      for (const sid of this.remoteSockets) this.transport.toSocket(sid, 'remote:answer', answer);
    this.jokers?.startQuestion();
    this.survival?.startQuestion();
    // Someone still offline from the previous phases: the question starts paused.
    this.checkPause({ immediate: true });
  }

  /**
   * QUESTION_INTRO duration (T42): longer when players can play jokers on this question (or
   * « Survie » haunts), and for long texts.
   */
  private introMs(question: Question): number {
    const jokers = this.jokers !== null && jokerAvailability(question.type, question.buzzer).jokers;
    return introDurationMs(question.text, jokers);
  }

  /** « Enchères » (T64): a player's bid during the bid stage (`player:bid`). */
  bid(playerId: string, questionIndex: number, amount: number): { amount: number } {
    const player = this.players.get(playerId);
    if (!player) throw new GameError('SESSION_NOT_FOUND', 'Joueur introuvable');
    if (!this.auction || this.phase !== 'QUESTION_INTRO' || questionIndex !== this.questionIndex)
      throw new GameError('NOT_ANSWERING', 'Les enchères sont closes');
    if (this.pause) throw new GameError('GAME_PAUSED', 'Partie en pause');
    const before = bidOf(this.auction, player.id);
    const kept = placeBid(this.auction, player.id, amount);
    this.touch();
    // Who has bid changed: the TV shows it (never the amounts).
    if (before > 0 !== kept > 0) this.broadcastState();
    return { amount: kept };
  }

  /** « Enchères »: end of the bid stage (timer or host) → the usual intro, with the question. */
  private closeBids(): void {
    const question = this.currentQuestion;
    if (!this.auction || !question) return;
    this.auction.stage = 'play';
    this.setPhase('QUESTION_INTRO', this.introMs(question));
    this.broadcastState();
    this.transport.toHost('question:show', this.showPayload());
    this.checkPause({ immediate: true });
  }

  /** « Enchères »: the bid stage is on (the question isn't shown yet). */
  private biddingNow(): boolean {
    return this.phase === 'QUESTION_INTRO' && this.auction?.stage === 'bid';
  }

  private sendBid(player: Player): void {
    const round = this.auction;
    if (!round || !player.socketId) return;
    this.transport.toSocket(player.socketId, 'auction:bid', {
      index: this.questionIndex,
      max: round.max.get(player.id) ?? 0,
      amount: bidOf(round, player.id),
    });
  }

  private enterAnswering(): void {
    const question = this.currentQuestion;
    if (!question) return;
    // « Couleurs perdues »: stage 1 = memorizing (`memoSec`).
    // « Qu'est-ce qui a disparu ? »: stage 1 = memorizing « avant » (`memoSec`).
    // « Sur la même longueur d'onde »: stage 1 = the psychic's clue (`clueTimeSec`).
    const limitMs =
      (question.type === 'COLORS' || question.type === 'MISSING'
        ? question.memoSec
        : question.type === 'WAVELENGTH'
          ? question.clueTimeSec
          : question.timeLimitSec) * 1000;
    // « Patate chaude »: the round's clock is the secret fuse, drawn now with the first holder.
    if (question.type === 'HOT_POTATO')
      this.setup = {
        ...this.setup,
        potato: startPotato(question, [...this.players.values()], this.random),
      };
    this.setPhase('ANSWERING', this.setup.potato?.fuseMs ?? limitMs);
    this.answeringStartedAt = Date.now();
    this.presentIds.clear();
    for (const p of this.players.values()) if (p.socketId) this.presentIds.add(p.id);
    this.broadcastState();
    this.sendPrompts();
    // « Patate chaude »: the TV and the remotes get the first holder's sub-question.
    if (this.setup.potato) this.sendPotatoTurn({ prompts: false });
    this.sendAnswerCount();
    this.checkPause();
    // Nobody to wait for → don't block on the timer.
    if (!this.pause && this.allAnswered()) this.finishAnswering();
  }

  private sendPrompts(): void {
    for (const p of this.players.values()) {
      if (p.socketId) this.transport.toSocket(p.socketId, 'question:prompt', this.promptPayload(p));
    }
  }

  /** End of ANSWERING (everyone answered, timer, host): the reveal — or the « Mytho ! » vote. */
  private finishAnswering(): void {
    const question = this.currentQuestion;
    const bluff = this.setup.bluff;
    const colors = this.setup.colors;
    if (this.phase === 'ANSWERING' && question?.type === 'COLORS' && colors?.stage === 'memo') {
      startColorsAnswer(colors);
      return this.startSecondStage(question.timeLimitSec * 1000);
    }
    const missing = this.setup.missing;
    if (this.phase === 'ANSWERING' && question?.type === 'MISSING' && missing?.stage === 'memo') {
      startMissingAnswer(missing);
      return this.startSecondStage(question.timeLimitSec * 1000);
    }
    if (this.phase === 'ANSWERING' && question?.type === 'BLUFF' && bluff?.stage === 'write') {
      startVote(question, bluff);
      return this.startSecondStage(question.voteTimeSec * 1000, () => this.jokers?.onBluffVote());
    }
    // « Paris sur les réponses »: the bets — unless nobody guessed (nothing to bet on: reveal).
    const wager = this.setup.wager;
    if (this.phase === 'ANSWERING' && question?.type === 'WAGER' && wager?.stage === 'guess') {
      if (wager.guesses.size > 0) {
        startBets(wager);
        return this.startSecondStage(question.betTimeSec * 1000);
      }
    }
    // « Sur la même longueur d'onde »: the guesses — unless the psychic gave no clue (reveal).
    const wavelength = this.setup.wavelength;
    if (
      this.phase === 'ANSWERING' &&
      question?.type === 'WAVELENGTH' &&
      wavelength?.stage === 'clue' &&
      wavelength.clue !== null
    ) {
      startGuesses(wavelength);
      return this.startSecondStage(question.timeLimitSec * 1000);
    }
    this.enterReveal();
  }

  /**
   * Second stage of a two-stage question (« Mytho ! » vote, « Couleurs perdues » answers): same
   * phase, new timer, so pauses, rejoins and `responseMs` work as for any question.
   */
  private startSecondStage(limitMs: number, beforePrompts?: () => void): void {
    this.setPhase('ANSWERING', limitMs);
    this.answeringStartedAt = Date.now();
    for (const p of this.players.values()) if (p.socketId) this.presentIds.add(p.id);
    this.broadcastState();
    this.transport.toHost('question:show', this.showPayload());
    beforePrompts?.();
    this.sendPrompts();
    this.sendAnswerCount();
    this.checkPause();
    if (!this.pause && this.allAnswered()) this.enterReveal();
  }

  private enterReveal(): void {
    const question = this.currentQuestion;
    if (this.phase !== 'ANSWERING' || !question) return;
    if (this.buzzer) this.recordBuzzerWrongs(this.buzzer);
    this.setPhase('REVEAL', null);
    // What the settlement changes, so that « ✅ Accepter » can score the question again (T44).
    this.settlement = Settlement.capture({
      players: this.players,
      teamScores: this.teamScores,
      teamGains: this.teamGains,
      jokers: this.jokers,
      survival: this.survival,
      questionStats: this.questionStats,
    });
    this.settleReveal(question, false);
  }

  /**
   * Scores the revealed question (points, streaks, jokers, teams, « Survie », report), then sends
   * the reveal and every result. `again`: after a host's accept, with the same random draws.
   */
  private settleReveal(question: Question, again: boolean): void {
    const accepted = this.settlement?.accepted ?? {};
    if (again) this.jokerRandom.replay();
    else this.jokerRandom.record();
    this.auction?.deltas.clear();
    const choices = choiceTexts(question);
    // « Buzzer »: nobody tapped a shape, and the type's own rules don't apply.
    const buzzer = !!question.buzzer;
    const distribution = buzzer ? [] : choices.map(() => 0);
    if (isExtraQuestion(question) && !buzzer)
      settleExtra(question, this.setup, this.players.values());
    // A poll (or another type without a right answer) leaves the streak as it is — and so does a
    // « Sur la même longueur d'onde » without a clue (nothing to guess).
    // « Patate chaude » played alone: nothing happened either.
    const poll =
      !hasRightAnswer(question.type) ||
      this.setup.wavelength?.clue === null ||
      !!this.setup.potato?.alone;
    let correctCount = 0;
    let answerCount = 0;
    for (const p of this.players.values()) {
      const a = p.answer;
      if (a) answerCount++;
      // Shape choices only (a « Mytho ! » vote is a `choiceIndex` too, among its own options);
      // « select all »: every ticked choice counts.
      for (const i of a?.choiceIndexes ?? (a?.choiceIndex != null ? [a.choiceIndex] : []))
        if (i < distribution.length) distribution[i] = (distribution[i] ?? 0) + 1;
      const correct = a?.correct ?? false;
      // « Dessine-moi »: the drawer had nothing to answer, their streak is left as it is.
      const drew = this.isDrawer(p) || this.isPsychic(p);
      // Bouclier: a wrong answer keeps the streak.
      if (!poll && !drew && (correct || !this.jokers?.savesStreak(p.id)))
        p.streak = correct ? p.streak + 1 : 0;
      // A 0-point question awards nothing, streak bonus included (the streak still counts).
      const bonus = correct && question.basePoints > 0 ? streakBonus(p.streak) : 0;
      // « Mytho ! »: + points for every player fooled by your lie, voted or not.
      const others =
        isExtraQuestion(question) && !buzzer
          ? extraBonusPoints(question, this.setup, p, this.players.values())
          : 0;
      const questionPoints = (a?.points ?? 0) + bonus + others;
      const adjusted = this.jokers?.adjustPoints(p, correct, questionPoints) ?? questionPoints;
      // « Enchères »: + / − the bid, after Double ou rien and before Voleur (excused / absent for
      // the whole question: the bid is cancelled).
      const refunded = this.excused.has(p.id) || (!this.presentIds.has(p.id) && !a);
      const pointsEarned =
        adjusted +
        (this.auction
          ? settleBid(this.auction, p.id, correct, p.totalScore + adjusted, refunded)
          : 0);
      p.totalScore += pointsEarned;
      if (correct) {
        p.correctCount++;
        correctCount++;
      }
      p.lastResult = { correct, pointsEarned, streakBonus: bonus };
    }
    this.jokers?.afterScoring(poll);
    if (this.mode === 'teams') this.scoreTeams();
    // « Survie »: hearts lost, ghosts, haunts — before the results (they rank survivors first).
    // Excused (« Continuer sans ») and absent-for-the-whole-question players keep their hearts;
    // « Buzzer »: only a wrong buzz costs one (not buzzing doesn't). « Dessine-moi »: never.
    this.survival?.settle(
      question,
      this.questionIndex,
      (p) =>
        question.type === 'DRAW' ||
        // « Sur la même longueur d'onde »: never the psychic; nobody without a clue.
        this.isPsychic(p) ||
        this.setup.wavelength?.clue === null ||
        !!this.setup.potato?.alone ||
        (buzzer ? !p.answer : this.excused.has(p.id) || (!this.presentIds.has(p.id) && !p.answer)),
    );
    this.jokerRandom.stop();
    const correctIndexes = accepted.choiceIndexes
      ? acceptedChoiceIndexes(question, accepted)
      : correctChoiceIndexes(question);
    const details = this.revealDetails(question, accepted);
    if (isMultipleAnswer(question)) details.multiple = { allFound: correctCount };
    if (hasAccepts(accepted)) details.accepted = accepted;
    if (this.auction) details.auction = auctionReveal(this.auction, this.players);
    const explanation = questionExplanation(question);
    this.questionStats.push({
      index: this.questionIndex,
      type: question.type,
      text: question.text,
      choices,
      correctIndexes,
      distribution,
      playerCount: this.players.size,
      correctCount,
      answerCount,
      details,
      explanation: explanation ?? null,
    });

    this.broadcastState();
    this.sendSurvival();
    this.reveal = {
      type: question.type,
      correctIndexes,
      distribution,
      ...details,
      ...(details.slider && { correct: details.slider.correct, margin: details.slider.margin }),
      ...(explanation && { explanation }),
      ...(revealEn(question) && { en: revealEn(question) }),
      ...((question.type === 'TYPE_ANSWER' || question.type === 'POINTLESS') &&
        !buzzer && { typedAnswers: groupTypedAnswers(this.answers(), accepted) }),
    };
    const wheels = this.jokers?.revealWheels();
    if (wheels) this.reveal.wheels = wheels;
    this.transport.toHost('question:reveal', this.reveal);
    for (const p of this.players.values()) {
      if (p.socketId) this.transport.toSocket(p.socketId, 'player:result', this.resultPayload(p));
    }
  }

  private answers(): Answer[] {
    return [...this.players.values()].flatMap((p) => (p.answer ? [p.answer] : []));
  }

  /**
   * TYPE_ANSWER: accepted + most typed answers; SLIDER: settings (with the margin the host
   * accepted), guesses, closest guess.
   */
  private revealDetails(question: Question, accepted: AcceptedAnswers): RevealDetails {
    if (this.buzzer) return { buzzer: buzzerReveal(question, this.buzzer, this.players) };
    // Earliest answers first: the first typing names a group, the fastest wins a tie.
    const answers = [...this.players.values()]
      .flatMap((player) => (player.answer ? [{ player, answer: player.answer }] : []))
      .sort((a, b) => a.answer.responseMs - b.answer.responseMs);
    if (question.type === 'TYPE_ANSWER') {
      return {
        acceptedAnswers: question.acceptedAnswers,
        topAnswers: groupTypedAnswers(this.answers(), accepted).slice(0, TOP_ANSWERS),
      };
    }
    if (question.type === 'SLIDER') {
      const slider = { ...question.slider, margin: accepted.margin ?? question.slider.margin };
      const guesses = answers.flatMap(({ player, answer }) =>
        answer.value === null
          ? []
          : [{ nickname: player.nickname, value: answer.value, avatar: player.avatar }],
      );
      const distance = (g: { value: number }) => Math.abs(g.value - slider.correct);
      let closest: (typeof guesses)[number] | undefined;
      for (const g of guesses) if (!closest || distance(g) < distance(closest)) closest = g;
      return {
        slider,
        guesses: guesses.map((g) => g.value),
        guessers: guesses.map((g) => ({ nickname: g.nickname, avatar: g.avatar })),
        ...(closest && { closest }),
      };
    }
    if (isExtraQuestion(question))
      return extraRevealDetails(question, this.setup, answers, this.players.values());
    return {};
  }

  private enterLeaderboard(): void {
    this.setPhase('LEADERBOARD', null);
    this.broadcastState();
    this.transport.toHost('leaderboard', this.standingsPayload('leaderboard'));
  }

  private enterPodium(): void {
    this.setPhase('PODIUM', null);
    this.broadcastState();
    this.transport.toAll('podium', this.standingsPayload('podium'));
  }

  // ---------- Teams ----------

  private assertTeamLobby(): void {
    if (this.mode !== 'teams')
      throw new GameError('INVALID_PAYLOAD', 'Cette partie ne se joue pas en équipes');
    if (this.phase !== 'LOBBY')
      throw new GameError('GAME_ALREADY_STARTED', 'La partie a déjà commencé');
  }

  /** Checks the teams are ready, then keeps only the teams that have players. */
  private startTeams(): void {
    const players = [...this.players.values()];
    if (players.some((p) => p.teamId === null))
      throw new GameError('TEAMS_NOT_READY', 'Chaque joueur doit avoir une équipe');
    const used = this.teamIds.filter((id) => players.some((p) => p.teamId === id));
    if (used.length < 2)
      throw new GameError('TEAMS_NOT_READY', 'Il faut des joueurs dans au moins 2 équipes');
    this.teamIds = used;
    for (const id of this.teamScores.keys()) if (!used.includes(id)) this.teamScores.delete(id);
    this.sendTeams();
  }

  /**
   * Adds this question's points to each team: the average over its members who were connected
   * when ANSWERING started (or answered anyway). A player who drops mid-question still counts
   * (0 points); one absent for the whole question doesn't drag the team down.
   */
  private scoreTeams(): void {
    for (const id of this.teamIds) {
      const points: number[] = [];
      for (const p of this.players.values()) {
        if (p.teamId !== id || (!this.presentIds.has(p.id) && !p.answer)) continue;
        points.push(p.lastResult?.pointsEarned ?? 0);
      }
      // Jokers can make a member's points negative (Double ou rien, Voleur): never below 0.
      const before = this.teamScores.get(id) ?? 0;
      const score = Math.max(0, before + teamQuestionPoints(points));
      this.teamScores.set(id, score);
      this.teamGains.set(id, score - before);
    }
  }

  private teamMembers(id: TeamId): Player[] {
    return [...this.players.values()].filter((p) => p.teamId === id);
  }

  /** The teams in play, best first; `withGains`: what each one earned on the last question. */
  private rankedTeams(withGains = false): RankedTeam[] {
    return rankTeams(
      this.teamIds.map((id) => {
        const gained = withGains ? this.teamGains.get(id) : undefined;
        return {
          id,
          name: TEAM_NAMES[id],
          score: this.teamScores.get(id) ?? 0,
          playerCount: this.teamMembers(id).length,
          ...(gained !== undefined && { gained }),
        };
      }),
    ).map(({ team }) => team);
  }

  /**
   * `leaderboard` (after a question) also tells what each player / team earned on that question
   * (`gained`, T41); `podium` doesn't. Both list everyone (up to LEADERBOARD_SIZE): the podium
   * shows the top 3, then the rest of the final ranking (T66).
   */
  private standingsPayload(kind: 'leaderboard' | 'podium'): StandingsPayload {
    const leaderboard = kind === 'leaderboard' && this.questionIndex >= 0;
    const jokers = this.withJokers && kind === 'leaderboard' ? this.jokers : null;
    const survival = this.survival;
    const top = this.ranked(this.players.values())
      .slice(0, LEADERBOARD_SIZE)
      .map(({ player }): RankedPlayer => {
        const info = jokers?.leaderboardInfo(player.id);
        return {
          nickname: player.nickname,
          avatar: player.avatar,
          score: player.totalScore,
          // Didn't answer / absent: +0. A player's points never move between REVEAL and here.
          ...(leaderboard && { gained: player.lastResult?.pointsEarned ?? 0 }),
          ...(info && { jokers: info }),
          ...(survival && { survival: survival.info(player.id) }),
        };
      });
    return this.mode === 'teams' ? { top, teams: this.rankedTeams(leaderboard) } : { top };
  }

  /** « Survie » only: everyone's hearts, to everyone by default. */
  private sendSurvival(send?: Send): void {
    this.survival?.send(send);
  }

  /** Team mode only: teams + members, to everyone by default. */
  private sendTeams(send: Send = this.transport.toAll.bind(this.transport)): void {
    if (this.mode !== 'teams') return;
    const payload: LobbyTeamsPayload = {
      teams: this.teamIds.map((id) => ({
        id,
        name: TEAM_NAMES[id],
        members: this.teamMembers(id).map(lobbyMember),
      })),
    };
    send('lobby:teams', payload);
  }

  // ---------- Helpers ----------

  private onAnswersChanged(): void {
    this.sendAnswerCount();
    const round = this.buzzer;
    if (round) {
      // « Buzzer »: only a right answer or the timer ends it; nobody left to buzz (e.g. after a
      // kick) → everyone can buzz again.
      if (round.locked.length > 0 && this.everyoneLockedOut(round)) {
        round.locked = [];
        this.broadcastState();
      }
      return;
    }
    if (!this.allAnswered()) return;
    const q = this.currentQuestion;
    // The last answers can still be cancelled for a moment (T43).
    if (
      this.phase === 'ANSWERING' &&
      q &&
      answerCancellable(q.type, q.buzzer) &&
      this.allAnsweredGraceMs > 0
    )
      this.startAllAnsweredTimer();
    else this.finishAnswering();
  }

  /** Everyone answered: reveal after the grace (2 s), unless an answer is cancelled. */
  private startAllAnsweredTimer(): void {
    if (this.allAnsweredTimer) return;
    this.allAnsweredTimer = setTimeout(() => {
      this.allAnsweredTimer = null;
      // Paused meanwhile: the end of the pause reveals (`endPause`).
      if (this.phase === 'ANSWERING' && !this.pause && this.allAnswered()) this.finishAnswering();
    }, this.allAnsweredGraceMs);
  }

  private clearAllAnsweredTimer(): void {
    if (this.allAnsweredTimer) clearTimeout(this.allAnsweredTimer);
    this.allAnsweredTimer = null;
  }

  /**
   * First stage stored without scoring: « Mytho ! » lies, « Paris sur les réponses » guesses —
   * what the question waits for then (null otherwise).
   */
  private stageOneAnswers(): ReadonlyMap<string, unknown> | null {
    if (this.setup.bluff?.stage === 'write') return this.setup.bluff.lies;
    if (this.setup.wager?.stage === 'guess') return this.setup.wager.guesses;
    return null;
  }

  /** Has the player done what the current stage asks (answer, or lie / guess in stage 1)? */
  private hasAnswered(p: Player): boolean {
    const wavelength = this.setup.wavelength;
    if (wavelength?.stage === 'clue')
      return p.id === wavelength.psychicId && wavelength.clue !== null;
    const stageOne = this.stageOneAnswers();
    return stageOne ? stageOne.has(p.id) : !!p.answer;
  }

  /** Is the current question still waiting for this player? */
  private isAwaited(p: Player, copying = new Set<string>()): boolean {
    // « Patate chaude »: only the holder has something to do.
    const potato = this.phase === 'ANSWERING' ? this.setup.potato : undefined;
    if (potato) return p.id === potato.holderId && (p.socketId !== null || !this.excused.has(p.id));
    // « Sur la même longueur d'onde », stage 1: only the psychic has something to do (the clue).
    const wavelength = this.setup.wavelength;
    if (wavelength?.stage === 'clue')
      return (
        p.id === wavelength.psychicId &&
        wavelength.clue === null &&
        (p.socketId !== null || !this.excused.has(p.id))
      );
    const stageOne = this.stageOneAnswers();
    if (stageOne) return !stageOne.has(p.id) && (p.socketId !== null || !this.excused.has(p.id));
    if (this.phase === 'ANSWERING' && p.answer) return false;
    // « Buzzer »: a player who answered wrong can't buzz for now (no pause for them).
    if (this.buzzer?.locked.includes(p.id)) return false;
    // Copieur: answers when the target does (target gone / copy loop: nothing to wait for).
    const target = this.jokers?.copyTargetOf(p.id);
    if (target !== undefined) {
      if (!target || copying.has(p.id)) return false;
      return this.isAwaited(target, copying.add(p.id));
    }
    // Excused players (« Continuer sans ») are awaited again only once they are back.
    return p.socketId !== null || !this.excused.has(p.id);
  }

  /** Everyone answered, except the players the host continued without (and the drawer). */
  private allAnswered(): boolean {
    // « Patate chaude »: only the fuse (or the host) ends a round — unless nobody holds the bomb.
    if (this.phase === 'ANSWERING' && this.setup.potato) return this.setup.potato.holderId === null;
    for (const p of this.players.values())
      if (!this.isDrawer(p) && !this.isGuessingPsychic(p) && this.isAwaited(p)) return false;
    return true;
  }

  /**
   * « Dessine-moi »: the drawer has nothing to answer (left out of « all answered » and of the
   * answer count), but the game still waits for them when they drop (nobody could draw).
   */
  private isDrawer(p: Player): boolean {
    return this.setup.draw?.drawerId === p.id;
  }

  /** « Sur la même longueur d'onde »: the player who sees the target and gives the clue. */
  private isPsychic(p: Player): boolean {
    return this.setup.wavelength?.psychicId === p.id;
  }

  /**
   * « Sur la même longueur d'onde », stage 2: like the drawer, the psychic has nothing to answer
   * (left out of « all answered » and of the count), but is still awaited when they drop.
   */
  private isGuessingPsychic(p: Player): boolean {
    return this.setup.wavelength?.stage === 'guess' && this.isPsychic(p);
  }

  // ---------- Pause ----------

  private isTimedPhase(): boolean {
    return this.phase === 'QUESTION_INTRO' || this.phase === 'ANSWERING';
  }

  /** Offline players the current timed phase is waiting for. */
  private awaitedOffline(): Player[] {
    return [...this.players.values()].filter(
      // A copier answers by itself: no need to wait for its phone.
      (p) => p.socketId === null && this.isAwaited(p) && !this.jokers?.copyTargetOf(p.id),
    );
  }

  /** Someone still looks at the game: a TV, a remote or a player's phone. */
  get someoneConnected(): boolean {
    return (
      this.hostSockets.size > 0 ||
      this.remoteSockets.size > 0 ||
      [...this.players.values()].some((p) => p.socketId !== null)
    );
  }

  private hostMissing(): boolean {
    return this.hostGoneSince !== null;
  }

  /**
   * Re-evaluates the pause after anything that changes who is connected or awaited: pauses
   * (once the grace period of the earliest drop is over, or right away with `immediate`),
   * updates the waiting list, starts / cancels the resume countdown.
   */
  private checkPause({ immediate = false } = {}): void {
    this.clearGraceTimer();
    if (!this.isTimedPhase()) return;
    const missing = this.awaitedOffline();
    const someoneMissing = missing.length > 0 || this.hostMissing() || this.hostPause;
    const pause = this.pause;
    if (pause) {
      if (someoneMissing && pause.resumeAt !== null) {
        this.clearResumeTimer();
        pause.resumeAt = null;
      }
      this.broadcastState(); // new waiting list
      if (!someoneMissing && pause.resumeAt === null) this.startResumeCountdown(pause);
      return;
    }
    if (!someoneMissing) return;
    const since = Math.min(
      ...missing.map((p) => p.offlineSince ?? Date.now()),
      this.hostGoneSince ?? Infinity,
      this.hostPause ? Date.now() : Infinity,
    );
    const graceLeft = since + PAUSE_GRACE_MS - Date.now();
    if (immediate || graceLeft <= 0) this.enterPause(since);
    else this.graceTimer = setTimeout(() => this.checkPause(), graceLeft);
  }

  /** Freezes the timer at its value at `since` (the grace period is given back). */
  private enterPause(since: number): void {
    const now = Date.now();
    const frozenAt = Math.min(now, Math.max(since, this.phaseStartedAt));
    this.clearTimer();
    this.pause = {
      since: now,
      frozenAt,
      // « Buzzer »: the clock was already frozen by the player who has the hand.
      remainingMs: this.hold?.remainingMs ?? Math.max(0, (this.phaseEndsAt ?? now) - frozenAt),
      resumeAt: null,
    };
    this.broadcastState();
  }

  private startResumeCountdown(pause: Pause): void {
    pause.resumeAt = Date.now() + RESUME_COUNTDOWN_MS;
    this.sendResuming();
    this.resumeTimer = setTimeout(() => this.endPause(), RESUME_COUNTDOWN_MS);
  }

  /** The countdown is over: the timer goes on from its frozen value. */
  private endPause(): void {
    const pause = this.pause;
    if (!pause) return;
    this.clearPause();
    const now = Date.now();
    if (this.phase === 'ANSWERING') {
      this.answeringStartedAt += now - pause.frozenAt;
      // The game waited for them: everyone connected now had the whole question (team averages).
      for (const p of this.players.values()) if (p.socketId) this.presentIds.add(p.id);
    }
    if (this.hold) {
      // « Buzzer »: still answering out loud, the clock stays frozen until the host judges.
      this.hold.remainingMs = pause.remainingMs;
      return this.broadcastState();
    }
    this.phaseEndsAt = now + pause.remainingMs;
    this.timer = setTimeout(() => this.onPhaseTimeout(), pause.remainingMs);
    this.broadcastState();
    if (this.phase === 'ANSWERING' && this.allAnswered()) this.finishAnswering();
  }

  private sendResuming(send: Send = this.transport.toAll.bind(this.transport)): void {
    const resumeAt = this.pause?.resumeAt;
    if (resumeAt != null) send('game:resuming', { inMs: Math.max(0, resumeAt - Date.now()) });
  }

  private pausePayload(pause: Pause): GamePause {
    return {
      waitingFor: this.awaitedOffline().map(lobbyMember),
      hostMissing: this.hostMissing(),
      sinceMs: Date.now() - pause.since,
      ...(this.hostPause && { byHost: true as const }),
    };
  }

  private sendRemoteStatus(send: Send = this.transport.toHost.bind(this.transport)): void {
    send('remote:status', { remotes: this.remoteSockets.size });
  }

  /** The current question's answer for the remotes (none outside a question). */
  private remoteAnswerPayload(): RemoteAnswerPayload | null {
    const q = this.currentQuestion;
    if (!q || this.phase === 'LOBBY' || this.phase === 'PODIUM' || this.phase === 'ENDED')
      return null;
    const explanation = questionExplanation(q);
    return {
      index: this.questionIndex,
      answer:
        q.type === 'HOT_POTATO' && this.setup.potato
          ? potatoRemoteAnswer(q, this.setup.potato)
          : answerText(q, this.setup.draw?.word, this.setup.colors?.colors, this.setup.wavelength),
      ...((q.type === 'PIN' || q.type === 'MISSING') &&
        q.imageUrl && { pin: { imageUrl: q.imageUrl, zone: q.zone } }),
      ...(explanation && { explanation }),
    };
  }

  /** End of the QUESTION_INTRO / ANSWERING timer — unless someone dropped during the grace. */
  private onPhaseTimeout(): void {
    this.timer = null;
    if (this.awaitedOffline().length > 0 || this.hostMissing()) {
      this.checkPause({ immediate: true });
      if (this.pause) return;
    }
    if (this.biddingNow()) this.closeBids();
    else if (this.phase === 'QUESTION_INTRO') this.enterAnswering();
    else if (this.phase === 'ANSWERING') this.finishAnswering();
  }

  private clearPause(): void {
    this.clearGraceTimer();
    this.clearResumeTimer();
    this.pause = null;
  }

  private clearGraceTimer(): void {
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = null;
  }

  private clearResumeTimer(): void {
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    this.resumeTimer = null;
  }

  // ---------- Payloads ----------

  private sendAnswerCount(send: Send = this.transport.toHost.bind(this.transport)): void {
    let answered = 0;
    let total = 0;
    for (const p of this.players.values()) {
      if (this.isDrawer(p) || this.isGuessingPsychic(p)) continue;
      const done = this.hasAnswered(p);
      if (done) answered++;
      if (done || this.isAwaited(p)) total++;
    }
    send('answer:count', { answered, total });
  }

  private sendLobbyPlayers(send: Send = this.transport.toHost.bind(this.transport)): void {
    send('lobby:players', {
      players: [...this.players.values()].map((p) => ({
        ...lobbyMember(p),
        ...(p.teamId !== null && { teamId: p.teamId }),
        ...(p.socketId === null && { offline: true as const }),
      })),
    });
  }

  private showPayload(): QuestionShowPayload {
    const q = this.currentQuestion!;
    const show = this.showPayloadOf(q);
    if (!hasEnglish(q)) return show;
    // T70: the same question in English (shuffles and stages are the game's, so they match).
    const en = this.showPayloadOf(englishQuestion(q));
    return {
      ...show,
      en: {
        text: en.text,
        choices: en.choices,
        ...(en.items && { items: en.items }),
        ...(en.slider && { slider: en.slider }),
        ...(en.buzzer && { buzzer: en.buzzer }),
        ...(en.match && { match: en.match }),
        ...(en.wager && { wager: en.wager }),
        ...(en.auction && { auction: en.auction }),
      },
    };
  }

  private showPayloadOf(q: Question): QuestionShowPayload {
    return {
      index: this.questionIndex,
      type: q.type,
      text: q.text,
      ...(q.imageUrl ? { imageUrl: q.imageUrl } : {}),
      // « Buzzer »: the question without its choices, and the answer for the host to judge.
      choices: q.buzzer ? [] : choiceTexts(q),
      timeLimitSec: q.timeLimitSec,
      ...(q.buzzer && { buzzer: { answer: buzzerAnswer(q) } }),
      ...(q.type === 'SLIDER' && !q.buzzer && { slider: sliderPrompt(q.slider) }),
      ...(isMultipleAnswer(q) && { multiple: true as const }),
      // The explanation gives the answer away: only in `question:reveal`.
      // Media are for the shared screen only: the prompt below never carries them.
      ...(q.audio && { audio: q.audio, ...(q.audioOnReveal && { audioOnReveal: true as const }) }),
      ...(q.imageUrl &&
        q.imageEffect &&
        q.imageEffect !== 'none' && { imageEffect: q.imageEffect }),
      // ORDER au buzzer keeps its (shuffled) items: they are needed to say the order.
      ...(isExtraQuestion(q) && extraShowFields(q, this.setup, this.players.values())),
      ...(this.auction && {
        auction: q.auctionTopic?.trim()
          ? { topic: q.auctionTopic.trim() }
          : this.auction.topic
            ? { topic: this.auction.topic }
            : {},
      }),
    };
  }

  /** What the phones need to answer — never the question text nor the answer. */
  private promptPayload(player: Player): QuestionPromptPayload {
    const q = this.currentQuestion!;
    const prompt = this.promptPayloadOf(q, player);
    if (!hasEnglish(q) || !(q.type === 'ORDER' || q.type === 'MATCH' || q.type === 'SLIDER'))
      return prompt;
    // T70: what a phone in English shows differently (items, columns, unit).
    const en = this.promptPayloadOf(englishQuestion(q), player);
    return {
      ...prompt,
      en: {
        ...(en.items && { items: en.items }),
        ...(en.match && { match: en.match }),
        ...(en.slider && { slider: en.slider }),
      },
    };
  }

  private promptPayloadOf(q: Question, player: Player): QuestionPromptPayload {
    const prompt: QuestionPromptPayload = {
      index: this.questionIndex,
      type: q.type,
      timeLimitSec: q.timeLimitSec,
    };
    if (q.buzzer) prompt.buzzer = true;
    else if (q.type === 'SLIDER')
      prompt.slider = {
        ...sliderPrompt(q.slider),
        ...(this.sliderStartValue !== null && { start: this.sliderStartValue }),
      };
    else if (q.type === 'TYPE_ANSWER') prompt.maxLength = TYPE_ANSWER_MAX_LENGTH;
    else if (isExtraQuestion(q))
      Object.assign(prompt, extraPromptFields(q, this.setup, this.players.values(), player.id));
    else {
      prompt.choiceCount = q.choices.length;
      if (isMultipleAnswer(q)) prompt.multiple = true;
    }
    return prompt;
  }

  private resultPayload(player: Player): PlayerResultPayload {
    const q = this.currentQuestion;
    const ranked = this.ranked(this.players.values());
    const rank = ranked.find((r) => r.player === player)?.rank ?? ranked.length;
    const team =
      player.teamId === null
        ? undefined
        : rankTeams(this.rankedTeams()).find((t) => t.team.id === player.teamId);
    const jokers = this.jokers?.results(player.id);
    const explanation = q && questionExplanation(q);
    const explanationEn = q?.en?.explanation?.trim();
    return {
      correct: player.lastResult?.correct ?? false,
      pointsEarned: player.lastResult?.pointsEarned ?? 0,
      streak: player.streak,
      streakBonus: player.lastResult?.streakBonus ?? 0,
      totalScore: player.totalScore,
      rank,
      ...(team && { team: { id: team.team.id, score: team.team.score, rank: team.rank } }),
      ...(q && !hasRightAnswer(q.type) && { poll: true as const }),
      ...(q && this.buzzer && { buzzer: buzzerResult(q, this.buzzer, player, this.players) }),
      ...(q &&
        isExtraQuestion(q) &&
        !q.buzzer &&
        extraResultFields(q, player, this.setup, this.players.values())),
      ...(q?.type === 'SLIDER' &&
        !q.buzzer && {
          correctValue: q.slider.correct,
          ...(player.answer?.value != null && { yourValue: player.answer.value }),
        }),
      ...(q &&
        isMultipleAnswer(q) && {
          multiple: {
            correctIndexes: correctChoiceIndexes(q),
            ...(player.answer?.choiceIndexes && { yours: player.answer.choiceIndexes }),
          },
        }),
      ...(jokers && { jokers }),
      ...(this.survival && { survival: this.survival.resultFields(player.id) }),
      ...(explanation && { explanation }),
      ...(explanationEn && { explanationEn }),
      ...(this.phase === 'REVEAL' &&
        this.settlement?.acceptedIds.has(player.id) && { accepted: true as const }),
      ...(this.auction && {
        auction: {
          bid: bidOf(this.auction, player.id),
          delta: this.auction.deltas.get(player.id)?.delta ?? 0,
        },
      }),
    };
  }

  /** « Dessine-moi »: the whole drawing so far (rejoins). */
  private drawingPayload(): DrawStrokesPayload {
    return { index: this.questionIndex, clear: true, strokes: this.setup.draw?.strokes ?? [] };
  }

  private broadcastState(): void {
    this.transport.toAll('game:state', this.statePayload());
  }

  /** Also ends any pause (`next()` / `end()` during a pause skip it). */
  private setPhase(phase: GamePhase, durationMs: number | null): void {
    this.clearTimer();
    this.clearPause();
    this.hostPause = false;
    this.hold = null;
    this.phase = phase;
    this.phaseStartedAt = Date.now();
    this.phaseEndsAt = durationMs === null ? null : Date.now() + durationMs;
    if (durationMs !== null) this.timer = setTimeout(() => this.onPhaseTimeout(), durationMs);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.clearAllAnsweredTimer();
  }

  private touch(): void {
    this.lastActivityAt = Date.now();
  }
}

const lobbyMember = ({ id, nickname, avatar }: Player): LobbyMember => ({ id, nickname, avatar });

const sliderPrompt = ({ min, max, step, unit }: SliderSettings): SliderPrompt => ({
  min,
  max,
  step,
  ...(unit && { unit }),
});

/** Checks the answer kind matches the question, then whether it is right and its points. */
function judgeAnswer(
  q: ClassicQuestion,
  given: AnswerInput,
  timePoints: number,
): Omit<Answer, 'responseMs'> {
  const none = { choiceIndex: null, text: null, value: null };
  const invalid = (message: string) => new GameError('INVALID_PAYLOAD', message);
  switch (q.type) {
    case 'MCQ':
    case 'TRUE_FALSE':
    case 'POLL': {
      if (q.type === 'MCQ' && isMultipleAnswer(q)) return judgeMultiple(q, given, timePoints);
      if ('choiceIndexes' in given) throw invalid('Une seule réponse possible ici');
      if (!('choiceIndex' in given)) throw invalid('Cette question attend un choix');
      const i = given.choiceIndex;
      if (!q.choices[i]) throw invalid('Choix invalide');
      const correct = q.type !== 'POLL' && q.choices[i]!.isCorrect;
      return { ...none, choiceIndex: i, correct, points: correct ? timePoints : 0 };
    }
    case 'TYPE_ANSWER': {
      if (!('text' in given)) throw invalid('Cette question attend une réponse écrite');
      const text = given.text.trim().slice(0, TYPE_ANSWER_MAX_LENGTH);
      const correct = matchesAnswer(text, allAcceptedAnswers(q), q.typoTolerance);
      return { ...none, text, correct, points: correct ? timePoints : 0 };
    }
    case 'SLIDER': {
      if (!('value' in given)) throw invalid('Cette question attend un nombre');
      const { min, max, correct, margin } = q.slider;
      if (given.value < min || given.value > max) throw invalid('Valeur hors limites');
      return {
        ...none,
        value: given.value,
        ...sliderPoints(timePoints, given.value, correct, margin),
      };
    }
  }
}

/**
 * « Select all » MCQ: `choiceIndexes` (every ticked choice); right only when it is exactly the set
 * of right choices — no partial points.
 */
function judgeMultiple(
  q: Extract<Question, { type: 'MCQ' }>,
  given: AnswerInput,
  timePoints: number,
): Omit<Answer, 'responseMs'> {
  if (!('choiceIndexes' in given))
    throw new GameError('INVALID_PAYLOAD', 'Coche tes réponses puis valide');
  const ticked = [...new Set(given.choiceIndexes)].sort((a, b) => a - b);
  if (ticked.length !== given.choiceIndexes.length || ticked.some((i) => !q.choices[i]))
    throw new GameError('INVALID_PAYLOAD', 'Choix invalide');
  const right = correctChoiceIndexes(q);
  const correct = ticked.length === right.length && ticked.every((i, k) => i === right[k]);
  return {
    choiceIndex: null,
    choiceIndexes: ticked,
    text: null,
    value: null,
    correct,
    points: correct ? timePoints : 0,
  };
}

/** T70: the English texts of a reveal (what differs from the French). */
function revealEn(q: Question): RevealEn | undefined {
  if (!hasEnglish(q)) return undefined;
  const en = englishQuestion(q);
  const explanation = q.en?.explanation?.trim();
  const out: RevealEn = {
    ...(explanation && { explanation }),
    ...(en.type === 'TYPE_ANSWER' && { acceptedAnswers: en.acceptedAnswers }),
    ...(en.type === 'ORDER' && { items: en.items }),
    ...(en.type === 'BLUFF' && en.truth !== (q as typeof en).truth && { truth: en.truth }),
  };
  return Object.keys(out).length > 0 ? out : undefined;
}
