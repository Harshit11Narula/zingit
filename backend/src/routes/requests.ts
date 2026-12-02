import { Router } from "express";
import type { Brand } from "@prisma/client";
import { prisma } from "../db.js";
import { requireAuth } from "../auth.js";
import { isPosInt, requireCompany, wrap } from "../http.js";
import { quote } from "../services/pricing.js";
import { holdFunds, releaseFunds, WalletError } from "../services/wallet.js";
import { decryptSecret } from "../services/crypto.js";
import { logAudit } from "../services/audit.js";

export const requestsRouter = Router();
requestsRouter.use(requireAuth);

function validateInput(brand: Brand, quantity: unknown, unitFaceValue: unknown): string | null {
  if (!isPosInt(quantity) || quantity > 50) return "quantity must be an integer between 1 and 50";
  if (!isPosInt(unitFaceValue)) return "amount must be a positive integer (paise)";
  if (brand.denominations.length > 0 && !brand.denominations.includes(unitFaceValue)) {
    return `amount must be one of: ${brand.denominations.map((d) => d / 100).join(", ")}`;
  }
  if (unitFaceValue < brand.minAmount || unitFaceValue > brand.maxAmount) {
    return `amount must be between ₹${brand.minAmount / 100} and ₹${brand.maxAmount / 100}`;
  }
  return null;
}

requestsRouter.post(
  "/purchase-requests/quote",
  requireCompany(),
  wrap(async (req, res) => {
    const { brandId, quantity, unitFaceValue } = req.body ?? {};
    const brand = typeof brandId === "string" ? await prisma.brand.findUnique({ where: { id: brandId } }) : null;
    if (!brand || !brand.active) {
      res.status(404).json({ error: "brand not available" });
      return;
    }
    const err = validateInput(brand, quantity, unitFaceValue);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const q = quote(brand, quantity as number, unitFaceValue as number);
    res.json({ brand, quantity, unitFaceValue, ...q });
  }),
);

requestsRouter.post(
  "/purchase-requests",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const { brandId, quantity, unitFaceValue } = req.body ?? {};
    const brand = typeof brandId === "string" ? await prisma.brand.findUnique({ where: { id: brandId } }) : null;
    if (!brand || !brand.active) {
      res.status(404).json({ error: "brand not available" });
      return;
    }
    const err = validateInput(brand, quantity, unitFaceValue);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const q = quote(brand, quantity as number, unitFaceValue as number);
    if (ctx.spendCap != null && q.totalCost > ctx.spendCap) {
      res.status(403).json({ error: "spend_cap_exceeded" });
      return;
    }

    try {
      const created = await prisma.$transaction(async (tx) => {
        const request = await tx.purchaseRequest.create({
          data: {
            companyId: ctx.companyId,
            requestedById: req.user!.id,
            brandId: brand.id,
            quantity: quantity as number,
            unitFaceValue: unitFaceValue as number,
            faceValueTotal: q.faceValueTotal,
            discountAmount: q.discountAmount,
            voucherCost: q.voucherCost,
            gst: q.gst,
            totalCost: q.totalCost,
          },
          include: { brand: true },
        });
        await holdFunds(tx, ctx.companyId, q.totalCost, request.id);
        await logAudit(tx, {
          actorId: req.user!.id,
          companyId: ctx.companyId,
          action: "request.create",
          entity: "purchase_request",
          entityId: request.id,
          after: { brand: brand.name, unitFaceValue, quantity, totalCost: q.totalCost },
          ip: req.ip,
        });
        return request;
      });
      res.status(201).json({ request: created });
    } catch (e) {
      if (e instanceof WalletError) {
        res.status(402).json({ error: "insufficient_balance" });
        return;
      }
      throw e;
    }
  }),
);

requestsRouter.get(
  "/purchase-requests",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const requests = await prisma.purchaseRequest.findMany({
      where: { companyId: ctx.companyId },
      orderBy: { createdAt: "desc" },
      include: {
        brand: true,
        requestedBy: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } },
        vouchers: { select: { id: true, codeMasked: true, status: true, faceValue: true, expiry: true } },
      },
    });
    res.json({ requests });
  }),
);

