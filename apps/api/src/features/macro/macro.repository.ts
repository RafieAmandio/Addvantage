import { memo } from "@/core/utils/memo.js";
import { prisma } from "@/config/database.js";

export const macroRepository = {
  latest: () =>
    memo("macro:latest", 60_000, () =>
      prisma.macroSnapshot.findUnique({ where: { id: 1 }, select: { data: true, syncedAt: true } }),
    ),
};
