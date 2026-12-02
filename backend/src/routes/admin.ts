import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth } from "../auth.js";
import { cleanStr, isPosInt, requirePlatform, wrap } from "../http.js";
import { issueVouchers } from "../services/issuer.js";
import { encryptSecret, maskCode } from "../services/crypto.js";
import { adjustFunds, releaseFunds, settleFunds, WalletError } from "../services/wallet.js";
import { createInvoice } from "../services/invoice.js";
import { logAudit } from "../services/audit.js";
import { makeVirtualAccount } from "../services/virtualAccount.js";

export const adminRouter = Router();
adminRouter.use(requireAuth);

const STAFF = ["platform_admin", "platform_finance", "platform_support"];
const WRITERS = ["platform_admin", "platform_finance"];

adminRouter.get(
  "/companies",
  requirePlatform(...STAFF),
  wrap(async (_req, res) => {
    const companies = await prisma.company.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        wallet: true,
        virtualAccount: true,
        _count: { select: { memberships: true, requests: true } },
      },
    });
    res.json({ companies });
  }),
);

adminRouter.post(
  "/companies/:id/verify",
  requirePlatform(...WRITERS),
  wrap(async (req, res) => {
    const id = req.params.id;
    const requested = req.body?.status;
    const status = requested === "rejected" ? "rejected" : requested === "suspended" ? "suspended" : "active";
    const before = await prisma.company.findUnique({ where: { id } });
    if (!before) {
      res.status(404).json({ error: "company not found" });
      return;
    }
    await prisma.company.update({ where: { id }, data: { kycStatus: status } });
    if (status === "active") {
      const va = await prisma.virtualAccount.findUnique({ where: { companyId: id } });
      if (!va) {
        await prisma.virtualAccount.create({
          data: { companyId: id, ...makeVirtualAccount(before.legalName) },
        });
      }
    }
    const company = await prisma.company.findUnique({
      where: { id },
      include: { wallet: true, virtualAccount: true },
    });
    await logAudit(prisma, {
      actorId: req.user!.id,
      companyId: id,
      action: "company.kyc_review",
      entity: "company",
      entityId: id,
      before: { kycStatus: before.kycStatus },
      after: { kycStatus: status },
      ip: req.ip,
    });
    res.json({ company });
  }),
);

adminRouter.get(
  "/purchase-requests",
  requirePlatform(...STAFF),
  wrap(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const requests = await prisma.purchaseRequest.findMany({
      where: status && status !== "all" ? { status } : undefined,
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        brand: true,
        company: { select: { id: true, legalName: true, displayName: true, kycStatus: true } },
        requestedBy: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } },
        vouchers: { select: { id: true, codeMasked: true, status: true, faceValue: true } },
      },
    });
    res.json({ requests });
  }),
);

adminRouter.post(
  "/purchase-requests/:id/approve",
  requirePlatform(...WRITERS),
  wrap(async (req, res) => {
    const id = req.params.id;
    const pre = await prisma.purchaseRequest.findUnique({ where: { id }, include: { brand: true } });
    if (!pre) {
      res.status(404).json({ error: "request not found" });
      return;
    }
    if (pre.status !== "pending_approval") {
      res.status(409).json({ error: `request is ${pre.status}` });
      return;
    }

    await prisma.purchaseRequest.update({
      where: { id },
      data: { status: "processing", approverId: req.user!.id, decidedAt: new Date() },
    });

    try {
      const codes = await issueVouchers({
        brandName: pre.brand.name,
        faceValue: pre.unitFaceValue,
        quantity: pre.quantity,
      });
      const result = await prisma.$transaction(async (tx) => {
        await settleFunds(tx, pre.companyId, pre.totalCost, pre.id);
        for (const c of codes) {
          await tx.issuedVoucher.create({
            data: {
              requestId: pre.id,
              brandId: pre.brandId,
              codeEnc: encryptSecret(c.code),
              codeMasked: maskCode(c.code),
              pinEnc: c.pin ? encryptSecret(c.pin) : null,
              faceValue: pre.unitFaceValue,
              expiry: c.expiry,
            },
          });
        }
        const invoice = await createInvoice(tx, {
          companyId: pre.companyId,
          kind: "purchase",
          taxableValue: pre.voucherCost,
          gst: pre.gst,
          total: pre.totalCost,
          refId: pre.id,
        });
        const request = await tx.purchaseRequest.update({
          where: { id },
          data: { status: "fulfilled" },
          include: {
            brand: true,
            company: { select: { id: true, legalName: true } },
            requestedBy: { select: { id: true, name: true, email: true } },
            vouchers: { select: { id: true, codeMasked: true, status: true, faceValue: true } },
          },
        });
        await logAudit(tx, {
          actorId: req.user!.id,
          companyId: pre.companyId,
          action: "request.approve",
          entity: "purchase_request",
          entityId: pre.id,
          after: { status: "fulfilled", vouchers: codes.length, invoice: invoice.number },
          ip: req.ip,
        });
        return { request, invoice, issued: codes.length };
      });
      res.json(result);
    } catch (e) {
      await prisma
        .$transaction(async (tx) => {
          try {
            await releaseFunds(tx, pre.companyId, pre.totalCost, pre.id);
          } catch {
            /* hold already gone */
          }
          await tx.purchaseRequest.update({ where: { id }, data: { status: "failed" } });
          await logAudit(tx, {
            actorId: req.user!.id,
            companyId: pre.companyId,
            action: "request.fail",
            entity: "purchase_request",
            entityId: pre.id,
            after: { error: e instanceof Error ? e.message : "unknown" },
            ip: req.ip,
          });
        })
        .catch(() => undefined);
      res.status(502).json({ error: "issuance_failed" });
    }
  }),
);

