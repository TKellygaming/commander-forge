import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import type { PublicUser } from "@shared/schema";
import { apiRequest, getQueryFn } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

type Mode = "login" | "register";

interface AuthContextValue {
  user: PublicUser | null;
  isLoading: boolean;
  /** Runs the action now when signed in, otherwise after a successful sign-in. */
  requireAuth: (action?: () => void, reason?: string) => boolean;
  openAuth: (mode?: Mode, reason?: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const ME_QUERY_KEY = ["/api/auth/me"] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: user, isLoading } = useQuery<PublicUser | null>({
    queryKey: ME_QUERY_KEY,
    queryFn: getQueryFn<PublicUser | null>({ on401: "returnNull" }),
  });
  const [dialog, setDialog] = useState<{ open: boolean; mode: Mode; reason?: string }>({
    open: false,
    mode: "login",
  });
  const pending = useRef<(() => void) | null>(null);

  const openAuth = useCallback((mode: Mode = "login", reason?: string) => {
    setDialog({ open: true, mode, reason });
  }, []);

  const requireAuth = useCallback(
    (action?: () => void, reason?: string) => {
      if (user) {
        action?.();
        return true;
      }
      pending.current = action ?? null;
      setDialog({ open: true, mode: "login", reason });
      return false;
    },
    [user],
  );

  const onAuthenticated = useCallback(
    (next: PublicUser) => {
      queryClient.setQueryData(ME_QUERY_KEY, next);
      queryClient.invalidateQueries({ queryKey: ["/api/decks"] });
      setDialog((current) => ({ ...current, open: false }));
      const action = pending.current;
      pending.current = null;
      if (action) setTimeout(action, 0);
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest("POST", "/api/auth/logout");
    } finally {
      queryClient.setQueryData(ME_QUERY_KEY, null);
      queryClient.removeQueries({ queryKey: ["/api/decks"] });
      toast({ title: "Signed out", description: "See you next game!" });
    }
  }, [queryClient, toast]);

  const value = useMemo<AuthContextValue>(
    () => ({ user: user ?? null, isLoading, requireAuth, openAuth, logout }),
    [user, isLoading, requireAuth, openAuth, logout],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthDialog
        open={dialog.open}
        mode={dialog.mode}
        reason={dialog.reason}
        onModeChange={(mode) => setDialog((current) => ({ ...current, mode }))}
        onOpenChange={(open) => {
          if (!open) pending.current = null;
          setDialog((current) => ({ ...current, open }));
        }}
        onAuthenticated={onAuthenticated}
      />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

function AuthDialog({
  open,
  mode,
  reason,
  onModeChange,
  onOpenChange,
  onAuthenticated,
}: {
  open: boolean;
  mode: Mode;
  reason?: string;
  onModeChange: (mode: Mode) => void;
  onOpenChange: (open: boolean) => void;
  onAuthenticated: (user: PublicUser) => void;
}) {
  const { toast } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest(
        "POST",
        mode === "login" ? "/api/auth/login" : "/api/auth/register",
        { username, password },
      );
      return (await res.json()) as PublicUser;
    },
    onSuccess: (user) => {
      setPassword("");
      setConfirm("");
      setError(null);
      toast({
        title: mode === "login" ? "Welcome back, " + user.username + "!" : "Account created",
        description: mode === "login" ? "You're signed in." : "Your decks will now be saved to your account.",
      });
      onAuthenticated(user);
    },
    onError: (err: Error) => setError(err.message),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (mode === "register" && password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-white/10 bg-background/95 backdrop-blur-xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {mode === "login" ? "Sign in" : "Create your account"}
          </DialogTitle>
          <DialogDescription>
            {reason ?? "Save your decks and shopping progress to your account."}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={mode}
          onValueChange={(value) => {
            setError(null);
            onModeChange(value as Mode);
          }}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="login" data-testid="tab-login">Sign in</TabsTrigger>
            <TabsTrigger value="register" data-testid="tab-register">Sign up</TabsTrigger>
          </TabsList>
        </Tabs>

        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="auth-username">Username</Label>
            <Input
              id="auth-username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              minLength={3}
              maxLength={32}
              required
              data-testid="input-username"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="auth-password">Password</Label>
            <Input
              id="auth-password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              maxLength={128}
              required
              data-testid="input-password"
            />
            {mode === "register" && (
              <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            )}
          </div>
          {mode === "register" && (
            <div className="space-y-2">
              <Label htmlFor="auth-confirm">Confirm password</Label>
              <Input
                id="auth-confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
                data-testid="input-confirm-password"
              />
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-md border border-red-400/20 bg-red-950/30 px-3 py-2 text-sm text-red-200">
              {error}
            </p>
          )}

          <Button
            type="submit"
            className="w-full bg-primary hover:bg-primary/90"
            disabled={mutation.isPending || !username || !password}
            data-testid="button-auth-submit"
          >
            {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {mode === "login" ? "Sign in" : "Create account"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
