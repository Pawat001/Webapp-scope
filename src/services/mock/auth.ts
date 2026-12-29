import type {
  AuthCredentials,
  AuthResult,
  AuthService,
  AuthSession,
  AuthUser,
} from "../auth-service";
import type { Role, User } from "@/domain/types";
import { ServiceError } from "../assessment-service";

export interface AuthSessionStore {
  read(): AuthSession | null;
  write(session: AuthSession): void;
  clear(): void;
}

export interface MockAuthDeps {
  store: AuthSessionStore;
  getUsers: () => Promise<User[]>;
  now?: () => number;
  sessionHours?: number;
}

export const MOCK_ACCOUNTS: ReadonlyArray<{
  username: string;
  email: string;
  password: string;
  userId: string;
}> = [
  {
    username: "admin",
    email: "kanya.s@university.example",
    password: "admin123",
    userId: "u_admin",
  },
  {
    username: "personnel1",
    email: "piya.t@university.example",
    password: "personnel123",
    userId: "u_p1",
  },
  {
    username: "personnel2",
    email: "waraporn.s@university.example",
    password: "personnel123",
    userId: "u_p4",
  },
  {
    username: "hr1",
    email: "napatsorn.i@university.example",
    password: "hr123",
    userId: "u_p2",
  },
];

export function createMockAuth(deps: MockAuthDeps): AuthService {
  const now = deps.now ?? (() => Date.now());
  const sessionHours = deps.sessionHours ?? 8;

  const authUser = (user: User): AuthUser => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    position: user.position,
  });

  const validSession = (session: AuthSession | null): AuthSession | null => {
    if (!session) return null;
    if (new Date(session.expiresAt).getTime() <= now()) {
      deps.store.clear();
      return null;
    }
    if (session.role !== "admin" && session.role !== "personnel") {
      deps.store.clear();
      return null;
    }
    return session;
  };

  const getSessionUser = async (): Promise<{ session: AuthSession; user: AuthUser } | null> => {
    const session = validSession(deps.store.read());
    if (!session) return null;
    const user = (await deps.getUsers()).find((item) => item.id === session.userId);
    if (!user || user.role !== session.role) {
      deps.store.clear();
      return null;
    }
    return { session, user: authUser(user) };
  };

  return {
    async signIn(credentials: AuthCredentials): Promise<AuthResult> {
      const identifier = credentials.username.trim().toLowerCase();
      const account = MOCK_ACCOUNTS.find(
        (item) => item.username === identifier || item.email === identifier,
      );
      if (!account || account.password !== credentials.password) {
        throw new ServiceError("FORBIDDEN", "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
      }
      const user = (await deps.getUsers()).find((item) => item.id === account.userId);
      if (!user) throw new ServiceError("FORBIDDEN", "ไม่พบบัญชีผู้ใช้สำหรับเข้าสู่ระบบ");
      const session: AuthSession = {
        userId: user.id,
        role: user.role as Role,
        expiresAt: new Date(now() + sessionHours * 3600_000).toISOString(),
      };
      deps.store.write(session);
      return { session, user: authUser(user) };
    },
    async signOut() {
      deps.store.clear();
    },
    async getSession() {
      return validSession(deps.store.read());
    },
    async restoreSession() {
      const restored = await getSessionUser();
      return restored ? { session: restored.session, user: restored.user } : null;
    },
    async getCurrentUser() {
      return (await getSessionUser())?.user ?? null;
    },
  };
}
