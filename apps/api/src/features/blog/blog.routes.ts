import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "@/core/middleware/auth.middleware.js";
import { requireAdmin } from "@/core/middleware/admin.middleware.js";
import { adminRateLimit } from "@/core/middleware/rate-limit.middleware.js";
import { upload } from "@/core/middleware/upload.middleware.js";
import { validate } from "@/core/middleware/validate.middleware.js";
import { blogController } from "./blog.controller.js";
import { blogWriteSchema } from "./blog.validation.js";

const router = Router();
const admin = [requireAuth, requireAdmin];
const id = z.object({ id: z.string().uuid() });

router.get("/", blogController.list);
router.get("/admin", ...admin, blogController.adminList);
router.get("/admin/:id", ...admin, validate({ params: id }), blogController.adminGet);
// Public. Stays below /admin so that path is never read as a slug.
router.get("/:slug", blogController.getBySlug);

router.post("/", ...admin, adminRateLimit({ action: "blog:create" }), blogController.create);
router.post("/image", ...admin, adminRateLimit({ action: "blog:image" }), upload.single("image"), blogController.uploadImage);
router.put("/:id", ...admin, adminRateLimit({ action: "blog:update" }), validate({ params: id, body: blogWriteSchema }), blogController.update);
router.delete("/:id", ...admin, adminRateLimit({ action: "blog:delete" }), validate({ params: id }), blogController.delete);

export { router as blogRoutes };
