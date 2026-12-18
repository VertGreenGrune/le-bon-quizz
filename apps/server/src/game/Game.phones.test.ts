import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PAUSE_GRACE_MS,
  type DrawQuestion,
  type GameStatePayload,
  type MissingQuestion,
  type Question,
  type QuestionShowPayload,
  type Quiz,
  type ServerToClientEvents,
} from '@lbq/shared';
import { Game, type GameSettings, type GameTransport } from './Game.js';
import { CLASSIC_QUIZ, introOf, rightAnswer } from './testing.js';

type Sent = { to: string; event: keyof ServerToClientEvents; payload: unknown };

function recorder() {
  const sent: Sent[] = [];
  const transport: GameTransport = {
    toAll: (event, payload) => void sent.push({ to: 'all', event, payload }),
    toHost: (event, payload) => void sent.push({ to: 'host', event, payload }),
    toSocket: (to, event, payload) => void sent.push({ to, event, payload }),
    detachSocket: () => {},
  };
  return { sent, transport };
}

const mcq = CLASSIC_QUIZ.questions[0]!;
const AVANT = 'https://example.com/uploads/avant.png';
const missing: MissingQuestion = {
  text: 'Qu’est-ce qui a disparu ?',
  type: 'MISSING',
  imageUrl: AVANT,
  missingImageUrl: 'https://example.com/uploads/apres.png',
  zone: { x: 0.5, y: 0.5, radius: 0.1 },
  memoSec: 10,
  timeLimitSec: 20,
  basePoints: 1000,
};
const draw: DrawQuestion = {
  text: 'Dessine !',
  type: 'DRAW',
  words: ['Licorne'],
  timeLimitSec: 60,
  basePoints: 1000,
};
const quizOf = (...questions: Question[]): Quiz => ({ id: 'q', title: 'Sans TV', questions });

describe('« 📱 Sans TV » (T69)', () => {
  let rec: ReturnType<typeof recorder>;
  let game: Game;

  const create = (quiz: Quiz, settings: Partial<GameSettings> = {}) => {
    game?.dispose();
    rec = recorder();
    game = new Game(
      '123456',
      quiz,
      rec.transport,
      {},
      { mode: 'solo', allAnsweredGraceMs: 0, screen: 'phones', where: 'room', ...settings },
    );
  };

  beforeEach(() => {
    vi.useFakeTimers();
    create(quizOf(mcq, mcq));
  });

  afterEach(() => {
    game.dispose();
    vi.useRealTimers();
  });

  const lastState = () =>
    rec.sent.filter((s) => s.event === 'game:state' && s.to === 'all').at(-1)!
      .payload as GameStatePayload;

  it('tells the clients, and sends the TV events to every phone', () => {
    const [alice] = ['Alice', 'Bob'].map((n) => game.join(n, `sock-${n}`));
    expect(game.statePayload()).toMatchObject({ screen: 'phones', where: 'room' });
    game.start();
    vi.advanceTimersByTime(introOf(game));
    expect(rec.sent.some((s) => s.to === 'host')).toBe(false);
    expect(rec.sent.some((s) => s.event === 'question:show' && s.to === 'all')).toBe(true);
    game.answer(alice!.id, 0, rightAnswer(mcq));
    game.next(); // reveal
    expect(rec.sent.some((s) => s.event === 'question:reveal' && s.to === 'all')).toBe(true);
    game.next();
    expect(rec.sent.some((s) => s.event === 'leaderboard' && s.to === 'all')).toBe(true);
  });

  it('a TV game is unchanged', () => {
    create(quizOf(mcq), { screen: undefined, where: undefined });
    game.join('Alice', 'sock-a');
    expect(game.statePayload().screen).toBeUndefined();
    game.start();
    vi.advanceTimersByTime(introOf(game));
    expect(rec.sent.some((s) => s.event === 'question:show' && s.to === 'all')).toBe(false);
  });

  it('no TV, so no « écran de jeu » pause: only the players are awaited', () => {
    const [alice, bob] = ['Alice', 'Bob'].map((n) => game.join(n, `sock-${n}`));
    game.start();
    vi.advanceTimersByTime(introOf(game));
    vi.advanceTimersByTime(PAUSE_GRACE_MS + 10);
    expect(game.paused).toBe(false);
    // The host's phone is a player like the others: offline → the usual pause.
    game.disconnect(bob!.socketId!);
    vi.advanceTimersByTime(PAUSE_GRACE_MS + 10);
    expect(lastState().paused?.waitingFor.map((p) => p.nickname)).toEqual(['Bob']);
    expect(lastState().paused?.hostMissing).toBe(false);
    expect(alice).toBeDefined();
  });

  it('a « Buzzer » question is played as a normal question', () => {
    create(quizOf({ ...mcq, buzzer: true }));
    const alice = game.join('Alice', 'sock-a');
    game.start();
    vi.advanceTimersByTime(introOf(game));
    const show = rec.sent.find((s) => s.event === 'question:show')!.payload as QuestionShowPayload;
    expect(show.buzzer).toBeUndefined();
    expect(show.choices.length).toBeGreaterThan(1);
    game.answer(alice.id, 0, rightAnswer(mcq));
    expect(alice.answer?.correct).toBe(true);
  });

  it('« Qu’est-ce qui a disparu ? »: never the picture « avant » once the answers start', () => {
    create(quizOf(missing));
    game.join('Alice', 'sock-a');
    game.start();
    vi.advanceTimersByTime(introOf(game));
    const shows = () =>
      rec.sent
        .filter((s) => s.event === 'question:show')
        .map((s) => s.payload as QuestionShowPayload);
    expect(shows().at(-1)).toMatchObject({ imageUrl: AVANT, missing: { stage: 'memo' } });
    vi.advanceTimersByTime(10_000);
    expect(shows().at(-1)?.missing?.stage).toBe('answer');
    expect(shows().at(-1)?.imageUrl).toBeUndefined();
  });

  it('« Dessine-moi »: the drawing goes to the guessers’ phones, not back to the drawer', () => {
    create(quizOf(draw), { random: () => 0 });
    const players = ['Alice', 'Bob', 'Chloé'].map((n) => game.join(n, `sock-${n}`));
    game.start();
    vi.advanceTimersByTime(introOf(game));
    const drawer = players.find((p) => lastState().draw?.drawer?.id === p.id)!;
    rec.sent.length = 0;
    game.draw(drawer.id, 0, [{ id: 1, color: 0, size: 1, points: [1, 2] }]);
    const to = rec.sent.filter((s) => s.event === 'draw:strokes').map((s) => s.to);
    expect(to.sort()).toEqual(
      players
        .filter((p) => p !== drawer)
        .map((p) => p.socketId)
        .sort(),
    );
  });

  it('a phone that rejoins gets the screen back (question, count)', () => {
    const [alice] = ['Alice', 'Bob'].map((n) => game.join(n, `sock-${n}`));
    game.start();
    vi.advanceTimersByTime(introOf(game));
    rec.sent.length = 0;
    const back = game.rejoin(alice!.sessionToken, 'sock-new');
    game.resync(back);
    const events = rec.sent.filter((s) => s.to === 'sock-new').map((s) => s.event);
    expect(events).toEqual(
      expect.arrayContaining(['game:state', 'question:prompt', 'lobby:players', 'question:show']),
    );
    expect(events).toContain('answer:count');
  });
});
