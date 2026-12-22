import { useState } from "react";

export const VIEWS = ["compact", "expanded", "grid"] as const;
export type GamesView = (typeof VIEWS)[number];

const STORAGE_KEY = "bg-shortlist.games-view";

function readStoredView(): GamesView {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return VIEWS.find((view) => view === stored) ?? "compact";
  } catch {
    return "compact";
  }
}

/** The list view. The choice stays in local storage and is not part of the address. */
export function useViewPreference() {
  const [view, setViewState] = useState<GamesView>(readStoredView);
  function setView(next: GamesView) {
    setViewState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // A browser that blocks storage still shows the chosen view until the page reloads.
    }
  }
  return [view, setView] as const;
}
