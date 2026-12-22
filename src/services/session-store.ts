import type { AuthSession } from "./auth-service";
import type { AuthSessionStore } from "./mock/auth";

const KEY = "awa.auth.session.v1";
const LEGACY_KEY = "awa.prototype.session.userId";
export const DEFAULT_USER_ID = "u_admin";

export function readLegacySessionUserId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(LEGACY_KEY);
}

export function browserAuthSessionStore(): AuthSessionStore {
  return {
    read() {
      if (typeof window === "undefined") return null;
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        try {
          return JSON.parse(raw) as AuthSession;
        } catch {
          window.localStorage.removeItem(KEY);
          return null;
        }
      }

      const legacyUserId = window.localStorage.getItem(LEGACY_KEY);
      if (!legacyUserId) return null;
      const role = legacyUserId === "u_admin" || legacyUserId === "u_rev" ? "admin" : "personnel";
      const session: AuthSession = {
        userId: legacyUserId,
        role,
        expiresAt: new Date(Date.now() + 8 * 3600_000).toISOString(),
      };
      window.localStorage.setItem(KEY, JSON.stringify(session));
      window.localStorage.removeItem(LEGACY_KEY);
      return session;
    },
    write(session) {
      if (typeof window !== "undefined") window.localStorage.setItem(KEY, JSON.stringify(session));
    },
    clear() {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(KEY);
        window.localStorage.removeItem(LEGACY_KEY);
      }
    },
  };
}

/** @deprecated Mock service compatibility only. Authentication no longer defaults to an actor. */
export function readSessionUserId(): string | null {
  return browserAuthSessionStore().read()?.userId ?? null;
}
