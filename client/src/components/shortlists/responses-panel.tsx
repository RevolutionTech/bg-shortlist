import type { ShortlistParticipant, ShortlistPhase } from "@/lib/shortlist-queries";
import { ParticipantTag } from "./participant-dot";

function PeopleList({ title, people }: { title: string; people: ShortlistParticipant[] }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">
        {title} ({people.length})
      </h3>
      {people.length === 0 ? (
        <p className="text-sm text-muted-foreground">No one.</p>
      ) : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {people.map((person) => (
            <li key={person.id}>
              <ParticipantTag name={person.name} color={person.color} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ResponsesPanel({
  participants,
  phase,
}: {
  participants: ShortlistParticipant[];
  phase: ShortlistPhase;
}) {
  return (
    <section aria-label="Responses" className="flex flex-col gap-2 rounded-xl border p-3">
      <h2 className="font-semibold">Responses</h2>
      {participants.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {phase === "draft"
            ? "People can join after you open the shortlist."
            : "No one has joined yet."}
        </p>
      ) : (
        <>
          <PeopleList
            title="Responded"
            people={participants.filter((person) => person.responded)}
          />
          <PeopleList
            title="Not responded"
            people={participants.filter((person) => !person.responded)}
          />
        </>
      )}
    </section>
  );
}
