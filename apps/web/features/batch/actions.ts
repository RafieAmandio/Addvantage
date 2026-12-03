"use server";

import { apiPost } from "@/lib/api/client-server";
import { BatchApplicationSchema, BatchWaitlistSchema } from "@tradevantage/shared/schema";

type Result = { ok: true } | { ok: false; error: "invalid" | "reviewed" | "failed"; message?: string };

// Re-validated server-side before it reaches the API.
export async function submitBatchApplication(input: unknown): Promise<Result> {
  const parsed = BatchApplicationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    await apiPost("/batch", parsed.data);
    return { ok: true };
  } catch (err) {
    const e = err as { status?: number; apiMessage?: string };
    return e.status === 409 || e.status === 403 ? { ok: false, error: "reviewed", message: e.apiMessage } : { ok: false, error: "failed" };
  }
}

export async function joinBatchWaitlist(input: unknown): Promise<{ ok: boolean }> {
  const parsed = BatchWaitlistSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    await apiPost("/batch/waitlist", parsed.data);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
