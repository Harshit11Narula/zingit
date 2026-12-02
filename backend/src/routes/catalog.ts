import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth } from "../auth.js";
import { wrap } from "../http.js";

export const catalogRouter = Router();

catalogRouter.get(
  "/",
  requireAuth,
  wrap(async (_req, res) => {
    const brands = await prisma.brand.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
    });
    res.json({ brands });
  }),
);
