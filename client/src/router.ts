import { QueryClient } from "@tanstack/react-query";
import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { type ApiClient, createApiClient } from "./lib/api";
import type { Auth } from "./lib/auth";
import { routeTree } from "./routeTree.gen";

export type RouterContext = { queryClient: QueryClient; auth: Auth; api: ApiClient };

export function createAppRouter(queryClient: QueryClient, auth: Auth, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context: { queryClient, auth, api: createApiClient(auth) },
    history,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}

export function createAppQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
}
