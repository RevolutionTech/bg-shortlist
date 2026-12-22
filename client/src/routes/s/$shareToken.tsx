import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/s/$shareToken")({
  component: SharedShortlistPage,
});

function SharedShortlistPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 py-6">
      <h1 className="text-xl font-semibold">Shortlist</h1>
      <p className="text-muted-foreground">The shortlist page is coming soon.</p>
    </div>
  );
}
