/**
 * One-shot migration of localStorage keys written under the previous
 * OpenHands branding onto their PulseCode equivalents.
 *
 * Keys were renamed from `openhands-*` (and the `oh:` shorthand) to
 * `pulsecode-*` / `pulsecode:`. Existing new keys always win; legacy keys are
 * left untouched so a rollback still works. Runs at import time and must be
 * imported before any store module so persisted state rehydrates from the
 * migrated keys.
 */
const LEGACY_PREFIX_TO_NEW: ReadonlyArray<[string, string]> = [
  ["openhands-", "pulsecode-"],
  ["oh:", "pulsecode:"],
];

export function migrateLegacyLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const legacyKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key !== null) legacyKeys.push(key);
    }
    for (const legacyKey of legacyKeys) {
      for (const [from, to] of LEGACY_PREFIX_TO_NEW) {
        if (!legacyKey.startsWith(from)) continue;
        const nextKey = `${to}${legacyKey.slice(from.length)}`;
        if (window.localStorage.getItem(nextKey) === null) {
          const value = window.localStorage.getItem(legacyKey);
          if (value !== null) window.localStorage.setItem(nextKey, value);
        }
        break;
      }
    }
  } catch {
    // localStorage unavailable (e.g. private mode); nothing to migrate.
  }
}

// Execute immediately so this runs before store modules read localStorage.
migrateLegacyLocalStorage();
