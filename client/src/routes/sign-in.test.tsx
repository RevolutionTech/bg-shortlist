import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAuth } from "@/lib/auth";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

beforeEach(() => {
  vi.stubEnv("VITE_ENABLE_PASSWORD_SIGN_IN", "true");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, "", "/");
});

const NO_ACCESS = "This account does not have access to BG Shortlist.";
const SIGN_IN_FAILED = "Sign in with Google did not finish. Try again.";

/** The real sign-in, on a page that the browser loaded at `address`. */
function supabaseAuthLoadedAt(address: string) {
  window.history.replaceState(null, "", address);
  return createSupabaseAuth("http://supabase.test", "test-publishable-key");
}

describe("the sign-in page", () => {
  it("shows the error message when sign-in fails, and stays on the page", async () => {
    const router = renderApp(
      "/sign-in",
      fakeAuth({ accessToken: null, signInErrorMessage: "Invalid login credentials" }),
    );

    await userEvent.type(await screen.findByLabelText("Email"), "organizer@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid login credentials");
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("opens the home page after a successful sign-in", async () => {
    startFakeServer({ games: [makeGame(13, "Catan")] });
    const router = renderApp("/sign-in", fakeAuth({ accessToken: null }));

    await userEvent.type(await screen.findByLabelText("Email"), "organizer@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "right-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(await screen.findByText("Catan")).toBeInTheDocument();
  });

  it("sends an organizer who is already signed in to the home page", async () => {
    startFakeServer({ games: [makeGame(13, "Catan")] });
    const router = renderApp("/sign-in", fakeAuth({ accessToken: "valid-token" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});

describe("the ways to sign in", () => {
  it.each([undefined, "", "false", "1"])(
    "offers only Google when the password variable is %j",
    async (value) => {
      vi.stubEnv("VITE_ENABLE_PASSWORD_SIGN_IN", value);
      renderApp("/sign-in", fakeAuth({ accessToken: null }));

      expect(
        await screen.findByRole("button", { name: "Sign in with Google" }),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
    },
  );
});

describe("an account that is not the organizer", () => {
  it.each(["/", "/?q=catan", "/shortlists", "/shortlists/abc"])(
    "is signed out at %s before the page asks for anything else",
    async (address) => {
      const server = startFakeServer({ games: [makeGame(13, "Catan")] });
      server.failNext("GET", /\/api\/me$/, 401, { error: "Sign in to continue." });
      const auth = fakeAuth({ accessToken: "token-of-another-account" });
      const router = renderApp(address, auth);

      expect(await screen.findByRole("alert")).toHaveTextContent(NO_ACCESS);
      expect(auth.signedOut()).toBe(true);
      expect(router.state.location.pathname).toBe("/sign-in");
      expect(server.requests.map((request) => request.url.pathname)).toEqual(["/api/me"]);
    },
  );

  it("sees the message after a password sign-in too", async () => {
    const server = startFakeServer();
    server.failNext("GET", /\/api\/me$/, 401, { error: "Sign in to continue." });
    const router = renderApp("/sign-in", fakeAuth({ accessToken: null }));

    await userEvent.type(await screen.findByLabelText("Email"), "other@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "right-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(NO_ACCESS);
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("is signed out after the organizer signed out on the same page", async () => {
    const server = startFakeServer({ games: [makeGame(13, "Catan")] });
    const auth = fakeAuth({ accessToken: "valid-token" });
    const router = renderApp("/", auth);
    await screen.findByText("Catan");
    await userEvent.click(screen.getByRole("button", { name: "Account" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));

    server.failNext("GET", /\/api\/me$/, 401, { error: "Sign in to continue." });
    await userEvent.type(await screen.findByLabelText("Email"), "other@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "right-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(NO_ACCESS);
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("no longer sees the message after a new attempt", async () => {
    const router = renderApp("/sign-in?problem=no_access", fakeAuth({ accessToken: null }));
    expect(await screen.findByRole("alert")).toHaveTextContent(NO_ACCESS);

    await userEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(router.state.location.search).toEqual({});
  });
});

describe("a failing account request", () => {
  it("keeps the organizer signed in and shows the games", async () => {
    const server = startFakeServer({ games: [makeGame(13, "Catan")] });
    server.failNext("GET", /\/api\/me$/, 500, { error: "boom" });
    const auth = fakeAuth({ accessToken: "valid-token" });
    const router = renderApp("/", auth);

    expect(await screen.findByText("Catan")).toBeInTheDocument();
    expect(auth.signedOut()).toBe(false);
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("a redirect from Google with an error", () => {
  it.each([
    ["signup_disabled", NO_ACCESS],
    ["unexpected_failure", SIGN_IN_FAILED],
  ])("shows a fixed message for %s", async (errorCode, message) => {
    const query = `error=access_denied&error_code=${errorCode}&error_description=Attacker+text`;
    const router = renderApp("/sign-in", supabaseAuthLoadedAt(`/sign-in?${query}#${query}`));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/Attacker text/)).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("does not show the message again after it was taken", async () => {
    const auth = supabaseAuthLoadedAt("/sign-in?error=access_denied&error_code=signup_disabled");

    expect(await auth.takeRedirectProblem()).toBe("no_access");
    expect(await auth.takeRedirectProblem()).toBe(null);
  });

  it("shows no message for an address with no error", async () => {
    renderApp("/sign-in", supabaseAuthLoadedAt("/sign-in"));

    expect(await screen.findByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("drops a problem in the address that the app does not know", async () => {
    renderApp("/sign-in?problem=Call+this+number", fakeAuth({ accessToken: null }));

    expect(await screen.findByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
