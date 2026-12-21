import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SyncStatus } from "@/lib/queries";
import { formatExactTime, formatRelativeTime } from "@/lib/relative-time";

export function hasSyncProblem(status: SyncStatus | undefined) {
  return status?.jobs.some((job) => job.lastFailure !== null) ?? false;
}

/** A relative time. The exact time shows when the pointer rests on it. */
export function TimeText({ isoTime }: { isoTime: string }) {
  return (
    <time dateTime={isoTime} title={formatExactTime(isoTime)}>
      {formatRelativeTime(isoTime)}
    </time>
  );
}

export function SyncStatusDialog({
  status,
  onClose,
}: {
  status: SyncStatus | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Sync status</DialogTitle>
          <DialogDescription>
            Where-to-play syncs the data from BoardGameGeek. Times are in your local time.
          </DialogDescription>
        </DialogHeader>

        {status === undefined && (
          <p className="text-muted-foreground">Could not load the status.</p>
        )}
        {status && status.jobs.length === 0 && (
          <p className="text-muted-foreground">No sync has run yet.</p>
        )}
        {status && status.jobs.length > 0 && (
          <ul aria-label="Sync jobs" className="flex flex-col gap-3">
            {status.jobs.map((job) => (
              <li key={job.job} className="flex flex-col gap-0.5">
                <p className="font-medium">{job.job}</p>
                <p className="text-muted-foreground">
                  Last success:{" "}
                  {job.lastSuccessAt ? (
                    <>
                      <TimeText isoTime={job.lastSuccessAt} /> ({formatExactTime(job.lastSuccessAt)}
                      )
                    </>
                  ) : (
                    "never"
                  )}
                </p>
                {job.lastFailure && (
                  <p className="break-words text-destructive">
                    Failed <TimeText isoTime={job.lastFailure.at} /> (
                    {formatExactTime(job.lastFailure.at)}
                    ): {job.lastFailure.error ?? "No error text."}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
