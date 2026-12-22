import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/sign-in")({
  beforeLoad: async ({ context }) => {
    if (await context.auth.getAccessToken()) throw redirect({ to: "/" });
  },
  component: SignInPage,
});

function SignInPage() {
  const { auth } = Route.useRouteContext();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setIsSigningIn(true);
    setErrorMessage(null);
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
        <CardContent>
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
            {errorMessage && (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage}
              </p>
            )}
            <Button type="submit" disabled={isSigningIn}>
              {isSigningIn ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
