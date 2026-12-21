import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { AppShell } from "@/components/app-shell";
import { GamesPage } from "@/components/games/games-page";
import { type GamesSearchParams, validateGamesSearch } from "@/games/search-params";

export const Route = createFileRoute("/")({
  validateSearch: validateGamesSearch,
  beforeLoad: async ({ context }) => {
    if (!(await context.auth.getAccessToken())) throw redirect({ to: "/sign-in" });
  },
  component: GamesRoute,
});

function GamesRoute() {
  const params = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const changeParams = useCallback(
    (changes: Partial<GamesSearchParams>) => {
      void navigate({ search: (previous) => ({ ...previous, ...changes }), replace: true });
    },
    [navigate],
  );

  return (
    <AppShell>
      <GamesPage params={params} onParamsChange={changeParams} />
    </AppShell>
  );
}