requestsRouter.get(
  "/purchase-requests/:id",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const request = await prisma.purchaseRequest.findFirst({
      where: { id: req.params.id, companyId: ctx.companyId },
      include: {
        brand: true,
        requestedBy: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } },
        vouchers: true,
      },
    });
    if (!request) {
      res.status(404).json({ error: "request not found" });
      return;
    }
    res.json({
      request: {
        ...request,
        vouchers: request.vouchers.map((v) => ({
          id: v.id,
          codeMasked: v.codeMasked,
          status: v.status,
          faceValue: v.faceValue,
          expiry: v.expiry,
        })),
      },
    });
  }),
);

requestsRouter.post(
  "/purchase-requests/:id/cancel",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const request = await prisma.purchaseRequest.findFirst({
      where: { id: req.params.id, companyId: ctx.companyId },
    });
    if (!request) {
      res.status(404).json({ error: "request not found" });
      return;
    }
    if (request.status !== "pending_approval") {
      res.status(409).json({ error: `request is ${request.status}` });
      return;
    }
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.purchaseRequest.update({
        where: { id: request.id },
        data: { status: "cancelled" },
        include: { brand: true },
      });
      await releaseFunds(tx, ctx.companyId, request.totalCost, request.id);
      await logAudit(tx, {
        actorId: req.user!.id,
        companyId: ctx.companyId,
        action: "request.cancel",
        entity: "purchase_request",
        entityId: request.id,
        ip: req.ip,
      });
      return u;
    });
    res.json({ request: updated });
  }),
);

requestsRouter.post(
  "/vouchers/:id/reveal",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const voucher = await prisma.issuedVoucher.findUnique({
      where: { id: req.params.id },
      include: { request: { select: { id: true, companyId: true } } },
    });
    if (!voucher || voucher.request.companyId !== ctx.companyId) {
      res.status(404).json({ error: "voucher not found" });
      return;
    }
    const code = decryptSecret(voucher.codeEnc);
    const pin = voucher.pinEnc ? decryptSecret(voucher.pinEnc) : null;
    await logAudit(prisma, {
      actorId: req.user!.id,
      companyId: ctx.companyId,
      action: "voucher.reveal",
      entity: "issued_voucher",
      entityId: voucher.id,
      ip: req.ip,
    });
    res.json({ id: voucher.id, code, pin, faceValue: voucher.faceValue, expiry: voucher.expiry });
  }),
);

requestsRouter.get(
  "/invoices",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const invoices = await prisma.invoice.findMany({
      where: { companyId: ctx.companyId },
      orderBy: { createdAt: "desc" },
    });
    res.json({ invoices });
  }),
);

requestsRouter.get(
  "/invoices/:id",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const invoice = await prisma.invoice.findFirst({
      where: { id: req.params.id, companyId: ctx.companyId },
      include: { company: true },
    });
    if (!invoice) {
      res.status(404).json({ error: "invoice not found" });
      return;
    }
    res.json({ invoice });
  }),
);

requestsRouter.get(
  "/invoices/:id/file",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const invoice = await prisma.invoice.findFirst({
      where: { id: req.params.id, companyId: ctx.companyId },
      include: { company: true },
    });
    if (!invoice) {
      res.status(404).json({ error: "invoice not found" });
      return;
    }
    const rupees = (p: number) => `INR ${(p / 100).toFixed(2)}`;
    const text = [
      "VoucherX B2B — Tax Invoice",
      "========================================",
      `Invoice No : ${invoice.number}`,
      `Date       : ${invoice.createdAt.toISOString().slice(0, 10)}`,
      `Type       : ${invoice.kind}`,
      `Status     : ${invoice.status}`,
      "",
      "Bill To",
      `  ${invoice.company.legalName}`,
      `  GSTIN: ${invoice.company.gstin ?? "-"}`,
      `  ${invoice.company.billingAddress ?? ""}`,
      "",
      "----------------------------------------",
      `Taxable value : ${rupees(invoice.taxableValue)}`,
      `GST (18%)     : ${rupees(invoice.gst)}`,
      `Total         : ${rupees(invoice.total)}`,
      "----------------------------------------",
      `Reference     : ${invoice.refId ?? "-"}`,
      "",
      "This is a computer-generated invoice.",
    ].join("\n");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${invoice.number}.txt"`);
    res.send(text);
  }),
);
