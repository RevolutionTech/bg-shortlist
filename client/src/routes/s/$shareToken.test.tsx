import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeAuth, renderApp } from "@/test/render-app";

describe("the shared shortlist page", () => {
  it("opens for a visitor who is not signed in", async () => {
    renderApp("/s/abc123", fakeAuth({ accessToken: null }));

    expect(await screen.findByRole("heading", { name: "Shortlist" })).toBeInTheDocument();
  });
});
