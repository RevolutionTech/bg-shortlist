import { useSyncExternalStore } from "react";

/**
 * Follows a CSS media query. Where `matchMedia` does not exist (jsdom), the query counts as
 * matching, so a component renders its widest layout in tests unless a test stubs `matchMedia`.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => (typeof window.matchMedia === "function" ? window.matchMedia(query).matches : true),
    () => true,
  );
}

/** True from the `md` breakpoint of Tailwind up. */
export const useIsWide = () => useMediaQuery("(min-width: 768px)");
