/** A shared handheld (Alert Picker), as the database answers when a PIN opens it (handheld_open). */
import { z } from "zod";

export const handheldOpenedSchema = z.object({
  /** False once an owner has taken this person off it. */
  here: z.boolean(),
  /** Everyone an owner has taken off it, so their names and PINs go from the device too. */
  removed: z.array(z.uuid()),
});
