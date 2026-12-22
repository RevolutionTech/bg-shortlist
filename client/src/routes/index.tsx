import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  beforeLoad: async ({ context }) => {
    if (!(await context.auth.getAccessToken())) throw redirect({ to: "/sign-in" });
  },
  component: OrganizerHomePage,
});

function OrganizerHomePage() {
  const { auth, api, queryClient } = Route.useRouteContext();
  const navigate = useNavigate();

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

  async function handleSignOut() {
    await auth.signOut();
    queryClient.clear();
    await navigate({ to: "/sign-in" });
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6">
      <h1 className="text-xl font-semibold">Board Game Shortlist</h1>
      {organizer.isPending && <p className="text-muted-foreground">Loading…</p>}
      {organizer.isError && (
        <p role="alert" className="text-destructive">
          Could not load your account.
        </p>
      )}
      {organizer.data === null && (
        <p role="alert" className="text-destructive">
          Your session has ended. Sign out and sign in again.
        </p>
      )}
      {organizer.data && (
        <p>
          Signed in as <span className="font-medium">{organizer.data.email}</span>
        </p>
      )}
      <div>
        <Button variant="outline" onClick={handleSignOut}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
