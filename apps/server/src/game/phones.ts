import type { Question, QuestionShowPayload, Quiz } from '@lbq/shared';
import type { GameTransport } from './Game.js';

/**
 * « 📱 Sans TV » (T69): no shared screen, every phone shows what the TV would show. The TV's
 * events are public anyway (everyone in the room looks at the TV), so the host room's events go
 * to the whole game — except what the TV keeps hidden, removed by `phonesShow`.
 */
export function phonesTransport(transport: GameTransport): GameTransport {
  return {
    toAll: (event, ...args) => transport.toAll(event, ...args),
    toHost: (event, ...args) => {
      if (event === 'question:show') {
        const [payload] = args as [QuestionShowPayload];
        transport.toAll('question:show', phonesShow(payload));
      } else transport.toAll(event, ...args);
    },
    toSocket: (sid, event, ...args) => transport.toSocket(sid, event, ...args),
    detachSocket: (sid) => transport.detachSocket(sid),
  };
}

/**
 * The part of `question:show` a phone may see. « Qu'est-ce qui a disparu ? »: once the answers
 * start, never the picture « avant » (the TV keeps it for its fade and its reveal).
 */
export function phonesShow(payload: QuestionShowPayload): QuestionShowPayload {
  if (payload.missing?.stage !== 'answer') return payload;
  const { imageUrl: _avant, ...rest } = payload;
  return rest;
}

/**
 * « Sans TV »: the host plays too, so nobody can judge an answer said out loud — a « Buzzer »
 * question is played as a normal question.
 */
export function withoutBuzzer(quiz: Quiz): Quiz {
  if (!quiz.questions.some((q) => q.buzzer)) return quiz;
  return {
    ...quiz,
    questions: quiz.questions.map((q) => (q.buzzer ? ({ ...q, buzzer: false } as Question) : q)),
  };
}
