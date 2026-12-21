import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { ShortlistsPage } from "@/components/shortlists/shortlists-page";

export const Route = createFileRoute("/shortlists/")({
  beforeLoad: async ({ context }) => {
    if (!(await context.auth.getAccessToken())) throw redirect({ to: "/sign-in" });
  },
  component: () => (
    <AppShell>
      <ShortlistsPage />
    </AppShell>
  ),
});
