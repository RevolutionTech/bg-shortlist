import { Hono } from "hono";
import { z } from "zod";
import type { AccessTokenVerifier } from "../auth/access-token";
import { createOrganizerOnly, type OrganizerVariables } from "../auth/organizer-only";
import type { Database } from "../db/client";
import { asOrganizer } from "../db/roles";
import { filterDefinitionSchema } from "../filters/definition";
import { FilterRefusal } from "../filters/errors";
import { jsonBody } from "../validation";
import { getGameDetails } from "./details";
import { countGames, pickRandomGame, searchGames } from "./search";
import { SORTS } from "./sorts";

export const searchTextSchema = z.string().trim().min(1).max(100);

const countBodySchema = z.object({
  filter: filterDefinitionSchema.optional(),
  search: searchTextSchema.optional(),
});

const searchBodySchema = z.object({
  filter: filterDefinitionSchema.optional(),
  search: searchTextSchema.optional(),
  sort: z.enum(SORTS).default("name"),
  direction: z.enum(["asc", "desc"]).default("asc"),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).max(1_000_000).default(0),
});

const bggIdSchema = z.coerce.number().int().min(1).max(2_147_483_647);

export type GamesRoutesDependencies = {
  db: Database;
  verifyAccessToken: AccessTokenVerifier;
};

export function createGamesRoutes({ db, verifyAccessToken }: GamesRoutesDependencies) {
  const organizerOnly = createOrganizerOnly(verifyAccessToken);

  return new Hono<{ Variables: OrganizerVariables }>()
    .use(organizerOnly)
    .get("/:bggId", async (c) => {
      const bggId = bggIdSchema.safeParse(c.req.param("bggId"));
      const details = bggId.success
        ? await asOrganizer(db, c.get("organizerClaims"), (transaction) =>
            getGameDetails(transaction, bggId.data),
          )
        : null;
      return details ? c.json(details, 200) : c.json({ error: "not_found" as const }, 404);
    })
    .post("/count", jsonBody(countBodySchema), async (c) => {
      const { filter, search } = c.req.valid("json");
      try {
        const count = await asOrganizer(db, c.get("organizerClaims"), (transaction) =>
          countGames(transaction, filter, search),
        );
        return c.json({ count }, 200);
      } catch (error) {
        if (error instanceof FilterRefusal) return c.json(error.body, error.status);
        throw error;
      }
    })
    .post("/random", jsonBody(countBodySchema), async (c) => {
      const { filter, search } = c.req.valid("json");
      try {
        const game = await asOrganizer(db, c.get("organizerClaims"), (transaction) =>
          pickRandomGame(transaction, filter, search),
        );
        return c.json({ game }, 200);
      } catch (error) {
        if (error instanceof FilterRefusal) return c.json(error.body, error.status);
        throw error;
      }
    })
    .post("/search", jsonBody(searchBodySchema), async (c) => {
      const options = c.req.valid("json");
      try {
        const result = await asOrganizer(db, c.get("organizerClaims"), (transaction) =>
          searchGames(transaction, options),
        );
        return c.json(result, 200);
      } catch (error) {
        if (error instanceof FilterRefusal) return c.json(error.body, error.status);
        throw error;
      }
    });
}
