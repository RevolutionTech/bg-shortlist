import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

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
