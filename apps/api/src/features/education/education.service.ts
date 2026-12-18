import { NotFoundError } from "@/core/errors/index.js";
import { memo } from "@/core/utils/memo.js";
import { educationRepository } from "./education.repository.js";

const DEFAULT_LIMIT = 100;

export const educationService = {
  async listPublished(limit?: number) {
    const n = limit ?? DEFAULT_LIMIT;
    return memo(`education:list:${String(n)}`, 60_000, () => educationRepository.listPublished(n));
  },

  async getByIdOrSlug(idOrSlug: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    const primer = await memo(`education:${isUuid ? "id" : "slug"}:${idOrSlug}`, 60_000, () =>
      isUuid ? educationRepository.findById(idOrSlug) : educationRepository.findBySlug(idOrSlug),
    );

    if (!primer) throw new NotFoundError("Primer not found");
    if (!primer.published) throw new NotFoundError("Primer not found");

    const { published: _, ...rest } = primer;
    return rest;
  },
};
