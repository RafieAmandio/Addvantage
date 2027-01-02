"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { apiDelete, apiPost, apiPut } from "@/lib/api/client-server";
import type { AdminPostSummary, DocNode } from "@/features/blog/types";

export interface PostPatch {
  title?: string;
  subtitle?: string;
  author?: string;
  body?: DocNode;
  published?: boolean;
}

export async function createPost(): Promise<void> {
  await requireAdmin();
  const { id } = await apiPost<{ id: string }>("/blog");
  redirect(`/admin/blog/${id}`);
}

/** The API checks the admin and the fields. Null means it was not saved. */
export async function savePost(id: string, patch: PostPatch): Promise<AdminPostSummary | null> {
  try {
    return await apiPut<AdminPostSummary>(`/blog/${encodeURIComponent(id)}`, patch);
  } catch {
    return null;
  }
}

export async function deletePost(id: string): Promise<void> {
  await requireAdmin();
  await apiDelete(`/blog/${encodeURIComponent(id)}`);
  redirect("/admin/blog");
}
