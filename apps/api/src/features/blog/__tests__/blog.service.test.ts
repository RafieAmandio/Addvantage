import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors/index.js";

vi.mock("../blog.repository.js", () => ({
  blogRepository: { findPublishedBySlug: vi.fn(), findById: vi.fn(), slugTaken: vi.fn(), update: vi.fn() },
}));

import { blogRepository } from "../blog.repository.js";
import { blogService, slugify, summarise } from "../blog.service.js";

const repo = vi.mocked(blogRepository);
const post = (o: object = {}) => ({ id: "1", slug: "draft-x", title: "Gold", published: false, publishedAt: null, ...o }) as never;
const saved = () => repo.update.mock.calls[0]![1];

beforeEach(() => {
  vi.clearAllMocks();
  repo.slugTaken.mockResolvedValue(false);
});

describe("blogService", () => {
  it("sets the slug and date on the first publish", async () => {
    repo.findById.mockResolvedValue(post({ title: "Gold's next leg: 4,200?" }));
    await blogService.update("1", { published: true });
    expect(saved()).toMatchObject({ slug: "golds-next-leg-4-200", published: true, publishedAt: expect.any(Date) });
  });

  it("keeps the slug and date when a post is renamed or published again", async () => {
    repo.findById.mockResolvedValue(post({ slug: "gold", publishedAt: new Date(0) }));
    await blogService.update("1", { title: "Silver", published: true });
    expect(saved()).not.toHaveProperty("slug");
    expect(saved()).not.toHaveProperty("publishedAt");
  });

  it("adds a suffix when the slug is taken or reserved", async () => {
    repo.findById.mockResolvedValue(post({ title: "Admin" }));
    await blogService.update("1", { published: true });
    expect(saved().slug).toMatch(/^admin-[0-9a-f]{6}$/);
  });

  it("refuses to publish without a title, or to blank a live one", async () => {
    repo.findById.mockResolvedValue(post({ title: " " }));
    await expect(blogService.update("1", { published: true })).rejects.toThrow(ValidationError);
    repo.findById.mockResolvedValue(post({ published: true, publishedAt: new Date(0) }));
    await expect(blogService.update("1", { title: "" })).rejects.toThrow(ValidationError);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("answers not found for a draft's slug", async () => {
    repo.findPublishedBySlug.mockResolvedValue(null);
    await expect(blogService.getBySlug("draft-x")).rejects.toThrow(NotFoundError);
  });
});

it("slugify handles accents and symbols", () => {
  expect(slugify("  Café & Öl / USD  ")).toBe("cafe-ol-usd");
  expect(slugify("金")).toBe("");
});

it("summarise counts nested words and figures, and takes the first picture and chart as cover", () => {
  expect(summarise({ type: "doc" })).toEqual({ readingMinutes: 1, coverUrl: null, coverChart: null });
  const text = { type: "text", text: "word ".repeat(460) };
  const image = (src: string) => ({ type: "image", attrs: { src } });
  const chart = { type: "chart", attrs: { symbol: "XAU/USD", interval: "1h", bars: Array.from({ length: 90 }, (_, i) => [i]), shapes: [], caption: "x" } };
  const content = [{ type: "blockquote", content: [{ type: "paragraph", content: [text] }] }, chart, image("javascript:x"), image("https://a/1.png"), image("https://a/2.png")];
  const { coverChart, ...rest } = summarise({ type: "doc", content });
  expect(rest).toEqual({ readingMinutes: 3, coverUrl: "https://a/1.png" });
  // Cut to the newest candles, without what a card does not show.
  expect(coverChart).toMatchObject({ symbol: "XAU/USD", bars: { length: 64, 63: [89] } });
  expect(coverChart).not.toHaveProperty("caption");
});
