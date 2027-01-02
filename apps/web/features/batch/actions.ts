"use server";

import { apiPost } from "@/lib/api/client-server";
import { BatchApplicationSchema, BatchStartSchema, BatchStepSchema, BatchWaitlistSchema, StreamLeadSchema, StreamSubmitSchema } from "@tradevantage/shared/schema";

type Result = { ok: true; decideAt: string | null; telegram: string | null } | { ok: false; error: "invalid" | "reviewed" | "failed"; message?: string };

// Re-validated server-side before it reaches the API.
export async function submitBatchApplication(input: unknown): Promise<Result> {
  const parsed = BatchApplicationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    const { decideAt, telegram } = await apiPost<{ decideAt: string | null; telegram: string | null }>("/batch", parsed.data);
    return { ok: true, decideAt, telegram };
  } catch (err) {
    const e = err as { status?: number; apiMessage?: string };
    return e.status === 409 || e.status === 403 || e.status === 422 ? { ok: false, error: "reviewed", message: e.apiMessage } : { ok: false, error: "failed" };
  }
}

/** Saves the email the moment someone starts. `done` means this email already has an application in. */
export async function startBatchApplication(input: unknown): Promise<{ ok: true; id: string; done: boolean } | { ok: false }> {
  const parsed = BatchStartSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    return { ok: true, ...(await apiPost<{ id: string; done: boolean }>("/batch/start", parsed.data)) };
  } catch {
    return { ok: false };
  }
}

/** Saves a finished step. Nothing is lost if it fails: the last step sends everything again. */
export async function saveBatchStep(input: unknown): Promise<void> {
  const parsed = BatchStepSchema.safeParse(input);
  if (parsed.success) await apiPost("/batch/step", parsed.data).catch(() => {});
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

// Stream form (tradevantage.gg/free-weekend). Step 1 is saved on its own so drop-offs are kept.
export async function startStreamLead(input: unknown): Promise<{ ok: true; id: string; done: boolean } | { ok: false }> {
  const parsed = StreamLeadSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    const data = await apiPost<{ id: string; done: boolean }>("/batch/stream/lead", parsed.data);
    return { ok: true, ...data };
  } catch {
    return { ok: false };
  }
}

export async function submitStreamApplication(input: unknown): Promise<{ ok: true; number: number } | { ok: false; message?: string }> {
  const parsed = StreamSubmitSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    const data = await apiPost<{ number: number }>("/batch/stream/submit", parsed.data);
    return { ok: true, number: data.number };
  } catch (err) {
    return { ok: false, message: (err as { apiMessage?: string }).apiMessage };
  }
}
