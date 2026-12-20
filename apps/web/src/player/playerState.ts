import {
  answerCancellable,
  mergeStrokes,
  type AnswerInput,
  type AuctionBidPayload,
  type AuctionStatus,
  type AvatarId,
  type BuzzerStatus,
  type DrawStatus,
  type ListFoundItem,
  type DrawStroke,
  type DrawStrokesPayload,
  type ErrorCode,
  type GameMode,
  type QuizTheme,
  type GamePause,
  type GamePhase,
  type GameStatePayload,
  type JokerUsedPayload,
  type LobbyTeamsPayload,
  type PlayerJokersPayload,
  type PlayerResultPayload,
  type QuestionPromptPayload,
  type RankedPlayer,
  type RankedTeam,
  type SurvivalPlayer,
  type SurvivalStatePayload,
  type EveningStanding,
  TEAM_NAMES,
} from '@lbq/shared';
import { isEnglish, tr } from '../lib/i18n';

/** Everything the phone knows about the game. Pure data, driven by server events. */
export interface PlayerState {
  connected: boolean;
  /** Quiz number in this room (T48 « Enchaîner un quiz », `game:state.round`, 1 = first). */
  round: number;
  /** null until the first `game:state` arrives (after join / rejoin). */
  phase: GamePhase | null;
  mode: GameMode;
  /** TV theme (T40, `game:state.theme`): the waiting screens follow it. */
  theme: QuizTheme;
  /** Title of the quiz (T47, `game:state.quizTitle`), '' until known. */
  quizTitle: string;
  /** T70: the title in English ('' = none). */
  quizTitleEn: string;
  /** « 🌙 Classement de la soirée » (T66): 2nd chained quiz on, lobby and podium only. */
  evening: EveningStanding[] | null;
  /** « 🧪 Tester » (T66): a test game from the editor, not saved. */
  test: boolean;
  /** « 📱 Sans TV » (T69): no TV, this phone shows the question too. */
  phones: boolean;
  /** « Sans TV »: the players are remote (each phone plays the sound clips). */
  remote: boolean;
  /** T68: the quiz's background picture, or null (the theme's background). */
  background: string | null;
  questionIndex: number;
  totalQuestions: number;
  prompt: QuestionPromptPayload | null;
  /** Local-clock deadline of the ANSWERING phase (derived from `remainingMs`, no clock skew). */
  answeringEndsAt: number | null;
  /** The game is paused (someone lost the connection): timer frozen. */
  paused: GamePause | null;
  /** While paused: the frozen time left in the phase. */
  frozenMs: number | null;
  /** Local-clock end of the 3-2-1 countdown before resuming (`game:resuming`). */
  resumeAt: number | null;
  /** « Buzzer » question: who has the hand (timer frozen meanwhile), who answered wrong. */
  buzzer: BuzzerStatus | null;
  /** « Dessine-moi » question: who draws, who already found the word (`game:state.draw`). */
  draw: DrawStatus | null;
  /**
   * « Dessine-moi », the drawer: the drawing the server has (sent back on rejoin), with a
   * counter that changes on every full re-send so the canvas redraws it.
   */
  drawing: { index: number; strokes: DrawStroke[]; version: number } | null;
  /**
   * « Select all » question (`prompt.multiple`): the shapes ticked so far (sorted), for
   * `questionIndex` only; sent with « Valider ».
   */
  selection: { questionIndex: number; indexes: number[] } | null;
  /** What the player answered (choice, text or slider value), for `questionIndex` only. */
  myAnswer: ({ questionIndex: number } & AnswerInput) | null;
  /**
   * The answer just cancelled (« Annuler ma réponse »), to pre-fill the answer screen with it
   * (order, text, slider value, pin), for `questionIndex` only.
   */
  cancelled: ({ questionIndex: number } & AnswerInput) | null;
  /** « Annuler ma réponse » (T43): cancels left on `questionIndex` (absent: none used yet). */
  cancels: { questionIndex: number; left: number } | null;
  result: (PlayerResultPayload & { questionIndex: number }) | null;
  nickname: string;
  /** Own avatar (null until known: old session without it). */
  avatar: AvatarId | null;
  /** Own player id, to find our team in `teams`. */
  playerId: string;
  totalScore: number;
  /** Team mode: teams and their members (`lobby:teams`). */
  teams: LobbyTeamsPayload['teams'];
  podium: RankedPlayer[] | null;
  podiumTeams: RankedTeam[];
  kicked: boolean;
  /** Fatal: the session can't be resumed (game gone, unknown token…). */
  lost: ErrorCode | null;
  /** The game is played with jokers (`game:state.jokers`). */
  jokerGame: boolean;
  /** « Mytho ! »: the lie sent while writing (for `questionIndex` only). */
  lie: { questionIndex: number; text: string } | null;
  /** Own jokers: hand + effects on the current question (`joker:state`). */
  jokers: PlayerJokersPayload | null;
  /** Last joker played by anyone (toast), with the local time it arrived. */
  jokerNews: (JokerUsedPayload & { at: number }) | null;
  /** « Survie »: everyone's hearts (`survival:state`). */
  survival: SurvivalStatePayload | null;
  /** « Enchères » (T64, `game:state.auction`): the bid stage, the topic. */
  auction: AuctionStatus | null;
  /** « Enchères »: this phone's max and bid (`auction:bid`, the `player:bid` ack). */
  bid: { questionIndex: number; max: number; amount: number } | null;
}

