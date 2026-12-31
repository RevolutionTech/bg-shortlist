import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { ShortlistPage } from "@/components/shortlists/shortlist-page";
import { requireOrganizer } from "@/lib/require-organizer";

export const Route = createFileRoute("/shortlists/$id")({
  beforeLoad: requireOrganizer,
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
