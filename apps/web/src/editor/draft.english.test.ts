import { describe, expect, it } from 'vitest';
import { newQuestion, toDraftQuestion, validateDraft, type QuizDraft } from './draft';

const draftWith = (...questions: QuizDraft['questions']): QuizDraft => ({
  title: 'Le quiz',
  titleEn: '  The quiz ',
  description: '',
  questions,
});

describe('editor model of the English texts (T70)', () => {
  it('sends nothing English while the fields are empty', () => {
    const q = {
      ...newQuestion(),
      text: 'Capitale ?',
      choices: [
        { text: 'Paris', isCorrect: true },
        { text: 'Lyon', isCorrect: false },
      ],
    };
    const res = validateDraft({ ...draftWith(q), titleEn: '' });
    expect(res.ok && res.data.questions[0]!.en).toBeUndefined();
    expect(res.ok && res.data.titleEn).toBeUndefined();
  });

  it('keeps the English choices aligned with the French ones sent (empty ones dropped)', () => {
    const q = {
      ...newQuestion(),
      text: 'Capitale ?',
      choices: [
        { text: 'Paris', isCorrect: true },
        { text: '', isCorrect: false },
        { text: 'Lyon', isCorrect: false },
      ],
      en: {
        ...newQuestion().en,
        text: ' Capital? ',
        choices: ['', 'x', 'Lyons'],
        explanation: 'Yes.',
      },
    };
    const res = validateDraft(draftWith(q));
    if (!res.ok) throw new Error(JSON.stringify(res.errors));
    expect(res.data.titleEn).toBe('The quiz');
    expect(res.data.questions[0]!.en).toEqual({
      text: 'Capital?',
      explanation: 'Yes.',
      choices: ['', 'Lyons'],
    });
    // Back into the editor.
    expect(toDraftQuestion(res.data.questions[0]!).en.choices).toEqual(['', 'Lyons']);
  });

  it('sends the English accepted answers of a typed question, and the LIST items', () => {
    const typed = {
      ...newQuestion(),
      type: 'TYPE_ANSWER' as const,
      text: 'Océan ?',
      acceptedAnswers: ['Pacifique'],
      en: { ...newQuestion().en, acceptedAnswers: ['Pacific', ' ', ''] },
    };
    const list = {
      ...newQuestion(),
      type: 'LIST' as const,
      text: 'Citez…',
      listItems: ['Rouge', '', 'Vert'],
      en: { ...newQuestion().en, listItems: ['Red', 'x', 'Green'] },
    };
    const res = validateDraft(draftWith(typed, list));
    if (!res.ok) throw new Error(JSON.stringify(res.errors));
    expect(res.data.questions[0]!.en).toEqual({ acceptedAnswers: ['Pacific'] });
    expect(res.data.questions[1]!.en).toEqual({ items: ['Red', 'Green'] });
    expect(toDraftQuestion(res.data.questions[1]!).en.listItems).toEqual(['Red', 'Green']);
  });
});
