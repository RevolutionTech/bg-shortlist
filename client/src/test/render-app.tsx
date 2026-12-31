import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import type { Auth } from "@/lib/auth";
import { createAppRouter } from "@/router";

/** A fake sign-in. `accessToken` is what a signed-in organizer has, or null. */
export function fakeAuth(options: {
  accessToken: string | null;
  signInErrorMessage?: string;
}): Auth & { signedOut: () => boolean } {
  let accessToken = options.accessToken;
  let signedOut = false;
  return {
    getAccessToken: async () => accessToken,
    signIn: async () => {
      if (options.signInErrorMessage) return { errorMessage: options.signInErrorMessage };
      accessToken = "fresh-token";
      return { errorMessage: null };
    },
    signInWithGoogle: async () => ({ errorMessage: null }),
    takeRedirectProblem: async () => null,
    signOut: async () => {
      accessToken = null;
      signedOut = true;
    },
    signedOut: () => signedOut,
  };
}

export function renderApp(
  url: string,
  auth: Auth,
  options: { localStorage?: Record<string, string> } = {},
) {
  window.localStorage.clear();
  for (const [key, value] of Object.entries(options.localStorage ?? {})) {
    window.localStorage.setItem(key, value);
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(queryClient, auth, createMemoryHistory({ initialEntries: [url] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

export type RecordedRequest = {
  url: URL;
  method: string;
  headers: Headers;
  /** The JSON body that was sent, or undefined when there was none. */
  json: unknown;
};

/** Stubs fetch. Returns the requests, so tests can check what the page asked for. */
export function stubApi(
  respond: (url: URL, request: RecordedRequest) => Response | Promise<Response>,
) {
  const requests: RecordedRequest[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = new URL(request ? request.url : String(input), "http://localhost");
      const bodyText = request ? await request.clone().text() : init?.body;
      const recorded: RecordedRequest = {
        url,
        method: (request?.method ?? init?.method ?? "GET").toUpperCase(),
        headers: new Headers(request?.headers ?? init?.headers),
        json: typeof bodyText === "string" && bodyText !== "" ? JSON.parse(bodyText) : undefined,
      };
      requests.push(recorded);
      return respond(url, recorded);
    }),
  );
  return requests;
}