adminRouter.post(
  "/purchase-requests/:id/reject",
  requirePlatform(...WRITERS),
  wrap(async (req, res) => {
    const id = req.params.id;
    const reason = cleanStr(req.body?.reason, 300) ?? "Rejected by platform admin";
    const pre = await prisma.purchaseRequest.findUnique({ where: { id } });
    if (!pre) {
      res.status(404).json({ error: "request not found" });
      return;
    }
    if (pre.status !== "pending_approval") {
      res.status(409).json({ error: `request is ${pre.status}` });
      return;
    }
    const request = await prisma.$transaction(async (tx) => {
      await releaseFunds(tx, pre.companyId, pre.totalCost, pre.id);
      const updated = await tx.purchaseRequest.update({
        where: { id },
        data: { status: "rejected", approverId: req.user!.id, decidedAt: new Date(), rejectionReason: reason },
        include: { brand: true, company: { select: { id: true, legalName: true } } },
      });
      await logAudit(tx, {
        actorId: req.user!.id,
        companyId: pre.companyId,
        action: "request.reject",
        entity: "purchase_request",
        entityId: pre.id,
        after: { reason },
        ip: req.ip,
      });
      return updated;
    });
    res.json({ request });
  }),
);

adminRouter.get(
  "/reconciliation",
  requirePlatform(...STAFF),
  wrap(async (_req, res) => {
    const entries = await prisma.ledgerEntry.findMany({
      where: { type: "topup" },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        wallet: {
          include: { company: { select: { id: true, legalName: true, displayName: true } } },
        },
      },
    });
    const deposits = entries.map((e) => ({
      id: e.id,
      companyId: e.wallet.company.id,
      companyName: e.wallet.company.displayName || e.wallet.company.legalName,
      amount: e.amount,
      refId: e.refId,
      memo: e.memo,
      createdAt: e.createdAt,
    }));
    res.json({
      deposits,
      stats: {
        count: deposits.length,
        total: deposits.reduce((s, d) => s + d.amount, 0),
        unmatched: 0,
      },
    });
  }),
);

adminRouter.post(
  "/wallet-adjustments",
  requirePlatform(...WRITERS),
  wrap(async (req, res) => {
    const { companyId, amount, direction, memo } = req.body ?? {};
    if (typeof companyId !== "string" || !isPosInt(amount) || (direction !== "credit" && direction !== "debit")) {
      res.status(400).json({ error: "companyId, positive amount and direction (credit|debit) required" });
      return;
    }
    const note = cleanStr(memo, 300);
    if (!note) {
      res.status(400).json({ error: "memo required" });
      return;
    }
    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      res.status(404).json({ error: "company not found" });
      return;
    }
    try {
      const entry = await prisma.$transaction(async (tx) => {
        const e = await adjustFunds(tx, companyId, amount, direction, note, req.user!.id);
        await logAudit(tx, {
          actorId: req.user!.id,
          companyId,
          action: "wallet.adjust",
          entity: "wallet",
          entityId: companyId,
          after: { direction, amount, memo: note },
          ip: req.ip,
        });
        return e;
      });
      const wallet = await prisma.wallet.findUnique({ where: { companyId } });
      res.json({ entry, wallet });
    } catch (e) {
      if (e instanceof WalletError) {
        res.status(402).json({ error: "insufficient_balance" });
        return;
      }
      throw e;
    }
  }),
);

