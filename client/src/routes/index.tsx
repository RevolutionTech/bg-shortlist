import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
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
  const { auth, api, queryClient } = Route.useRouteContext();
  const params = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const organizer = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const response = await api.api.me.$get();
      // The type of the response leaves out 401, which only the sign-in check can send.
      const status: number = response.status;
      if (status === 401) return null;
      if (!response.ok) throw new Error(`Loading the account failed with status ${status}.`);
      return response.json();
    },
  });

  const changeParams = useCallback(
    (changes: Partial<GamesSearchParams>) => {
      void navigate({ search: (previous) => ({ ...previous, ...changes }), replace: true });
    },
    [navigate],
  );

  async function handleSignOut() {
    await auth.signOut();
    queryClient.clear();
    await navigate({ to: "/sign-in" });
  }

  return (
    <GamesPage
      params={params}
      onParamsChange={changeParams}
      accountEmail={organizer.data?.email ?? null}
      isSessionEnded={organizer.data === null}
      onSignOut={handleSignOut}
    />
  );
}
