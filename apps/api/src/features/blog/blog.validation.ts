import { z } from "zod";

/** Every field is optional: a new post starts empty and the editor saves as it goes. */
export const blogWriteSchema = z.object({
  title: z.string().max(200).optional(),
  subtitle: z.string().max(300).optional(),
  author: z.string().trim().min(1).max(80).optional(),
  // The editor's document. Its shape is checked where it is drawn (the web renderer skips what it does not know).
  body: z.object({ type: z.literal("doc"), content: z.array(z.record(z.unknown())).optional() }).optional(),
  published: z.boolean().optional(),
});

export type BlogWriteInput = z.infer<typeof blogWriteSchema>;
