import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { UserIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useApi } from "@/lib/queries";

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

  async function handleSignOut() {
    await auth.signOut();
    queryClient.clear();
    await navigate({ to: "/sign-in" });
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-3 pb-10">
      <header className="sticky top-0 z-10 -mx-3 flex items-center gap-1 border-b bg-background px-3 py-2">
        <h1 className="mr-auto min-w-0 truncate text-base font-semibold md:text-lg">
          Board Game Shortlist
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
            <Button variant="outline" size="sm" aria-label="Account">
              <UserIcon />
              <span className="hidden md:inline">Account</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {organizer.data?.email && <DropdownMenuLabel>{organizer.data.email}</DropdownMenuLabel>}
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
    </div>
  );
}
