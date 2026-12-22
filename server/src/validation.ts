import { zValidator } from "@hono/zod-validator";
import type { ZodType } from "zod";

/** Validates a JSON body and answers 400 with the list of problems when it is not valid. */
export const jsonBody = <Schema extends ZodType>(schema: Schema) =>
  zValidator("json", schema, (result, c) => {
    if (!result.success) {
      return c.json({ error: "invalid_request" as const, issues: result.error.issues }, 400);
    }
  });

/** Validates path parameters and answers 404 when they are not valid. */
export const uuidParam = <Schema extends ZodType>(schema: Schema) =>
  zValidator("param", schema, (result, c) => {
    if (!result.success) return c.json({ error: "not_found" as const }, 404);
  });
