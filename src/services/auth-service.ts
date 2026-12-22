import type { Role, User } from "@/domain/types";

export interface AuthCredentials {
  username: string;
  password: string;
}

export type AuthUser = Pick<User, "id" | "name" | "email" | "role" | "department" | "position">;

export interface AuthSession {
  userId: string;
  role: Role;
  expiresAt: string;
}

export interface AuthResult {
  session: AuthSession;
  user: AuthUser;
}

export interface AuthService {
  signIn(credentials: AuthCredentials): Promise<AuthResult>;
  signOut(): Promise<void>;
  getSession(): Promise<AuthSession | null>;
  restoreSession(): Promise<AuthResult | null>;
  getCurrentUser(): Promise<AuthUser | null>;
}
