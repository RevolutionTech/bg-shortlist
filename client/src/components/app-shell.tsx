import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { UserIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useApi, useSyncStatus } from "@/lib/queries";
import { hasSyncProblem, SyncStatusDialog, TimeText } from "./sync-status-dialog";

const NAV_LINK =
  "rounded-lg px-2 py-1 text-sm font-medium text-muted-foreground hover:bg-muted [&.active]:bg-muted [&.active]:text-foreground";

/** The header with the navigation and the account menu, and the page column below it. */
export function AppShell({ children }: { children: ReactNode }) {
  const { auth, queryClient } = useRouteContext({ from: "__root__" });
  const api = useApi();
  const navigate = useNavigate();

  const organizer = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const response = await api.api.me.$get();
      // The type of the response leaves out 401, which only the sign-in check can send.
      const status: number = response.status;
      if (status === 401) return null;
      if (!response.ok) throw new Error(`Loading the account failed with status ${status}.`);
      return response.json();
    },
  });

  const syncStatus = useSyncStatus();
  const [isShowingSyncStatus, setIsShowingSyncStatus] = useState(false);
  const hasProblem = hasSyncProblem(syncStatus.data);

  async function handleSignOut() {
    await auth.signOut();
    queryClient.clear();
    await navigate({ to: "/sign-in" });
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-3 pb-10">
      <header className="sticky top-0 z-10 -mx-3 flex items-center gap-1 border-b bg-background px-3 py-2">
        <h1 className="mr-auto flex min-w-0 items-center gap-2 text-base font-semibold md:text-lg">
          <img
            src="/logo.png"
            alt=""
            className="size-7 shrink-0 dark:rounded-md dark:bg-white dark:p-0.5"
          />
          BG Shortlist
        </h1>
        <nav aria-label="Main" className="flex shrink-0 gap-0.5">
          <Link to="/" className={NAV_LINK} activeOptions={{ exact: true }}>
            Games
          </Link>
          <Link to="/shortlists" className={NAV_LINK}>
            Shortlists
          </Link>
        </nav>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="relative"
              aria-label={hasProblem ? "Account, a sync failed" : "Account"}
            >
              <UserIcon />
              <span className="hidden md:inline">Account</span>
              {hasProblem && (
                <span
                  aria-hidden
                  className="absolute -top-1 -right-1 size-2.5 rounded-full bg-amber-500 ring-2 ring-background"
                />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-60">
            {organizer.data?.email && (
              <DropdownMenuLabel className="truncate" title={organizer.data.email}>
                {organizer.data.email}
              </DropdownMenuLabel>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="font-normal whitespace-nowrap">
              {syncStatus.data?.lastSuccessfulSyncAt ? (
                <>
                  Data synced <TimeText isoTime={syncStatus.data.lastSuccessfulSyncAt} />
                </>
              ) : (
                "Data not synced yet"
              )}
            </DropdownMenuLabel>
            <DropdownMenuItem
              className="whitespace-nowrap"
              onSelect={() => setIsShowingSyncStatus(true)}
            >
              Sync status
              {hasProblem && (
                <span className="ml-auto text-xs text-amber-600 dark:text-amber-400">Problem</span>
              )}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={handleSignOut}>Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {organizer.data === null && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">
          Your session has ended. Sign out and sign in again.
        </p>
      )}

      {children}

      {isShowingSyncStatus && (
        <SyncStatusDialog status={syncStatus.data} onClose={() => setIsShowingSyncStatus(false)} />
      )}
    </div>
  );
}
