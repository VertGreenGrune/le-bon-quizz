import { EXPLANATION_MAX_LENGTH, MAX_ACCEPTED_ANSWERS } from '@lbq/shared';
import { hasEnglishDraft, isAuctionDraft, type DraftEn, type DraftQuestion } from './draft';

/**
 * « 🇬🇧 Version anglaise » (T70): the English texts of a question, all optional. An empty field
 * = the French text (shown as the placeholder). Used by the « Bilingue FR / EN » games and by the
 * phones set to English.
 */
export function EnglishFields({
  q,
  onChange,
}: {
  q: DraftQuestion;
  onChange: (q: DraftQuestion) => void;
}) {
  const en = q.en;
  const set = (patch: Partial<DraftEn>) => onChange({ ...q, en: { ...en, ...patch } });
  const setAt = (key: 'choices' | 'items' | 'listItems', i: number, value: string) => {
    const list = [...en[key]];
    while (list.length <= i) list.push('');
    list[i] = value;
    set({ [key]: list });
  };
  const input =
    'w-full rounded-lg border-2 border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand';
  const label = 'flex flex-col gap-1 text-sm font-bold text-gray-600';

  const lines = (french: string[], key: 'choices' | 'items' | 'listItems', title: string) =>
    french.some((t) => t.trim()) && (
      <div className={label}>
        {title}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
          {french.map((fr, i) =>
            fr.trim() ? (
              <input
                key={i}
                value={en[key][i] ?? ''}
                onChange={(e) => setAt(key, i, e.target.value)}
                placeholder={key === 'listItems' ? fr.split('|')[0] : fr}
                aria-label={`${title} ${i + 1}`}
                className={`${input} font-normal`}
              />
            ) : null,
          )}
        </div>
      </div>
    );

  return (
    <details
      className="rounded-xl border-2 border-gray-200 bg-gray-50 px-3 py-2"
      open={hasEnglishDraft(q) || undefined}
      data-testid="english-fields"
    >
      <summary className="cursor-pointer font-bold text-gray-700">
        🇬🇧 Version anglaise{' '}
        <span className="font-normal text-gray-500">
          (facultatif : parties « Bilingue FR / EN » et joueurs en anglais)
        </span>
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <label className={label}>
          Question
          <textarea
            value={en.text}
            onChange={(e) => set({ text: e.target.value })}
            placeholder={q.text || 'The question in English'}
            maxLength={120}
            rows={2}
            aria-label="Question en anglais"
            className={`${input} resize-none font-normal`}
          />
        </label>

        {(q.type === 'MCQ' || q.type === 'TRUE_FALSE' || q.type === 'POLL') &&
          lines(
            q.choices.map((c) => c.text),
            'choices',
            'Réponses',
          )}
        {q.type === 'ORDER' && lines(q.items, 'items', 'Éléments')}
        {(q.type === 'LIST' || q.type === 'POINTLESS') &&
          lines(q.listItems, 'listItems', 'Réponses (autres orthographes après « | »)')}

        {q.type === 'TYPE_ANSWER' && (
          <label className={label}>
            Réponses acceptées en anglais (une par ligne, en plus des françaises)
            <textarea
              value={en.acceptedAnswers.join('\n')}
              onChange={(e) =>
                set({ acceptedAnswers: e.target.value.split('\n').slice(0, MAX_ACCEPTED_ANSWERS) })
              }
              rows={2}
              placeholder="Pacific"
              aria-label="Réponses acceptées en anglais"
              className={`${input} resize-none font-normal`}
            />
          </label>
        )}

        {q.type === 'MATCH' && (
          <div className={label}>
            Paires
            {q.matchPairs.map((p, i) =>
              p.left.text?.trim() || p.right.text?.trim() ? (
                <div key={i} className="grid grid-cols-2 gap-2">
                  {(['left', 'right'] as const).map((side) => (
                    <input
                      key={side}
                      value={en.pairs[i]?.[side] ?? ''}
                      disabled={!p[side].text?.trim()}
                      onChange={(e) => {
                        const pairs = q.matchPairs.map((_, j) => ({
                          left: en.pairs[j]?.left ?? '',
                          right: en.pairs[j]?.right ?? '',
                        }));
                        pairs[i]![side] = e.target.value;
                        set({ pairs });
                      }}
                      placeholder={p[side].text ?? ''}
                      aria-label={`Paire ${i + 1} ${side === 'left' ? 'gauche' : 'droite'}`}
                      className={`${input} font-normal`}
                    />
                  ))}
                </div>
              ) : null,
            )}
          </div>
        )}

        {q.type === 'BLUFF' && (
          <label className={label}>
            Vraie réponse
            <input
              value={en.truth}
              onChange={(e) => set({ truth: e.target.value })}
              placeholder={q.truth}
              maxLength={40}
              className={`${input} font-normal`}
            />
          </label>
        )}

        {(q.type === 'SLIDER' || q.type === 'WAGER') && (
          <label className={label}>
            Unité
            <input
              value={en.unit}
              onChange={(e) => set({ unit: e.target.value })}
              placeholder={(q.type === 'SLIDER' ? q.slider.unit : q.wagerUnit) || 'km, years…'}
              maxLength={10}
              className={`${input} font-normal`}
            />
          </label>
        )}

        {isAuctionDraft(q) && (
          <label className={label}>
            Thème des enchères
            <input
              value={en.auctionTopic}
              onChange={(e) => set({ auctionTopic: e.target.value })}
              placeholder={q.auctionTopic}
              maxLength={40}
              className={`${input} font-normal`}
            />
          </label>
        )}

        <label className={label}>
          💡 Explication
          <textarea
            value={en.explanation}
            onChange={(e) => set({ explanation: e.target.value })}
            placeholder={q.explanation || 'Did you know…'}
            maxLength={EXPLANATION_MAX_LENGTH}
            rows={2}
            aria-label="Explication en anglais"
            className={`${input} resize-none font-normal`}
          />
        </label>
      </div>
    </details>
  );
}
