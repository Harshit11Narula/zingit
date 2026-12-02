import { Router } from "express";
import rateLimit from "express-rate-limit";
import { prisma } from "../db.js";
import { hashPassword, requireAuth, signToken, verifyPassword } from "../auth.js";
import { cleanStr, wrap } from "../http.js";
import { buildContext } from "../services/context.js";
import { makeVirtualAccount } from "../services/virtualAccount.js";
import { logAudit } from "../services/audit.js";

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 40,
  standardHeaders: true,
  legacyHeaders: false,
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

authRouter.post(
  "/register-company",
  authLimiter,
  wrap(async (req, res) => {
    const body = req.body ?? {};
    const email = cleanStr(body.email, 200)?.toLowerCase() ?? "";
    const password = typeof body.password === "string" ? body.password : "";
    const companyName = cleanStr(body.companyName, 200);
    const contactName = cleanStr(body.name, 120);
    const gstin = cleanStr(body.gstin, 20);
    const pan = cleanStr(body.pan, 20);
    const billingAddress = cleanStr(body.billingAddress, 400);
    const contactPhone = cleanStr(body.contactPhone, 30);

    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: "valid email required" });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: "password must be at least 8 characters" });
      return;
    }
    if (!companyName) {
      res.status(400).json({ error: "company name required" });
      return;
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: "email already registered" });
      return;
    }

    const passwordHash = await hashPassword(password);
    const va = makeVirtualAccount(companyName);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, passwordHash, name: contactName },
      });
      const company = await tx.company.create({
        data: {
          legalName: companyName,
          displayName: companyName,
          gstin,
          pan,
          billingAddress,
          contactEmail: email,
          contactPhone,
          kycStatus: "pending_kyc",
        },
      });
      await tx.membership.create({
        data: { userId: user.id, companyId: company.id, role: "company_admin" },
      });
      await tx.wallet.create({ data: { companyId: company.id } });
      await tx.virtualAccount.create({ data: { companyId: company.id, ...va } });
      await logAudit(tx, {
        actorId: user.id,
        companyId: company.id,
        action: "company.register",
        entity: "company",
        entityId: company.id,
        after: { legalName: company.legalName, kycStatus: company.kycStatus },
        ip: req.ip,
      });
      return { user, company };
    });

    const token = signToken(result.user);
    const context = await buildContext(result.user.id);
    res.status(201).json({ token, ...context });
  }),
);

authRouter.post(
  "/login",
  authLimiter,
  wrap(async (req, res) => {
    const email = cleanStr(req.body?.email, 200)?.toLowerCase() ?? "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email || !password) {
      res.status(400).json({ error: "email and password required" });
      return;
    }
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      res.status(401).json({ error: "invalid credentials" });
      return;
    }
    const token = signToken(user);
    const context = await buildContext(user.id);
    res.json({ token, ...context });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const context = await buildContext(req.user!.id);
    if (!context.user) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.json(context);
  }),
);
