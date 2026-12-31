import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SignInProblem } from "@/lib/auth";

const PROBLEM_MESSAGES: Record<SignInProblem, string> = {
  no_access: "This account does not have access to BG Shortlist.",
  sign_in_failed: "Sign in with Google did not finish. Try again.",
};

export const Route = createFileRoute("/sign-in")({
  // Only the name of a problem comes from the address, never a text to show.
  validateSearch: ({ problem }: Record<string, unknown>): { problem?: SignInProblem } =>
    problem === "no_access" || problem === "sign_in_failed" ? { problem } : {},
  beforeLoad: async ({ context }) => {
    // Taken also when somebody is signed in, so that it does not show after a later sign-out.
    const problem = await context.auth.takeRedirectProblem();
    // This waits until the sign-in of a redirect from Google has ended.
    if (await context.auth.getAccessToken()) throw redirect({ to: "/" });
    // The redirect also removes the error that Supabase put in the address.
    if (problem) throw redirect({ to: "/sign-in", search: { problem }, replace: true });
  },
  component: SignInPage,
});

function SignInPage() {
  const { auth } = Route.useRouteContext();
  const { problem } = Route.useSearch();
  const navigate = useNavigate();
  const isPasswordSignInEnabled = import.meta.env.VITE_ENABLE_PASSWORD_SIGN_IN === "true";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const alertMessage = errorMessage ?? (problem ? PROBLEM_MESSAGES[problem] : null);

  async function clearMessage() {
    setErrorMessage(null);
    if (problem) await navigate({ to: "/sign-in", search: {}, replace: true });
  }

  async function handleGoogleSignIn() {
    await clearMessage();
    const result = await auth.signInWithGoogle();
    setErrorMessage(result.errorMessage);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setIsSigningIn(true);
    await clearMessage();
    const result = await auth.signIn(email, password);
    setIsSigningIn(false);
    if (result.errorMessage) {
      setErrorMessage(result.errorMessage);
      return;
    }
    await navigate({ to: "/" });
  }

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-4 px-4 py-10">
      <Card>
        <CardHeader className="flex flex-col gap-3">
          <img
            src="/logo.png"
            alt=""
            className="mx-auto size-24 dark:rounded-xl dark:bg-white dark:p-1.5"
          />
          <h1 className="self-center text-lg font-semibold">Sign in</h1>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {alertMessage && (
            <p role="alert" className="text-sm text-destructive">
              {alertMessage}
            </p>
          )}
          <Button variant="outline" onClick={handleGoogleSignIn}>
            Sign in with Google
          </Button>
          {isPasswordSignInEnabled && (
            <>
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <span aria-hidden className="h-px flex-1 bg-border" />
                or
                <span aria-hidden className="h-px flex-1 bg-border" />
              </div>
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
                <Button type="submit" disabled={isSigningIn}>
                  {isSigningIn ? "Signing in…" : "Sign in"}
                </Button>
              </form>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
