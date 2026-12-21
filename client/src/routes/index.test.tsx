import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAuth, renderApp, stubApi } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the organizer home page", () => {
  it("sends a visitor who is not signed in to the sign-in page", async () => {
    const router = renderApp("/", fakeAuth({ accessToken: null }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("shows the email of the signed-in organizer, from the server", async () => {
    const requests = stubApi(() =>
      Response.json({ id: "1", email: "organizer@example.test" }, { status: 200 }),
    );
    renderApp("/", fakeAuth({ accessToken: "valid-token" }));

    expect(await screen.findByText("organizer@example.test")).toBeInTheDocument();
    expect(requests[0]?.url.pathname).toBe("/api/me");
    expect(requests[0]?.headers.get("Authorization")).toBe("Bearer valid-token");
  });

  it("signs out and returns to the sign-in page", async () => {
    stubApi(() => Response.json({ id: "1", email: "organizer@example.test" }, { status: 200 }));
    const auth = fakeAuth({ accessToken: "valid-token" });
    const router = renderApp("/", auth);

    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/sign-in"));
    expect(auth.signedOut()).toBe(true);
  });

  it("tells the organizer when the server rejects the session", async () => {
    stubApi(() => Response.json({ error: "Sign in to continue." }, { status: 401 }));
    renderApp("/", fakeAuth({ accessToken: "expired-token" }));

    expect(await screen.findByText(/session has ended/i)).toBeInTheDocument();
  });
});
