import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Bi, BilingualProvider, setLang, tr } from './i18n';
import { englishOrdinal, formatRank } from '../player/playerState';

describe('i18n (T70)', () => {
  it('translates only on the player pages', () => {
    setLang('en');
    // Outside a player page (TV, editor): always French.
    expect(tr('Suivant', 'Next')).toBe('Suivant');
    expect(formatRank(1)).toBe('1er');
    setLang('fr');
  });

  it('writes English ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(englishOrdinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '101st',
    ]);
  });

  it('shows the English under the French on a bilingual TV only', () => {
    const one = renderToStaticMarkup(<Bi fr="Bonjour" en="Hello" />);
    expect(one).toBe('Bonjour');
    const both = renderToStaticMarkup(
      <BilingualProvider on>
        <Bi fr="Bonjour" en="Hello" />
        <Bi fr="Paris" en="Paris" />
      </BilingualProvider>,
    );
    expect(both).toContain('Bonjour');
    expect(both).toContain('Hello');
    expect(both.match(/Paris/g)).toHaveLength(1);
  });
});
