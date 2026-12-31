import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { ShortlistsPage } from "@/components/shortlists/shortlists-page";
import { requireOrganizer } from "@/lib/require-organizer";

export const Route = createFileRoute("/shortlists/")({
  beforeLoad: requireOrganizer,
  component: () => (
    <AppShell>
      <ShortlistsPage />
    </AppShell>
  ),
});
