import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import {
  type ShortlistListItem,
  type ShortlistPhase,
  useShortlists,
} from "@/lib/shortlist-queries";
import { dateRangeText, gamesText, PHASE_LABELS, peopleText } from "@/shortlists/shortlist-display";
import { Button } from "../ui/button";

const GROUPS: { phase: ShortlistPhase; title: string }[] = [
  { phase: "open", title: "Open" },
  { phase: "draft", title: "Draft" },
  { phase: "past", title: "Past" },
];

function ShortlistCard({ shortlist }: { shortlist: ShortlistListItem }) {
  return (
    <li>
      <Link
        to="/shortlists/$id"
        params={{ id: shortlist.id }}
        className="flex flex-col gap-1 rounded-xl border bg-card p-3 hover:bg-muted"
      >
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 font-medium break-words">{shortlist.name}</span>
          <Badge variant="secondary">{PHASE_LABELS[shortlist.phase]}</Badge>
        </span>
        <span className="text-sm text-muted-foreground">
          {dateRangeText(shortlist.startDate, shortlist.endDate)}
          {shortlist.location && ` · ${shortlist.location}`}
        </span>
        <span className="text-sm text-muted-foreground">
          {gamesText(shortlist.gameCount)} · {peopleText(shortlist.participantCount)}
        </span>
      </Link>
    </li>
  );
}

export function ShortlistsPage() {
  const shortlists = useShortlists();

  return (
    <>
      <h2 className="text-lg font-semibold">Shortlists</h2>
      {shortlists.isPending && (
        <p className="py-6 text-center text-muted-foreground">Loading shortlists…</p>
      )}
      {shortlists.isError && (
        <div role="alert" className="flex flex-col items-center gap-2 py-6 text-center">
          <p className="text-destructive">Could not load the shortlists.</p>
          <Button variant="outline" onClick={() => shortlists.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {shortlists.data?.length === 0 && (
        <p className="py-6 text-center text-muted-foreground">
          No shortlists yet. Open the{" "}
          <Link to="/" className="underline">
            games page
          </Link>
          , set a filter, and choose Create shortlist.
        </p>
      )}
      {GROUPS.map(({ phase, title }) => {
        const items = (shortlists.data ?? []).filter((item) => item.phase === phase);
        if (items.length === 0) return null;
        return (
          <section key={phase} aria-label={title} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
            <ul className="flex flex-col gap-2">
              {items.map((item) => (
                <ShortlistCard key={item.id} shortlist={item} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
