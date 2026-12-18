/**
 * « 📱 Sans TV » (T69): the host plays from their phone. The game's `hostToken` is kept per PIN
 * in `localStorage` (a closed tab / a restarted phone keeps its host controls).
 */
const key = (pin: string) => `lbq:host-phone:${pin}`;

export function saveHostPhone(pin: string, hostToken: string): void {
  try {
    localStorage.setItem(key(pin), hostToken);
  } catch {
    // Private mode: the controls last as long as the tab.
    memory.set(pin, hostToken);
  }
}

const memory = new Map<string, string>();

export function loadHostPhone(pin: string | null | undefined): string | null {
  if (!pin) return null;
  try {
    return localStorage.getItem(key(pin)) ?? memory.get(pin) ?? null;
  } catch {
    return memory.get(pin) ?? null;
  }
}