export type PlayerAction =
  | { type: 'connection'; connected: boolean }
  | {
      type: 'session';
      playerId: string;
      nickname: string;
      avatar?: AvatarId;
      totalScore: number;
    }
  | { type: 'teams'; payload: LobbyTeamsPayload }
  | { type: 'state'; payload: GameStatePayload; now: number }
  | { type: 'resuming'; inMs: number; now: number }
  | { type: 'prompt'; payload: QuestionPromptPayload; now: number }
  | { type: 'toggleChoice'; questionIndex: number; choiceIndex: number }
  | { type: 'answer'; questionIndex: number; answer: AnswerInput }
  | { type: 'answerRejected'; questionIndex: number }
  | { type: 'answerCancelled'; questionIndex: number; cancelsLeft: number }
  | { type: 'result'; payload: PlayerResultPayload }
  | { type: 'podium'; top: RankedPlayer[]; teams?: RankedTeam[] }
  | { type: 'kicked' }
  | { type: 'lost'; code: ErrorCode }
  | { type: 'lie'; questionIndex: number; text: string | null }
  | { type: 'listFound'; questionIndex: number; item: ListFoundItem }
  | { type: 'wagerGuess'; questionIndex: number; value: number | null }
  | { type: 'jokers'; payload: PlayerJokersPayload }
  | { type: 'jokerUsed'; payload: JokerUsedPayload; now: number }
  | { type: 'survival'; payload: SurvivalStatePayload }
  | { type: 'drawStrokes'; payload: DrawStrokesPayload }
  | { type: 'auctionBid'; payload: AuctionBidPayload }
  | { type: 'bidPlaced'; questionIndex: number; amount: number };

export const initialPlayerState: PlayerState = {
  connected: false,
  round: 1,
  phase: null,
  mode: 'solo',
  theme: 'classic',
  quizTitle: '',
  quizTitleEn: '',
  evening: null,
  test: false,
  phones: false,
  remote: false,
  background: null,
  questionIndex: -1,
  totalQuestions: 0,
  prompt: null,
  answeringEndsAt: null,
  paused: null,
  frozenMs: null,
  resumeAt: null,
  buzzer: null,
  draw: null,
  drawing: null,
  selection: null,
  myAnswer: null,
  cancelled: null,
  cancels: null,
  result: null,
  nickname: '',
  avatar: null,
  playerId: '',
  totalScore: 0,
  teams: [],
  podium: null,
  podiumTeams: [],
  kicked: false,
  lost: null,
  jokerGame: false,
  lie: null,
  jokers: null,
  jokerNews: null,
  survival: null,
  auction: null,
  bid: null,
};

