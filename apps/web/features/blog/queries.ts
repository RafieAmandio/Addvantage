import { cache } from "react";
import { apiGet } from "@/lib/api/client-server";
import type { AdminPost, AdminPostSummary, Post, PostSummary } from "@/features/blog/types";

export const listPosts = () => apiGet<PostSummary[]>("/blog").catch(() => []);

const orNull = (err: unknown) => {
  if (err instanceof Error && /^API 40[04]/.test(err.message)) return null;
  throw err;
};

/** Null only when there is no such post; an API outage throws, so a live post never answers 404. */
export const getPost = cache((slug: string) => apiGet<Post>(`/blog/${encodeURIComponent(slug)}`).catch(orNull));

export const listPostsForAdmin = () => apiGet<AdminPostSummary[]>("/blog/admin");
export const getPostForAdmin = (id: string) => apiGet<AdminPost>(`/blog/admin/${encodeURIComponent(id)}`).catch(orNull);
