import { useEffect, useRef } from 'react';
import { usePlayerState } from './playerStore';

/** How long before the end of the time the answer screen sends what the player has done. */
export const AUTO_SUBMIT_BEFORE_MS = 800;

/**
 * Delay before the automatic « Valider » (ms), or null when there is nothing to wait for: no
 * deadline known, the game paused / the clock frozen, or nothing to send.
 */
export function autoSubmitDelay(
  endsAt: number | null,
  now: number,
  frozen: boolean,
  hasSomething: boolean,
): number | null {
  if (endsAt === null || frozen || !hasSomething) return null;
  return Math.max(0, endsAt - AUTO_SUBMIT_BEFORE_MS - now);
}

/**
 * Sends the answer as it stands just before the time runs out, so a player who placed some
 * cables / colors without pressing « Valider » still gets their points (« Associer »,
 * « Couleurs perdues »). `submit` is read when the timer fires (always the latest answer).
 */
export function useAutoSubmit(submit: () => void, hasSomething: boolean) {
  const s = usePlayerState();
  const latest = useRef(submit);
  latest.current = submit;
  const frozen = !!s.paused || s.frozenMs !== null;
  useEffect(() => {
    const delay = autoSubmitDelay(s.answeringEndsAt, Date.now(), frozen, hasSomething);
    if (delay === null) return;
    const timer = setTimeout(() => latest.current(), delay);
    return () => clearTimeout(timer);
  }, [s.answeringEndsAt, frozen, hasSomething]);
}