export function playerReducer(state: PlayerState, action: PlayerAction): PlayerState {
  switch (action.type) {
    case 'connection':
      return { ...state, connected: action.connected };

    case 'session':
      return {
        ...state,
        playerId: action.playerId,
        nickname: action.nickname,
        avatar: action.avatar ?? state.avatar,
        totalScore: action.totalScore,
      };

    case 'teams':
      return { ...state, teams: action.payload.teams };

    case 'state': {
      const round = action.payload.round ?? 1;
      if (round !== state.round && state.phase !== null) {
        // The host chained another quiz (T48): same room, same player, everything else is new.
        state = {
          ...initialPlayerState,
          round,
          connected: state.connected,
          playerId: state.playerId,
          nickname: state.nickname,
          avatar: state.avatar,
        };
      }
      const { phase, mode, questionIndex, totalQuestions, remainingMs } = action.payload;
      const paused = action.payload.paused ?? null;
      const buzzer = action.payload.buzzer ?? null;
      // Paused, or a player answering out loud (« Buzzer »): the timer doesn't move.
      const frozen = !!paused || !!buzzer?.holder;
      const sameQuestion = questionIndex === state.questionIndex;
      let answeringEndsAt = sameQuestion ? state.answeringEndsAt : null;
      if (phase === 'ANSWERING' && remainingMs !== undefined && !frozen) {
        answeringEndsAt = action.now + remainingMs;
      }
      // Someone (still / again) missing: no countdown. Everyone back: keep the countdown.
      const waiting = paused && (paused.waitingFor.length > 0 || paused.hostMissing);
      return {
        ...state,
        round,
        paused,
        buzzer,
        draw: action.payload.draw ?? null,
        auction: action.payload.auction ?? null,
        frozenMs: frozen ? (remainingMs ?? null) : null,
        resumeAt: paused && !waiting ? state.resumeAt : null,
        phase,
        mode,
        theme: action.payload.theme ?? 'classic',
        quizTitle: action.payload.quizTitle ?? state.quizTitle,
        quizTitleEn: action.payload.quizTitleEn ?? state.quizTitleEn,
        jokerGame: !!action.payload.jokers,
        evening: action.payload.evening ?? null,
        test: !!action.payload.test,
        phones: action.payload.screen === 'phones',
        remote: action.payload.where === 'remote',
        background: action.payload.background ?? null,
        questionIndex,
        totalQuestions,
        answeringEndsAt,
        prompt: state.prompt?.index === questionIndex ? state.prompt : null,
        myAnswer: state.myAnswer?.questionIndex === questionIndex ? state.myAnswer : null,
        selection: state.selection?.questionIndex === questionIndex ? state.selection : null,
        // Keep the last result through LEADERBOARD / PODIUM; drop it once a new question starts.
        result: sameQuestion || phase === 'PODIUM' || phase === 'ENDED' ? state.result : null,
      };
    }

    case 'auctionBid': {
      const { index, max, amount } = action.payload;
      return { ...state, bid: { questionIndex: index, max, amount } };
    }

    case 'bidPlaced':
      return state.bid?.questionIndex === action.questionIndex
        ? { ...state, bid: { ...state.bid, amount: action.amount } }
        : state;

    case 'resuming':
      return state.paused ? { ...state, resumeAt: action.now + action.inMs } : state;

    case 'prompt': {
      const p = action.payload;
      const isCurrent = p.index === state.questionIndex;
      return {
        ...state,
        prompt: p,
        questionIndex: p.index,
        // `game:state` remainingMs is more accurate; fall back to the full time limit.
        answeringEndsAt:
          isCurrent && (state.answeringEndsAt !== null || state.frozenMs !== null)
            ? state.answeringEndsAt
            : action.now + p.timeLimitSec * 1000,
        myAnswer: state.myAnswer?.questionIndex === p.index ? state.myAnswer : null,
        selection: state.selection?.questionIndex === p.index ? state.selection : null,
        result: isCurrent ? state.result : null,
        // « Mytho ! »: after a rejoin the server tells which lie it already has.
        lie:
          p.bluff?.stage === 'write' && p.bluff.lie
            ? { questionIndex: p.index, text: p.bluff.lie }
            : state.lie?.questionIndex === p.index
              ? state.lie
              : null,
      };
    }

    case 'lie':
      return {
        ...state,
        lie:
          action.text === null ? null : { questionIndex: action.questionIndex, text: action.text },
      };

    case 'listFound': {
      // « Liste chrono »: what this phone found is kept in the prompt (a rejoin sends it back).
      const list = state.prompt?.index === action.questionIndex ? state.prompt.list : undefined;
      if (!list || list.found.some((f) => f.index === action.item.index)) return state;
      return {
        ...state,
        prompt: { ...state.prompt!, list: { ...list, found: [...list.found, action.item] } },
      };
    }

    case 'wagerGuess': {
      // « Paris sur les réponses »: the guess sent (or « Changer » = null) is kept in the prompt,
      // like the server's own copy after a rejoin.
      const wager = state.prompt?.index === action.questionIndex ? state.prompt.wager : undefined;
      if (wager?.stage !== 'guess') return state;
      const { guess: _old, ...rest } = wager;
      return {
        ...state,
        prompt: {
          ...state.prompt!,
          wager: action.value === null ? rest : { ...rest, guess: action.value },
        },
      };
    }

    case 'toggleChoice': {
      if (state.myAnswer?.questionIndex === action.questionIndex) return state; // already sent
      const current =
        state.selection?.questionIndex === action.questionIndex ? state.selection.indexes : [];
      const indexes = current.includes(action.choiceIndex)
        ? current.filter((i) => i !== action.choiceIndex)
        : [...current, action.choiceIndex].sort((a, b) => a - b);
      return { ...state, selection: { questionIndex: action.questionIndex, indexes } };
    }

    case 'answer':
      if (state.myAnswer?.questionIndex === action.questionIndex) return state; // one answer only
      return {
        ...state,
        myAnswer: { questionIndex: action.questionIndex, ...action.answer },
      };

    case 'answerRejected':
      return state.myAnswer?.questionIndex === action.questionIndex
        ? { ...state, myAnswer: null }
        : state;

    case 'answerCancelled':
      // The ticks of a « select all » question stay, to adjust them.
      return {
        ...state,
        myAnswer: state.myAnswer?.questionIndex === action.questionIndex ? null : state.myAnswer,
        cancelled:
          state.myAnswer?.questionIndex === action.questionIndex ? state.myAnswer : state.cancelled,
        cancels: { questionIndex: action.questionIndex, left: action.cancelsLeft },
      };

    case 'result':
      return {
        ...state,
        result: { ...action.payload, questionIndex: state.questionIndex },
        totalScore: action.payload.totalScore,
      };

    case 'podium':
      return { ...state, podium: action.top, podiumTeams: action.teams ?? [] };

    case 'kicked':
      return { ...state, kicked: true };

    case 'lost':
      return { ...state, lost: action.code };

    case 'jokers':
      return { ...state, jokers: action.payload };

    case 'jokerUsed':
      return { ...state, jokerNews: { ...action.payload, at: action.now } };

    case 'survival':
      return { ...state, survival: action.payload };

    case 'drawStrokes': {
      const { index, clear, strokes } = action.payload;
      const prev = state.drawing;
      const fresh = clear || prev?.index !== index;
      return {
        ...state,
        drawing: {
          index,
          strokes: mergeStrokes(fresh ? [] : prev!.strokes, strokes),
          version: (prev?.version ?? 0) + (fresh ? 1 : 0),
        },
      };
    }
  }
}

