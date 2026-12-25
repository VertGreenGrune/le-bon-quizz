import { useEffect, useSyncExternalStore } from 'react';
import { tr } from './i18n';

/**
 * Phone « 🔍 » (2026-12-25): shrinks the whole player page (root font size, every size is in
 * rem) so 4 long answers fit on a small phone — iPhone Safari has no full screen and can't zoom
 * out below 100 %. Remembered per browser.
 */
export const DISPLAY_SIZES = [100, 90, 80, 70] as const;
export type DisplaySize = (typeof DISPLAY_SIZES)[number];
const KEY = 'lbq:phone:size';
const listeners = new Set<() => void>();

export function readDisplaySize(): DisplaySize {
  try {
    const v = Number(localStorage.getItem(KEY));
    return (DISPLAY_SIZES as readonly number[]).includes(v) ? (v as DisplaySize) : 100;
  } catch {
    return 100;
  }
}

/** The next size of the cycle 100 → 90 → 80 → 70 → 100. */
export function nextDisplaySize(size: DisplaySize): DisplaySize {
  return DISPLAY_SIZES[(DISPLAY_SIZES.indexOf(size) + 1) % DISPLAY_SIZES.length]!;
}

function setDisplaySize(size: DisplaySize) {
  try {
    localStorage.setItem(KEY, String(size));
  } catch {
    /* private mode: kept for this page only */
  }
  current = size;
  listeners.forEach((l) => l());
}

let current: DisplaySize | null = null;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => (current ??= readDisplaySize());

/** Applies the chosen size to the page while the player page is shown. */
export function useDisplaySize(): DisplaySize {
  const size = useSyncExternalStore(subscribe, snapshot);
  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = size === 100 ? '' : `${size}%`;
    return () => {
      root.style.fontSize = '';
    };
  }, [size]);
  return size;
}

export function DisplaySizeButton() {
  const size = useSyncExternalStore(subscribe, snapshot);
  const label = tr(`Taille de l’affichage : ${size} %`, `Display size: ${size} %`);
  return (
    <button
      type="button"
      onClick={() => setDisplaySize(nextDisplaySize(size))}
      aria-label={label}
      title={label}
      data-testid="display-size"
      className="flex h-7 min-w-7 items-center justify-center rounded-full bg-white/20 px-1.5 text-xs leading-none"
    >
      🔍{size !== 100 && <span className="ml-0.5 tabular-nums">{size}</span>}
    </button>
  );
}
