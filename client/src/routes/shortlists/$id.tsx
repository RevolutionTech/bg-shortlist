import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { ShortlistPage } from "@/components/shortlists/shortlist-page";

export const Route = createFileRoute("/shortlists/$id")({
  beforeLoad: async ({ context }) => {
    if (!(await context.auth.getAccessToken())) throw redirect({ to: "/sign-in" });
  },
  component: ShortlistRoute,
});

function ShortlistRoute() {
  const { id } = Route.useParams();
  return (
    <AppShell>
      <ShortlistPage id={id} />
    </AppShell>
  );
}