/** « Dessine-moi » question: `drawer` (this phone draws), `guesser`, or null (another type). */
export function drawRole(s: PlayerState): 'drawer' | 'guesser' | null {
  const draw = s.prompt?.index === s.questionIndex ? s.prompt.draw : undefined;
  if (!draw) return null;
  return draw.word !== undefined ? 'drawer' : 'guesser';
}

/** « Dessine-moi »: this player found the word of the current question (also after a reload). */
export function foundTheWord(s: PlayerState): boolean {
  return !!s.draw?.found.some((p) => p.id === s.playerId);
}

/** « Survie »: this player's hearts / haunts (null in the other modes). */
export function mySurvival(s: PlayerState): SurvivalPlayer | null {
  return s.survival?.players.find((p) => p.id === s.playerId) ?? null;
}

/** Team mode: the team the player is in, if any. */
export function myTeam(s: PlayerState): LobbyTeamsPayload['teams'][number] | null {
  return s.teams.find((t) => t.members.some((m) => m.id === s.playerId)) ?? null;
}

/** Which screen the phone should show. */
export type PlayerScreen =
  | 'connecting'
  | 'lobby'
  | 'bid'
  | 'getReady'
  | 'answer'
  | 'answered'
  | 'result'
  | 'waitingResult'
  | 'standings'
  | 'podium'
  | 'ended'
  | 'kicked'
  | 'lost';

