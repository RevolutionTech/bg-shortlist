import { type FormEvent, useState } from "react";
import { ParticipantTag } from "@/components/shortlists/participant-dot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ShareParticipant } from "@/lib/participant-queries";

export const MAX_NAME_LENGTH = 40;

function NameForm({
  label,
  submitLabel,
  initialName,
  isWorking,
  onSubmit,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  initialName: string;
  isWorking: boolean;
  onSubmit: (name: string) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initialName);
  const trimmed = name.trim();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (trimmed !== "") onSubmit(trimmed);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <label htmlFor="participant-name" className="text-sm font-medium">
        {label}
      </label>
      <div className="flex gap-2">
        <Input
          id="participant-name"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          onChange={(event) => setName(event.target.value)}
          className="h-11 flex-1 text-base"
        />
        <Button type="submit" className="h-11" disabled={isWorking || trimmed === ""}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" className="h-11" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/**
 * Who the person is on this shortlist. Before joining, a name form. After joining, the name with
 * its color and a way to change it.
 */
export function ParticipantIdentity({
  me,
  savedName,
  isJoining,
  joinErrorMessage,
  isRenaming,
  renameErrorMessage,
  onJoin,
  onRename,
}: {
  me: ShareParticipant | null;
  savedName: string | null;
  isJoining: boolean;
  joinErrorMessage: string | null;
  isRenaming: boolean;
  renameErrorMessage: string | null;
  onJoin: (name: string) => void;
  onRename: (name: string, onDone: () => void) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);

  if (me && isEditing) {
    return (
      <section aria-label="Your name" className="flex flex-col gap-2 rounded-xl border p-3">
        <NameForm
          label="Your name"
          submitLabel="Save"
          initialName={me.name}
          isWorking={isRenaming}
          onSubmit={(name) => onRename(name, () => setIsEditing(false))}
          onCancel={() => setIsEditing(false)}
        />
        {renameErrorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {renameErrorMessage}
          </p>
        )}
      </section>
    );
  }
  if (me) {
    return (
      <section
        aria-label="Your name"
        className="flex items-center gap-2 rounded-xl border p-3 text-sm"
      >
        <span className="font-medium">You:</span>
        <ParticipantTag name={me.name} color={me.color} className="min-w-0 flex-1" />
        <Button type="button" variant="outline" size="sm" onClick={() => setIsEditing(true)}>
          Change
        </Button>
      </section>
    );
  }
  if (isJoining && savedName) {
    return (
      <section aria-label="Your name" className="rounded-xl border p-3 text-sm">
        Joining as {savedName}…
      </section>
    );
  }
  return (
    <section aria-label="Your name" className="flex flex-col gap-2 rounded-xl border p-3">
      <NameForm
        label="Your name"
        submitLabel="Join"
        initialName={savedName ?? ""}
        isWorking={isJoining}
        onSubmit={onJoin}
      />
      <p className="text-sm text-muted-foreground">Enter your name to mark the games you want.</p>
      {joinErrorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {joinErrorMessage}
        </p>
      )}
    </section>
  );
}
