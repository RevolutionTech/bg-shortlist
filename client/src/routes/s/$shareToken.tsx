import { createFileRoute } from "@tanstack/react-router";
import { SharedShortlistPage } from "@/components/participant/shared-shortlist-page";
import { validateShareSearch } from "@/participant/share-search-params";

export const Route = createFileRoute("/s/$shareToken")({
  validateSearch: validateShareSearch,
  component: SharedShortlistRoute,
});

function SharedShortlistRoute() {
  const { shareToken } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <SharedShortlistPage
      shareToken={shareToken}
      search={search}
      onSearchChange={(next) => navigate({ search: next, replace: true })}
    />
  );
}
