import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';

/**
 * Bilingual mode (T70). Phones: each player picks French or English (`lbq:lang`, remembered);
 * `tr(fr, en)` gives the text in that language. TV: a « Bilingue FR / EN » game shows both
 * (`useBilingual`, `bi`, `<Bi>`). The French stays the reference: an English text is always
 * written next to its French one, in the code.
 */
export type Lang = 'fr' | 'en';

const KEY = 'lbq:lang';
const listeners = new Set<() => void>();

function stored(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'fr' || v === 'en') return v;
  } catch {
    // Private mode: French.
  }
  return 'fr';
}

let current: Lang = typeof window === 'undefined' ? 'fr' : stored();

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // ignore
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  for (const l of listeners) l();
}

/**
 * Only the player pages translate (`usePlayerLanguage`): the TV, the remote and the editor stay in
 * French even on a browser that played in English before.
 */
let playerScope = false;

/** At the top of a player page (join, play): `tr` follows the chosen language; re-renders on change. */
export function usePlayerLanguage(): Lang {
  playerScope = true;
  useEffect(() => {
    playerScope = true;
    return () => {
      playerScope = false;
    };
  }, []);
  return useLang();
}

/** A player page in English. */
export function isEnglish(): boolean {
  return playerScope && current === 'en';
}

/** The phone's language; re-renders when it changes. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getLang,
    () => 'fr' as Lang,
  );
}

/** The text in the phone's language. */
export function tr(fr: string, en: string): string {
  return isEnglish() ? en : fr;
}

/** The English text when the phone is in English and there is one, else the French. */
export function pickLang<T>(fr: T, en: T | undefined | null): T {
  return isEnglish() && en != null && en !== '' ? en : fr;
}

/** 🇫🇷 / 🇬🇧 switch (join screen, phone header). `compact`: one button that toggles. */
export function LangSwitch({
  className = '',
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const lang = useLang();
  if (compact)
    return (
      <button
        type="button"
        onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
        aria-label={lang === 'fr' ? 'Switch to English' : 'Passer en français'}
        data-testid="lang-toggle"
        className={`rounded bg-black/25 px-1.5 py-0.5 text-xs font-black ${className}`}
      >
        {lang === 'fr' ? '🇫🇷' : '🇬🇧'}
      </button>
    );
  return (
    <span
      role="group"
      aria-label="Langue / Language"
      className={`inline-flex overflow-hidden rounded-full bg-black/25 text-sm font-black ${className}`}
    >
      {(['fr', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          data-testid={`lang-${l}`}
          className={`px-2.5 py-1 ${lang === l ? 'bg-white text-brand' : 'text-white/80'}`}
        >
          {l === 'fr' ? '🇫🇷 FR' : '🇬🇧 EN'}
        </button>
      ))}
    </span>
  );
}

// ---------- TV (« Bilingue FR / EN ») ----------

const BilingualContext = createContext(false);

export function BilingualProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <BilingualContext.Provider value={on}>{children}</BilingualContext.Provider>;
}

/** The TV is in a bilingual game. */
export function useBilingual(): boolean {
  return useContext(BilingualContext);
}

/** A short TV label: « Suivant · Next » in a bilingual game, else the French. */
export function useBi(): (fr: string, en: string) => string {
  const on = useBilingual();
  return (fr, en) => (on && en && en !== fr ? `${fr} · ${en}` : fr);
}

/**
 * Question content on the TV: the French, then (bilingual game, English given and different) the
 * English just under it, smaller.
 */
export function Bi({
  fr,
  en,
  enClassName = 'mt-1 block text-[0.62em] font-semibold italic opacity-80',
}: {
  fr: ReactNode;
  en?: string | null;
  enClassName?: string;
}) {
  const on = useBilingual();
  const show = on && !!en && en.trim() !== '' && en !== fr;
  return (
    <>
      {fr}
      {show && (
        <span className={enClassName} lang="en" data-testid="bi-en">
          {en}
        </span>
      )}
    </>
  );
}
