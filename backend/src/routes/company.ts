import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth, hashPassword } from "../auth.js";
import { cleanStr, requireCompany, wrap } from "../http.js";
import { logAudit } from "../services/audit.js";

export const companyRouter = Router();
companyRouter.use(requireAuth);

companyRouter.get(
  "/",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const company = await prisma.company.findUnique({
      where: { id: ctx.companyId },
      include: { wallet: true, virtualAccount: true },
    });
    if (!company) {
      res.status(404).json({ error: "company not found" });
      return;
    }
    const pendingRequests = await prisma.purchaseRequest.count({
      where: { companyId: ctx.companyId, status: "pending_approval" },
    });
    res.json({ company, membership: { role: ctx.role, spendCap: ctx.spendCap, id: ctx.membershipId }, pendingRequests });
  }),
);

companyRouter.patch(
  "/",
  requireCompany("company_admin"),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const b = req.body ?? {};
    const before = await prisma.company.findUnique({ where: { id: ctx.companyId } });
    if (!before) {
      res.status(404).json({ error: "company not found" });
      return;
    }
    const company = await prisma.company.update({
      where: { id: ctx.companyId },
      data: {
        legalName: cleanStr(b.legalName, 200) ?? before.legalName,
        displayName: cleanStr(b.displayName, 200) ?? before.displayName,
        gstin: b.gstin === undefined ? before.gstin : cleanStr(b.gstin, 20),
        pan: b.pan === undefined ? before.pan : cleanStr(b.pan, 20),
        billingAddress: b.billingAddress === undefined ? before.billingAddress : cleanStr(b.billingAddress, 400),
        contactEmail: cleanStr(b.contactEmail, 200) ?? before.contactEmail,
        contactPhone: b.contactPhone === undefined ? before.contactPhone : cleanStr(b.contactPhone, 30),
      },
    });
    await logAudit(prisma, {
      actorId: req.user!.id,
      companyId: ctx.companyId,
      action: "company.update",
      entity: "company",
      entityId: company.id,
      before,
      after: company,
      ip: req.ip,
    });
    res.json({ company });
  }),
);

companyRouter.post(
  "/kyc",
  requireCompany("company_admin"),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const b = req.body ?? {};
    const before = await prisma.company.findUnique({ where: { id: ctx.companyId } });
    if (!before) {
      res.status(404).json({ error: "company not found" });
      return;
    }
    const company = await prisma.company.update({
      where: { id: ctx.companyId },
      data: {
        gstin: cleanStr(b.gstin, 20) ?? before.gstin,
        pan: cleanStr(b.pan, 20) ?? before.pan,
        billingAddress: cleanStr(b.billingAddress, 400) ?? before.billingAddress,
        kycDocName: cleanStr(b.kycDocName, 200) ?? before.kycDocName,
        kycStatus: before.kycStatus === "rejected" ? "pending_kyc" : before.kycStatus,
      },
    });
    await logAudit(prisma, {
      actorId: req.user!.id,
      companyId: ctx.companyId,
      action: "company.kyc_submit",
      entity: "company",
      entityId: company.id,
      after: { kycStatus: company.kycStatus, kycDocName: company.kycDocName },
      ip: req.ip,
    });
    res.json({ company });
  }),
);

companyRouter.get(
  "/members",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const members = await prisma.membership.findMany({
      where: { companyId: ctx.companyId },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { id: true, email: true, name: true } } },
    });
    res.json({ members });
  }),
);

companyRouter.post(
  "/members",
  requireCompany("company_admin"),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const b = req.body ?? {};
    const email = cleanStr(b.email, 200)?.toLowerCase();
    const name = cleanStr(b.name, 120);
    const role = b.role === "company_admin" ? "company_admin" : "company_operator";
    const spendCap = typeof b.spendCap === "number" && b.spendCap > 0 ? Math.round(b.spendCap) : null;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: "valid email required" });
      return;
    }

    const TEMP_PASSWORD = "Welcome123!";
    const result = await prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({ where: { email } });
      let tempPassword: string | null = null;
      if (!user) {
        const passwordHash = await hashPassword(TEMP_PASSWORD);
        user = await tx.user.create({ data: { email, passwordHash, name } });
        tempPassword = TEMP_PASSWORD;
      }
      const existing = await tx.membership.findUnique({
        where: { userId_companyId: { userId: user.id, companyId: ctx.companyId } },
      });
      if (existing) throw new Error("ALREADY_MEMBER");
      const membership = await tx.membership.create({
        data: { userId: user.id, companyId: ctx.companyId, role, spendCap },
        include: { user: { select: { id: true, email: true, name: true } } },
      });
      await logAudit(tx, {
        actorId: req.user!.id,
        companyId: ctx.companyId,
        action: "team.invite",
        entity: "membership",
        entityId: membership.id,
        after: { email, role, spendCap },
        ip: req.ip,
      });
      return { membership, tempPassword };
    });

    res.status(201).json(result);
  }),
);

companyRouter.delete(
  "/members/:id",
  requireCompany("company_admin"),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    if (req.params.id === ctx.membershipId) {
      res.status(422).json({ error: "cannot remove yourself" });
      return;
    }
    const r = await prisma.membership.deleteMany({
      where: { id: req.params.id, companyId: ctx.companyId },
    });
    if (r.count === 0) {
      res.status(404).json({ error: "member not found" });
      return;
    }
    await logAudit(prisma, {
      actorId: req.user!.id,
      companyId: ctx.companyId,
      action: "team.remove",
      entity: "membership",
      entityId: req.params.id,
      ip: req.ip,
    });
    res.status(204).end();
  }),
);

companyRouter.get(
  "/stats",
  requireCompany(),
  wrap(async (req, res) => {
    const ctx = req.ctx!;
    const [wallet, pendingRequests, fulfilled, fulfilledSum, recentRequests] = await Promise.all([
      prisma.wallet.findUnique({ where: { companyId: ctx.companyId } }),
      prisma.purchaseRequest.count({ where: { companyId: ctx.companyId, status: "pending_approval" } }),
      prisma.purchaseRequest.count({ where: { companyId: ctx.companyId, status: "fulfilled" } }),
      prisma.purchaseRequest.aggregate({
        where: { companyId: ctx.companyId, status: "fulfilled" },
        _sum: { totalCost: true, faceValueTotal: true },
      }),
      prisma.purchaseRequest.findMany({
        where: { companyId: ctx.companyId },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { brand: { select: { name: true } } },
      }),
    ]);
    res.json({
      wallet,
      pendingRequests,
      fulfilled,
      spent: fulfilledSum._sum.totalCost ?? 0,
      faceValueBought: fulfilledSum._sum.faceValueTotal ?? 0,
      recentRequests,
    });
  }),
);