/**
 * Phone screens that follow the TV theme (T40): the waiting ones. The answer and result
 * screens keep the classic look (the answer buttons never change).
 */
export function followsTheme(screen: PlayerScreen): boolean {
  return (
    screen === 'connecting' ||
    screen === 'lobby' ||
    screen === 'getReady' ||
    screen === 'answered' ||
    screen === 'waitingResult' ||
    screen === 'standings' ||
    screen === 'podium' ||
    screen === 'ended'
  );
}

export function playerScreen(s: PlayerState): PlayerScreen {
  if (s.kicked) return 'kicked';
  if (s.lost) return 'lost';
  switch (s.phase) {
    case null:
      return 'connecting';
    case 'LOBBY':
      return 'lobby';
    case 'QUESTION_INTRO':
      // « Enchères » (T64): the bids before the question.
      return s.auction?.stage === 'bid' ? 'bid' : 'getReady';
    case 'ANSWERING':
      if (s.myAnswer?.questionIndex === s.questionIndex || foundTheWord(s)) return 'answered';
      if (bluffStage(s) === 'write' && s.lie?.questionIndex === s.questionIndex) return 'answered';
      if (wagerGuessed(s) !== null) return 'answered';
      return s.prompt?.index === s.questionIndex ? 'answer' : 'getReady';
    case 'REVEAL':
      return s.result ? 'result' : 'waitingResult';
    case 'LEADERBOARD':
      return 'standings';
    case 'PODIUM':
      return 'podium';
    case 'ENDED':
      return 'ended';
  }
}

/** Effects of the jokers on the current question (empty when none / another question). */
export function jokerEffects(s: PlayerState): NonNullable<PlayerJokersPayload['effects']> {
  return s.jokers?.questionIndex === s.questionIndex ? s.jokers.effects : {};
}

/** Copieur played on this question and the copy hasn't happened yet: no buttons. */
export function copyingTarget(s: PlayerState) {
  const j = s.jokers;
  if (!j || j.questionIndex !== s.questionIndex || j.played?.joker !== 'copy') return null;
  if (bluffStage(s) === 'write') return null; // « Mytho ! »: the copier still writes its lie
  if (wagerStage(s) === 'guess') return null; // « Paris sur les réponses »: it still guesses
  return j.effects.copied ? null : (j.played.target ?? null);
}

/**
 * « Buzzer » question, while answering: `open` (BUZZ!), `mine` (this phone has the hand),
 * `taken` (someone else has it), `out` (answered wrong). null: not a buzzer question.
 */
export function buzzerView(s: PlayerState): 'open' | 'mine' | 'taken' | 'out' | null {
  if (s.prompt?.index !== s.questionIndex || !s.prompt.buzzer) return null;
  const status = s.buzzer;
  if (status?.wrong.some((p) => p.id === s.playerId)) return 'out';
  if (!status?.holder) return 'open';
  return status.holder.id === s.playerId ? 'mine' : 'taken';
}

/**
 * « Annuler ma réponse » (T43): the answer to the current question can still be cancelled
 * (not on « Buzzer » / « Dessine-moi » / « Mytho ! » questions, not paused, cancels left).
 */
export function canCancelAnswer(s: PlayerState): boolean {
  const p = s.prompt;
  if (s.phase !== 'ANSWERING' || s.paused || !p || p.index !== s.questionIndex) return false;
  if (s.myAnswer?.questionIndex !== s.questionIndex || !answerCancellable(p.type, p.buzzer))
    return false;
  return s.cancels?.questionIndex !== s.questionIndex || s.cancels.left > 0;
}

/** « Select all » question: the shapes ticked on the current question (empty when none). */
export function selectedChoices(s: PlayerState): number[] {
  return s.selection?.questionIndex === s.questionIndex ? s.selection.indexes : [];
}

/** « Mytho ! » stage of the current question (null for the other types). */
export function bluffStage(s: PlayerState): 'write' | 'vote' | null {
  return s.prompt?.index === s.questionIndex ? (s.prompt.bluff?.stage ?? null) : null;
}

/** « Paris sur les réponses » stage of the current question (null for the other types). */
export function wagerStage(s: PlayerState): 'guess' | 'bet' | null {
  return s.prompt?.index === s.questionIndex ? (s.prompt.wager?.stage ?? null) : null;
}