adminRouter.get(
  "/reports",
  requirePlatform(...STAFF),
  wrap(async (_req, res) => {
    const [companyCount, pendingKyc, pendingApprovals, walletAgg, gmv, topBrandsRaw, recent] = await Promise.all([
      prisma.company.count(),
      prisma.company.count({ where: { kycStatus: "pending_kyc" } }),
      prisma.purchaseRequest.count({ where: { status: "pending_approval" } }),
      prisma.wallet.aggregate({ _sum: { availableBalance: true, heldBalance: true } }),
      prisma.purchaseRequest.aggregate({
        where: { status: "fulfilled" },
        _sum: { totalCost: true, faceValueTotal: true },
        _count: { _all: true },
      }),
      prisma.purchaseRequest.groupBy({
        by: ["brandId"],
        where: { status: "fulfilled" },
        _sum: { totalCost: true },
        _count: { _all: true },
        orderBy: { _sum: { totalCost: "desc" } },
        take: 5,
      }),
      prisma.purchaseRequest.findMany({
        orderBy: { createdAt: "desc" },
        take: 6,
        include: { brand: { select: { name: true } }, company: { select: { displayName: true, legalName: true } } },
      }),
    ]);

    const brandIds = topBrandsRaw.map((b) => b.brandId);
    const brands = await prisma.brand.findMany({ where: { id: { in: brandIds } } });
    const brandName = new Map(brands.map((b) => [b.id, b.name]));
    const topBrands = topBrandsRaw.map((b) => ({
      brandId: b.brandId,
      name: brandName.get(b.brandId) ?? "Unknown",
      totalCost: b._sum.totalCost ?? 0,
      count: b._count._all,
    }));

    res.json({
      companies: companyCount,
      pendingKyc,
      pendingApprovals,
      wallet: {
        available: walletAgg._sum.availableBalance ?? 0,
        held: walletAgg._sum.heldBalance ?? 0,
      },
      gmv: {
        totalCost: gmv._sum.totalCost ?? 0,
        faceValue: gmv._sum.faceValueTotal ?? 0,
        fulfilled: gmv._count._all,
      },
      topBrands,
      recent,
    });
  }),
);

adminRouter.get(
  "/audit-logs",
  requirePlatform(...STAFF),
  wrap(async (_req, res) => {
    const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
    const actorIds = [...new Set(logs.map((l) => l.actorId).filter((v): v is string => Boolean(v)))];
    const users = await prisma.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, email: true, name: true },
    });
    const byId = new Map(users.map((u) => [u.id, u.email]));
    res.json({
      logs: logs.map((l) => ({ ...l, actorEmail: l.actorId ? byId.get(l.actorId) ?? null : null })),
    });
  }),
);

adminRouter.get(
  "/brands",
  requirePlatform(...STAFF),
  wrap(async (_req, res) => {
    const brands = await prisma.brand.findMany({ orderBy: { name: "asc" } });
    res.json({ brands });
  }),
);

adminRouter.post(
  "/brands",
  requirePlatform(...WRITERS),
  wrap(async (req, res) => {
    const b = req.body ?? {};
    const name = cleanStr(b.name, 100);
    if (!name) {
      res.status(400).json({ error: "name required" });
      return;
    }
    const existing = await prisma.brand.findUnique({ where: { name } });
    if (existing) {
      res.status(409).json({ error: "brand already exists" });
      return;
    }
    const minAmount = isPosInt(b.minAmount) ? b.minAmount : 10000;
    const maxAmount = isPosInt(b.maxAmount) ? b.maxAmount : 1000000;
    if (minAmount >= maxAmount) {
      res.status(400).json({ error: "minAmount must be less than maxAmount" });
      return;
    }
    const discountPct = typeof b.discountPct === "number" && b.discountPct >= 0 && b.discountPct <= 50 ? Math.round(b.discountPct) : 0;
    const denominations = Array.isArray(b.denominations)
      ? b.denominations.filter((d: unknown): d is number => isPosInt(d))
      : [];
    const brand = await prisma.brand.create({
      data: {
        name,
        category: cleanStr(b.category, 80),
        minAmount,
        maxAmount,
        discountPct,
        denominations,
        termsNote: cleanStr(b.termsNote, 400),
        active: b.active !== false,
      },
    });
    await logAudit(prisma, {
      actorId: req.user!.id,
      action: "brand.create",
      entity: "brand",
      entityId: brand.id,
      after: { name: brand.name, discountPct: brand.discountPct },
      ip: req.ip,
    });
    res.status(201).json({ brand });
  }),
);

adminRouter.patch(
  "/brands/:id",
  requirePlatform(...WRITERS),
  wrap(async (req, res) => {
    const b = req.body ?? {};
    const before = await prisma.brand.findUnique({ where: { id: req.params.id } });
    if (!before) {
      res.status(404).json({ error: "brand not found" });
      return;
    }
    const brand = await prisma.brand.update({
      where: { id: req.params.id },
      data: {
        active: typeof b.active === "boolean" ? b.active : before.active,
        discountPct:
          typeof b.discountPct === "number" && b.discountPct >= 0 && b.discountPct <= 50
            ? Math.round(b.discountPct)
            : before.discountPct,
        category: b.category === undefined ? before.category : cleanStr(b.category, 80),
      },
    });
    await logAudit(prisma, {
      actorId: req.user!.id,
      action: "brand.update",
      entity: "brand",
      entityId: brand.id,
      before,
      after: brand,
      ip: req.ip,
    });
    res.json({ brand });
  }),
);
