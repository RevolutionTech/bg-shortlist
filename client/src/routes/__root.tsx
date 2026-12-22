import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { BggAttribution } from "@/components/bgg-attribution";
import type { RouterContext } from "@/router";

export const Route = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="flex-1">
        <Outlet />
      </main>
      <BggAttribution />
    </div>
  ),
});
