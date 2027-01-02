import type { Response } from "express";
import { asyncHandler } from "@/core/utils/async-handler.js";
import { sendSuccess } from "@/core/utils/response.js";
import { handleImageUpload } from "@/core/utils/upload-handler.js";
import { blogService } from "./blog.service.js";

export const blogController = {
  list: asyncHandler(async (_req, res: Response) => {
    sendSuccess(res, await blogService.listPublished());
  }),

  getBySlug: asyncHandler(async (req, res: Response) => {
    sendSuccess(res, await blogService.getBySlug(String(req.params.slug)));
  }),

  adminList: asyncHandler(async (_req, res: Response) => {
    sendSuccess(res, await blogService.listAll());
  }),

  adminGet: asyncHandler(async (req, res: Response) => {
    sendSuccess(res, await blogService.getById(String(req.params.id)));
  }),

  create: asyncHandler(async (_req, res: Response) => {
    sendSuccess(res, await blogService.create());
  }),

  update: asyncHandler(async (req, res: Response) => {
    sendSuccess(res, await blogService.update(String(req.params.id), req.body));
  }),

  delete: asyncHandler(async (req, res: Response) => {
    await blogService.delete(String(req.params.id));
    sendSuccess(res, { deleted: true });
  }),

  uploadImage: asyncHandler(handleImageUpload("blog")),
};
