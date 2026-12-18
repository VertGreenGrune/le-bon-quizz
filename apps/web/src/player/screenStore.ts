import { useSyncExternalStore } from 'react';
import { hostReducer, initialHostState, type HostGameState } from '../host/hostReducer';
import { listenHostEvents } from '../host/useHostGame';
import type { GameSocket } from '../lib/socket';

/**
 * « 📱 Sans TV » (T69): what the TV would show, folded from the same events (`question:show`,
 * `question:reveal`, `leaderboard`…) that the server sends to every phone in that mode. Same
 * reducer as the TV, so the phone shows the very same information.
 */
let screen: HostGameState = initialHostState;
const listeners = new Set<() => void>();
let attached = false;

/** Attached once with the player store, before `player:join` (no event missed). */
export function attachScreen(socket: GameSocket): void {
  if (attached) return;
  attached = true;
  listenHostEvents(
    socket,
    (action) => {
      const next = hostReducer(screen, action);
      if (next === screen) return;
      screen = next;
      listeners.forEach((l) => l());
    },
    () => {}, // errors are shown by the player store
  );
}

export function useScreen(): HostGameState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => screen,
  );
}
