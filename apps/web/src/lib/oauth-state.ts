import { z } from "zod";

/** The Google round trip's state cookie: where to go afterwards, and a guest's bag to carry across. */
export const OAUTH_STATE = "as_oauth";
export const oauthStateSchema = z.object({ next: z.string(), handoff: z.string().length(64).optional() });
