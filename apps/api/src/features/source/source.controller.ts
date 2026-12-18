import type { Request, Response } from "express";
import { asyncHandler } from "@/core/utils/async-handler.js";
import { sendSuccess } from "@/core/utils/response.js";
import { memo } from "@/core/utils/memo.js";
import { sourceRepository } from "./source.repository.js";

export const sourceController = {
  list: asyncHandler(async (_req: Request, res: Response) => {
    const sources = await memo("source:all", 60_000, () => sourceRepository.findAll());
    sendSuccess(res, sources);
  }),
};
