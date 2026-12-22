import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@/domain/types";
import { getAuthService, getService } from "@/services";
import type { AuthCredentials, AuthUser } from "@/services/auth-service";

interface SessionValue {
  user: AuthUser | null;
  users: User[];
  isLoading: boolean;
  signIn: (credentials: AuthCredentials) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Authentication session boundary for the UI. Mock authentication is development-only. */
export function SessionProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const users = useQuery({
    queryKey: ["users"],
    queryFn: () => getService().listUsers(),
    enabled: Boolean(user),
    staleTime: Infinity,
  });

  useEffect(() => {
    void getAuthService()
      .restoreSession()
      .then((result) => setUser(result?.user ?? null))
      .finally(() => setIsLoading(false));
  }, []);

  const signIn = useCallback(
    async (credentials: AuthCredentials) => {
      const result = await getAuthService().signIn(credentials);
      setUser(result.user);
      await queryClient.invalidateQueries();
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    await getAuthService().signOut();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo(() => {
    return { user, users: users.data ?? [], isLoading, signIn, signOut };
  }, [user, users.data, isLoading, signIn, signOut]);

  if (isLoading) return <>{fallback}</>;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
