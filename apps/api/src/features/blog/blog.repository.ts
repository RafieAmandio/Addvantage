import { prisma } from "@/config/database.js";
import type { Prisma } from "@tradevantage/db";

const LIST_SELECT = {
  slug: true,
  title: true,
  subtitle: true,
  coverUrl: true,
  coverChart: true,
  author: true,
  readingMinutes: true,
  publishedAt: true,
} as const;

const ADMIN_LIST_SELECT = { ...LIST_SELECT, id: true, published: true, updatedAt: true } as const;

export const blogRepository = {
  // `published: true` in these two queries is what keeps drafts private. Do not remove it.
  listPublished: () =>
    prisma.blogPost.findMany({ where: { published: true }, select: LIST_SELECT, orderBy: { publishedAt: "desc" }, take: 200 }),

  findPublishedBySlug: (slug: string) =>
    prisma.blogPost.findFirst({ where: { slug, published: true }, select: { ...LIST_SELECT, body: true, updatedAt: true } }),

  listAll: () => prisma.blogPost.findMany({ select: ADMIN_LIST_SELECT, orderBy: { updatedAt: "desc" } }),

  findById: (id: string) => prisma.blogPost.findUnique({ where: { id }, select: { ...ADMIN_LIST_SELECT, body: true } }),

  slugTaken: async (slug: string) => (await prisma.blogPost.count({ where: { slug } })) > 0,

  create: (data: Prisma.BlogPostCreateInput) => prisma.blogPost.create({ data, select: { id: true } }),

  update: (id: string, data: Prisma.BlogPostUpdateInput) =>
    prisma.blogPost.update({ where: { id }, data, select: ADMIN_LIST_SELECT }),

  delete: (id: string) => prisma.blogPost.delete({ where: { id } }),
};
