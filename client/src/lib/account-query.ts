import { queryOptions } from "@tanstack/react-query";
import type { ApiClient } from "./api";

/** The signed-in account, or null when the server does not accept its token. */
export function accountQueryOptions(api: ApiClient) {
  return queryOptions({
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
}
