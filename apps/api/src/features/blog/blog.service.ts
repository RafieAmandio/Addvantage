import { randomUUID } from "node:crypto";
import { Prisma } from "@tradevantage/db";
import { NotFoundError, ValidationError } from "@/core/errors/index.js";
import { memo } from "@/core/utils/memo.js";
import { blogRepository } from "./blog.repository.js";
import type { BlogWriteInput } from "./blog.validation.js";

const WORDS_PER_MINUTE = 230;
/** Candles kept for a cover: about what a card can show. */
const COVER_BARS = 64;
const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };

/**
 * What the list page needs from a post's body: minutes to read (words, plus 20 seconds for each chart or
 * picture), its first picture (cover and share image), and its first chart, the cover of a post without one.
 */
export function summarise(doc: unknown): { readingMinutes: number; coverUrl: string | null; coverChart: object | null } {
  let words = 0;
  let figures = 0;
  let coverUrl: string | null = null;
  let coverChart: object | null = null;
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as { type?: unknown; text?: unknown; content?: unknown; attrs?: Record<string, unknown> | null };
    if (typeof n.text === "string") words += n.text.split(/\s+/).filter(Boolean).length;
    if (n.type === "chart" || n.type === "image") figures += 1;
    const src = n.type === "image" ? n.attrs?.src : null;
    if (typeof src === "string" && /^https?:\/\//.test(src)) coverUrl ??= src;
    if (n.type === "chart" && Array.isArray(n.attrs?.bars)) {
      const { symbol, interval, bars, shapes } = n.attrs as { bars: unknown[] } & Record<string, unknown>;
      coverChart ??= { symbol, interval, bars: bars.slice(-COVER_BARS), shapes };
    }
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(doc);
  return { readingMinutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE + figures / 3)), coverUrl, coverChart };
}

export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-+|-+$/g, "");
}

async function freeSlug(title: string): Promise<string> {
  const base = slugify(title) || "post";
  // "admin" would collide with the admin routes.
  if (base !== "admin" && !(await blogRepository.slugTaken(base))) return base;
  return `${base}-${randomUUID().slice(0, 6)}`;
}

export const blogService = {
  listPublished: () => memo("blog:list", 60_000, () => blogRepository.listPublished()),

  async getBySlug(slug: string) {
    const post = await memo(`blog:slug:${slug}`, 60_000, () => blogRepository.findPublishedBySlug(slug));
    if (!post) throw new NotFoundError("Post not found");
    return post;
  },

  listAll: () => blogRepository.listAll(),

  async getById(id: string) {
    const post = await blogRepository.findById(id);
    if (!post) throw new NotFoundError("Post not found");
    return post;
  },

  create: () => blogRepository.create({ slug: `draft-${randomUUID()}`, body: EMPTY_DOC }),

  async update(id: string, data: BlogWriteInput) {
    const post = await blogService.getById(id);
    const { body, ...rest } = data;
    const row: Prisma.BlogPostUpdateInput = rest;
    if (body) {
      row.body = body as Prisma.InputJsonValue;
      const { coverChart, ...summary } = summarise(body);
      Object.assign(row, summary, { coverChart: coverChart ?? Prisma.DbNull });
    }

    const title = (data.title ?? post.title).trim();
    if ((data.published ?? post.published) && !title) throw new ValidationError(["A published post needs a title"]);

    // The first publish fixes the address and the date. Both stay put afterwards, so shared links keep working.
    if (data.published && !post.publishedAt) {
      row.slug = await freeSlug(title);
      row.publishedAt = new Date();
    }
    return blogRepository.update(id, row);
  },

  async delete(id: string) {
    await blogService.getById(id);
    await blogRepository.delete(id);
  },
};
