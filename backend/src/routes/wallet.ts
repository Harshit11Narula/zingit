import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth } from "../auth.js";
import { requireCompany, wrap } from "../http.js";

export const walletRouter = Router();
walletRouter.use(requireAuth);

walletRouter.get(
  "/",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const [wallet, virtualAccount] = await Promise.all([
      prisma.wallet.findUnique({ where: { companyId: ctx.companyId } }),
      prisma.virtualAccount.findUnique({ where: { companyId: ctx.companyId } }),
    ]);
    res.json({ wallet, virtualAccount });
  }),
);

walletRouter.get(
  "/ledger",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const entries = await prisma.ledgerEntry.findMany({
      where: { wallet: { companyId: ctx.companyId } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json({ entries });
  }),
);