/** « Paris sur les réponses », guess stage: the guess this phone sent (null: none yet). */
export function wagerGuessed(s: PlayerState): number | null {
  const w = s.prompt?.index === s.questionIndex ? s.prompt.wager : undefined;
  return w?.stage === 'guess' && w.guess !== undefined ? w.guess : null;
}

/** « Qu'est-ce qui a disparu ? » stage of the current question (null for the other types). */
export function missingStage(s: PlayerState): 'memo' | 'answer' | null {
  return s.prompt?.index === s.questionIndex ? (s.prompt.missing?.stage ?? null) : null;
}

/** « Couleurs perdues » stage of the current question (null for the other types). */
export function colorsStage(s: PlayerState): 'memo' | 'answer' | null {
  return s.prompt?.index === s.questionIndex ? (s.prompt.colors?.stage ?? null) : null;
}

const errorMessages: Partial<Record<ErrorCode, [string, string]>> = {
  GAME_NOT_FOUND: ['Aucune partie avec ce code PIN.', 'No game with this PIN.'],
  GAME_ALREADY_STARTED: ['La partie a déjà commencé.', 'The game has already started.'],
  GAME_FULL: ['La partie est complète.', 'The game is full.'],
  NICKNAME_TAKEN: [
    'Ce pseudo est déjà pris, choisis-en un autre.',
    'This nickname is taken, pick another one.',
  ],
  INVALID_PAYLOAD: ['Code PIN ou pseudo invalide.', 'Invalid PIN or nickname.'],
  SESSION_NOT_FOUND: ['Ta session a expiré.', 'Your session has expired.'],
  GAME_PAUSED: ['Partie en pause : attends la reprise.', 'Game paused: wait for it to resume.'],
};

/** Join screen, game already started: only a disconnected player's place can be taken. */
export function reclaimErrorMessage(code: ErrorCode | 'TIMEOUT'): string {
  if (code === 'GAME_ALREADY_STARTED')
    return tr(
      'Aucun joueur déconnecté ne porte ce pseudo dans cette partie. Vérifie l’orthographe.',
      'No disconnected player has this nickname in this game. Check the spelling.',
    );
  if (code === 'NICKNAME_TAKEN')
    return tr('Ce joueur est encore connecté à la partie.', 'This player is still connected.');
  return errorMessage(code);
}

/** Pause screen text: who the game is waiting for. */
export function pauseWaitingText(paused: GamePause): string {
  if (paused.byHost) return tr("⏸ Pause demandée par l'animateur", '⏸ The host paused the game');
  const names = paused.waitingFor.map((p) => p.nickname);
  if (paused.hostMissing) names.push(tr("l'écran de l'animateur", "the host's screen"));
  if (names.length === 0) return tr('Tout le monde est là !', 'Everyone is here!');
  const and = tr('et', 'and');
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`;
  return tr(`On attend ${list}…`, `Waiting for ${list}…`);
}

/** UI message for a server error code (in the phone's language). */
export function errorMessage(code: ErrorCode | 'TIMEOUT'): string {
  if (code === 'TIMEOUT')
    return tr(
      'Le serveur ne répond pas. Vérifie ta connexion.',
      'The server does not answer. Check your connection.',
    );
  const m = errorMessages[code];
  return m ? tr(m[0], m[1]) : tr('Une erreur est survenue.', 'Something went wrong.');
}

/** Keeps only digits, capped at the PIN length. */
export function normalizePin(input: string, length: number): string {
  return input.replace(/\D/g, '').slice(0, length);
}

/** "1er", "2e", "3e"… — `feminine` for a team (« l'équipe est 1re »). */
export function formatRank(rank: number, feminine = false): string {
  if (isEnglish()) return englishOrdinal(rank);
  return rank === 1 ? (feminine ? '1re' : '1er') : `${rank}e`;
}

/** 1st, 2nd, 3rd, 4th… 11th, 21st. */
export function englishOrdinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

/** A team's name in the phone's language. */
export function teamName(id: number): string {
  return tr(TEAM_NAMES[id] ?? '', TEAM_NAMES_EN[id] ?? '');
}

const TEAM_NAMES_EN = ['Red team', 'Blue team', 'Yellow team', 'Green team'];
