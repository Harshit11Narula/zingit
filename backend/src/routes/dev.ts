import { Router } from "express";
import crypto from "node:crypto";
import { prisma } from "../db.js";
import { requireAuth } from "../auth.js";
import { isPosInt, wrap } from "../http.js";
import { creditTopup } from "../services/wallet.js";
import { createInvoice } from "../services/invoice.js";
import { logAudit } from "../services/audit.js";

export const devRouter = Router();

devRouter.use((_req, res, next) => {
  if (process.env.ENABLE_DEV_ENDPOINTS !== "true") {
    res.status(404).json({ error: "not_found" });
    return;
  }
  next();
});
devRouter.use(requireAuth);

/// Simulates a NEFT credit landing in the company's virtual account. Uses the
/// exact same crediting path as the real webhook, so the admin reconciliation
/// view updates as a real deposit would.
devRouter.post(
  "/simulate-deposit",
  wrap(async (req, res) => {
    const amount = req.body?.amount;
    if (!isPosInt(amount) || amount > 100_000_000) {
      res.status(400).json({ error: "amount must be a positive integer (paise) up to 10,00,000" });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { platformRole: true },
    });
    let companyId = typeof req.body?.companyId === "string" ? req.body.companyId : null;
    if (!companyId || !user?.platformRole) {
      const m = await prisma.membership.findFirst({
        where: { userId: req.user!.id, status: "active" },
      });
      if (!m) {
        res.status(403).json({ error: "no_company_access" });
        return;
      }
      companyId = m.companyId;
    }

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      res.status(404).json({ error: "company not found" });
      return;
    }

    const eventId = `sim_${crypto.randomUUID()}`;
    const utr = `UTR${crypto.randomInt(10000000, 99999999)}`;
    const result = await prisma.$transaction(async (tx) => {
      const paymentEvent = await tx.paymentEvent.create({
        data: {
          provider: "simulator",
          eventId,
          type: "virtual_account.credited",
          payload: { eventId, type: "virtual_account.credited", data: { companyId, amountPaise: amount, utr } },
          status: "processed",
          processedAt: new Date(),
        },
      });
      const entry = await creditTopup(tx, companyId, amount, eventId, `Simulated NEFT deposit · ${utr}`);
      const invoice = await createInvoice(tx, {
        companyId,
        kind: "topup",
        taxableValue: amount,
        gst: 0,
        total: amount,
        refId: eventId,
      });
      await logAudit(tx, {
        actorId: req.user!.id,
        companyId,
        action: "wallet.topup",
        entity: "wallet",
        entityId: companyId,
        after: { amount, utr, via: "simulator" },
        ip: req.ip,
      });
      return { paymentEvent, entry, invoice };
    });

    const wallet = await prisma.wallet.findUnique({ where: { companyId } });
    res.status(201).json({ ...result, wallet });
  }),
);
