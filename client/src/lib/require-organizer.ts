import { redirect } from "@tanstack/react-router";
import type { RouterContext } from "@/router";
import { accountQueryOptions } from "./account-query";

/** The `beforeLoad` of each page of the organizer. */
export async function requireOrganizer({ context }: { context: RouterContext }) {
  const { auth, api, queryClient } = context;
  const accountQuery = accountQueryOptions(api);

  if (!(await auth.getAccessToken())) {
    queryClient.removeQueries({ queryKey: accountQuery.queryKey });
    throw redirect({ to: "/sign-in" });
  }

  // This also runs on each change of the search params, so it asks for the account only once.
  // After that, the page shows a session that the server stops to accept.
  const asked = queryClient.getQueryState(accountQuery.queryKey);
  if (asked?.dataUpdatedAt || asked?.errorUpdatedAt) return;

  // A server that fails is not a reason to sign out or to block the page.
  const account = await queryClient
    .fetchQuery({ ...accountQuery, retry: false })
    .catch(() => undefined);
  if (account !== null) return;

  // The session must end before the redirect. With a session, /sign-in sends the person back.
  await auth.signOut();
  queryClient.clear();
  throw redirect({ to: "/sign-in", search: { problem: "no_access" } });
}
