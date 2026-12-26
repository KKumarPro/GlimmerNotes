import { createContext, ReactNode, useContext } from "react";
import { useQuery, useMutation, UseMutationResult } from "@tanstack/react-query";
import type { InsertUser, PublicUser } from "@shared/schema";
import { apiRequest, fetchUser, queryClient, USER_KEY } from "../lib/queryClient";
import { useToast } from "@/hooks/use-toast";

type LoginData = Pick<InsertUser, "username" | "password">;

type AuthContextType = {
  user: PublicUser | null;
  isLoading: boolean;
  error: Error | null;
  loginMutation: UseMutationResult<PublicUser, Error, LoginData>;
  /** Null after the account is gone. */
  setUser: (user: PublicUser | null) => void;
  logoutMutation: UseMutationResult<void, Error, void>;
  registerMutation: UseMutationResult<PublicUser, Error, InsertUser>;
};

const AuthContext = createContext<AuthContextType | null>(null);

/** Switches account and forgets everything loaded for the previous one. */
function setUser(user: PublicUser | null) {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== USER_KEY[0] });
  queryClient.setQueryData(USER_KEY, user);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const showError = (title: string) => (error: Error) =>
    toast({ title, description: error.message, variant: "destructive" });

  const { data: user, error, isLoading } = useQuery<PublicUser | null, Error>({
    queryKey: USER_KEY,
    queryFn: fetchUser,
  });

  const loginMutation = useMutation({
    mutationFn: async (credentials: LoginData): Promise<PublicUser> =>
      (await apiRequest("POST", "/api/login", credentials)).json(),
    onSuccess: setUser,
    onError: showError("Login failed"),
  });

  const registerMutation = useMutation({
    mutationFn: async (values: InsertUser): Promise<PublicUser> =>
      (await apiRequest("POST", "/api/register", values)).json(),
    onSuccess: setUser,
    onError: showError("Registration failed"),
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/logout");
    },
    onSuccess: () => setUser(null),
    onError: showError("Logout failed"),
  });

  return (
    <AuthContext.Provider
      value={{ user: user ?? null, isLoading, error, setUser, loginMutation, logoutMutation, registerMutation }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
