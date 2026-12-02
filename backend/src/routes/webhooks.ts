import { Router } from "express";
import crypto from "node:crypto";
import type { Request } from "express";
import { prisma } from "../db.js";
import { isPosInt, wrap } from "../http.js";
import { creditTopup } from "../services/wallet.js";
import { createInvoice } from "../services/invoice.js";
import { logAudit } from "../services/audit.js";

export const webhookRouter = Router();

function signatureOk(req: Request): boolean {
  const secret = process.env.PAYMENTS_WEBHOOK_SECRET;
  if (!secret) return true; // dev: no secret configured
  const received = req.get("x-webhook-signature") ?? "";
  const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
  const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  try {
    return received.length === expected.length && crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
  } catch {
    return false;
  }
}

/// Inbound provider webhook. Signature-verified, persisted for idempotency, and
/// credits the wallet through the same ledger path as the dev simulator.
webhookRouter.post(
  "/payments/:provider",
  wrap(async (req, res) => {
    if (!signatureOk(req)) {
      res.status(401).json({ error: "invalid_signature" });
      return;
    }
    const provider = req.params.provider;
    const body = req.body ?? {};
    const eventId = typeof body.eventId === "string" ? body.eventId : null;
    const type = typeof body.type === "string" ? body.type : "unknown";
    const data = body.data ?? {};
    if (!eventId) {
      res.status(400).json({ error: "eventId required" });
      return;
    }
    const existing = await prisma.paymentEvent.findUnique({ where: { eventId } });
    if (existing) {
      res.json({ ok: true, duplicate: true });
      return;
    }

    let companyId = typeof data.companyId === "string" ? data.companyId : null;
    if (!companyId && typeof data.vaNumber === "string") {
      const va = await prisma.virtualAccount.findUnique({ where: { vaNumber: data.vaNumber } });
      companyId = va?.companyId ?? null;
    }
    const amount =
      typeof data.amountPaise === "number" ? data.amountPaise : typeof data.amount === "number" ? data.amount : null;

    if (type === "virtual_account.credited" && companyId && amount != null && isPosInt(amount)) {
      const company = await prisma.company.findUnique({ where: { id: companyId } });
      if (company) {
        try {
          await prisma.$transaction(async (tx) => {
            await tx.paymentEvent.create({
              data: { provider, eventId, type, payload: body, status: "processed", processedAt: new Date() },
            });
            await creditTopup(
              tx,
              companyId!,
              amount,
              eventId,
              `Deposit via ${provider}${typeof data.utr === "string" ? ` · ${data.utr}` : ""}`,
            );
            await createInvoice(tx, {
              companyId: companyId!,
              kind: "topup",
              taxableValue: amount,
              gst: 0,
              total: amount,
              refId: eventId,
            });
            await logAudit(tx, {
              actorId: null,
              companyId: companyId!,
              action: "wallet.topup",
              entity: "wallet",
              entityId: companyId!,
              after: { amount, via: provider },
              ip: req.ip,
            });
          });
          res.json({ ok: true, credited: true });
          return;
        } catch {
          // e.g. duplicate eventId race — treat as already processed
          res.json({ ok: true, duplicate: true });
          return;
        }
      }
    }

    await prisma.paymentEvent
      .create({ data: { provider, eventId, type, payload: body, status: "ignored" } })
      .catch(() => undefined);
    res.json({ ok: true, credited: false });
  }),
);
