import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  QuizSchema,
  type GameStatePayload,
  type PlayerResultPayload,
  type QuestionPromptPayload,
  type QuestionRevealPayload,
  type QuestionShowPayload,
  type Quiz,
  type ServerToClientEvents,
} from '@lbq/shared';
import { Game, type GameTransport } from './Game.js';
import { introOf } from './testing.js';

type Sent = { to: string; event: keyof ServerToClientEvents; payload: unknown };

function recorder() {
  const sent: Sent[] = [];
  const transport: GameTransport = {
    toAll: (event, payload) => void sent.push({ to: 'all', event, payload }),
    toHost: (event, payload) => void sent.push({ to: 'host', event, payload }),
    toSocket: (to, event, payload) => void sent.push({ to, event, payload }),
    detachSocket: () => {},
  };
  const last = <T>(event: keyof ServerToClientEvents, to?: string) =>
    sent.filter((s) => s.event === event && (to === undefined || s.to === to)).at(-1)?.payload as T;
  return { transport, sent, last };
}

const QUIZ: Quiz = QuizSchema.parse({
  id: 'bi',
  title: 'Le quiz',
  titleEn: 'The quiz',
  questions: [
    {
      type: 'MCQ',
      text: 'Capitale de l’Australie ?',
      choices: [
        { text: 'Sydney', isCorrect: false },
        { text: 'Canberra', isCorrect: true },
      ],
      explanation: 'Canberra a été construite exprès.',
      en: {
        text: 'Capital of Australia?',
        choices: ['', 'Canberra (EN)'],
        explanation: 'Canberra was built on purpose.',
      },
    },
    {
      type: 'TYPE_ANSWER',
      text: 'Le plus grand océan ?',
      acceptedAnswers: ['Pacifique'],
      en: { text: 'The largest ocean?', acceptedAnswers: ['Pacific'] },
    },
    {
      type: 'ORDER',
      text: 'Du plus petit au plus grand',
      items: ['Souris', 'Chat', 'Cheval'],
      en: { items: ['Mouse', 'Cat', 'Horse'] },
    },
    {
      type: 'TRUE_FALSE',
      text: 'Sans anglais',
      choices: [
        { text: 'Vrai', isCorrect: true },
        { text: 'Faux', isCorrect: false },
      ],
    },
  ],
});

describe('Bilingual mode (T70)', () => {
  let game: Game;
  afterEach(() => {
    game.dispose();
    vi.useRealTimers();
  });

  function play(bilingual: boolean) {
    vi.useFakeTimers();
    const rec = recorder();
    game = new Game(
      '123456',
      QUIZ,
      rec.transport,
      {},
      {
        mode: 'solo',
        allAnsweredGraceMs: 0,
        bilingual,
      },
    );
    const a = game.join('Alice', 'a').id;
    const b = game.join('Bob', 'b').id;
    game.start();
    return { ...rec, a, b };
  }

  it('tells the clients the game is bilingual, with the English title', () => {
    const rec = play(true);
    const state = rec.last<GameStatePayload>('game:state');
    expect(state.bilingual).toBe(true);
    expect(state.quizTitleEn).toBe('The quiz');
    game.dispose();
    const off = play(false).last<GameStatePayload>('game:state');
    expect(off.bilingual).toBeUndefined();
    expect(off.quizTitleEn).toBe('The quiz');
  });

  it('sends the English question next to the French one, French where none', () => {
    const rec = play(false);
    const show = rec.last<QuestionShowPayload>('question:show');
    expect(show.text).toBe('Capitale de l’Australie ?');
    expect(show.en).toEqual({
      text: 'Capital of Australia?',
      choices: ['Sydney', 'Canberra (EN)'],
    });
    // Never the explanation before the reveal.
    expect(JSON.stringify(show)).not.toContain('built on purpose');
    vi.advanceTimersByTime(introOf(game));
    const prompt = rec.last<QuestionPromptPayload>('question:prompt', 'a');
    expect(JSON.stringify(prompt)).not.toContain('Canberra');
    game.answer(rec.a, 0, { choiceIndex: 1 });
    game.answer(rec.b, 0, { choiceIndex: 0 });
    const reveal = rec.last<QuestionRevealPayload>('question:reveal');
    expect(reveal.en?.explanation).toBe('Canberra was built on purpose.');
    const result = rec.last<PlayerResultPayload>('player:result', 'a');
    expect(result.explanationEn).toBe('Canberra was built on purpose.');
    expect(result.explanation).toBe('Canberra a été construite exprès.');
  });

  it('accepts the English typed answers, and shuffles the English items like the French', () => {
    const rec = play(false);
    vi.advanceTimersByTime(introOf(game));
    game.answer(rec.a, 0, { choiceIndex: 1 });
    game.answer(rec.b, 0, { choiceIndex: 1 });
    game.next(); // leaderboard
    game.next(); // question 2
    vi.advanceTimersByTime(introOf(game));
    game.answer(rec.a, 1, { text: 'pacific' });
    game.answer(rec.b, 1, { text: 'Pacifique' });
    expect(rec.last<PlayerResultPayload>('player:result', 'a').correct).toBe(true);
    expect(rec.last<PlayerResultPayload>('player:result', 'b').correct).toBe(true);
    expect(rec.last<QuestionRevealPayload>('question:reveal').en?.acceptedAnswers).toEqual([
      'Pacific',
      'Pacifique',
    ]);
    game.next(); // leaderboard
    game.next(); // ORDER
    const show = rec.last<QuestionShowPayload>('question:show');
    const fr = ['Souris', 'Chat', 'Cheval'];
    const en = ['Mouse', 'Cat', 'Horse'];
    expect(show.en?.items).toEqual(show.items!.map((item) => en[fr.indexOf(item)]));
    vi.advanceTimersByTime(introOf(game));
    const prompt = rec.last<QuestionPromptPayload>('question:prompt', 'a');
    expect(prompt.en?.items).toEqual(show.en?.items);
  });

  it('sends nothing English for a question without English', () => {
    const rec = play(true);
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(introOf(game));
      game.next(); // reveal
      game.next(); // leaderboard
      game.next(); // next question
    }
    const show = rec.last<QuestionShowPayload>('question:show');
    expect(show.text).toBe('Sans anglais');
    expect(show.en).toBeUndefined();
  });
});
