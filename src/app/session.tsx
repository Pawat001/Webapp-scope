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
import type { HrScopeSummary } from "@/services/assessment-service";
import type { AuthCredentials, AuthUser } from "@/services/auth-service";

const EMPTY_HR_SCOPE: HrScopeSummary = {
  hasHrAccess: false,
  faculties: [],
  assignments: [],
};

interface SessionValue {
  user: AuthUser | null;
  users: User[];
  hrScope: HrScopeSummary;
  isHrScopeLoading: boolean;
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
  const hrScope = useQuery({
    queryKey: ["hr-scope", user?.id],
    queryFn: () => getService().getMyHrScope(),
    enabled: Boolean(user),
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
    return {
      user,
      users: users.data ?? [],
      hrScope: hrScope.data ?? EMPTY_HR_SCOPE,
      isHrScopeLoading: Boolean(user) && hrScope.isPending,
      isLoading,
      signIn,
      signOut,
    };
  }, [user, users.data, hrScope.data, hrScope.isPending, isLoading, signIn, signOut]);

  if (isLoading) return <>{fallback}</>;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
