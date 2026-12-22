import { beforeEach, describe, expect, it } from "vitest";
import type { AuthSession } from "@/services/auth-service";
import { createMockAuth, type AuthSessionStore } from "@/services/mock/auth";
import { buildSeed } from "@/services/mock/seed";

function memorySessionStore(initial: AuthSession | null = null) {
  let session = initial;
  const store: AuthSessionStore = {
    read: () => session,
    write: (value) => {
      session = value;
    },
    clear: () => {
      session = null;
    },
  };
  return { store, read: () => session };
}

describe("development mock authentication", () => {
  let now: number;
  let users = buildSeed(Date.now()).users;

  beforeEach(() => {
    now = Date.parse("2026-12-22T08:00:00.000Z");
    users = buildSeed(now).users;
  });

  it("allows the Admin and Personnel test accounts to sign in", async () => {
    const memory = memorySessionStore();
    const auth = createMockAuth({
      store: memory.store,
      getUsers: async () => users,
      now: () => now,
    });

    const admin = await auth.signIn({ username: "admin", password: "admin123" });
    expect(admin.user.role).toBe("admin");
    expect(admin.user.id).toBe("u_admin");

    await auth.signOut();
    const personnel = await auth.signIn({ username: "personnel1", password: "personnel123" });
    expect(personnel.user.role).toBe("personnel");
    expect(personnel.user.id).toBe("u_p1");
  });

  it("rejects invalid credentials", async () => {
    const memory = memorySessionStore();
    const auth = createMockAuth({
      store: memory.store,
      getUsers: async () => users,
      now: () => now,
    });
    await expect(auth.signIn({ username: "admin", password: "wrong" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("restores a valid session and clears an expired or invalid session", async () => {
    const validStore = memorySessionStore({
      userId: "u_p1",
      role: "personnel",
      expiresAt: "2026-12-22T10:00:00.000Z",
    });
    const auth = createMockAuth({
      store: validStore.store,
      getUsers: async () => users,
      now: () => now,
    });
    expect((await auth.restoreSession())?.user.id).toBe("u_p1");

    const expiredStore = memorySessionStore({
      userId: "u_p1",
      role: "personnel",
      expiresAt: "2026-12-22T07:00:00.000Z",
    });
    const expiredAuth = createMockAuth({
      store: expiredStore.store,
      getUsers: async () => users,
      now: () => now,
    });
    expect(await expiredAuth.restoreSession()).toBeNull();
    expect(expiredStore.read()).toBeNull();
  });

  it("signOut invalidates the active session", async () => {
    const memory = memorySessionStore();
    const auth = createMockAuth({
      store: memory.store,
      getUsers: async () => users,
      now: () => now,
    });
    await auth.signIn({ username: "admin", password: "admin123" });
    await auth.signOut();
    expect(await auth.getSession()).toBeNull();
  });

  it("the active role model has no reviewer role", () => {
    expect(users.some((user) => (user.role as string) === "reviewer")).toBe(false);
  });
});
