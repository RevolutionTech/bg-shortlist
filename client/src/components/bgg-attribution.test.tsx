import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeShareView, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

async function expectLinkToBgg() {
  const link = await screen.findByRole("link", { name: "Powered by BGG" });
  expect(link).toHaveAttribute("href", "https://boardgamegeek.com");
}

describe("the BGG attribution", () => {
  it("shows on the sign-in page", async () => {
    startFakeServer();
    renderApp("/sign-in", fakeAuth({ accessToken: null }));

    await expectLinkToBgg();
  });

  it("shows on the games page", async () => {
    startFakeServer();
    renderApp("/", fakeAuth({ accessToken: "valid-token" }));

    await expectLinkToBgg();
  });

  it("shows on the participant page", async () => {
    startFakeServer({ shares: { "share-token": makeShareView() } });
    renderApp("/s/share-token", fakeAuth({ accessToken: null }));

    await expectLinkToBgg();
  });
});
