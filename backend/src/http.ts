import type { NextFunction, Request, RequestHandler, Response } from "express";
import { prisma } from "./db.js";

export const wrap =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) =>
    fn(req, res).catch(next);

/// Platform-staff guard. Loads platformRole from the DB so it cannot be spoofed
/// via the token.
export function requirePlatform(...roles: string[]): RequestHandler {
  return (req, res, next) => {
    void (async () => {
      if (!req.user) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      const u = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { platformRole: true },
      });
      if (!u?.platformRole || (roles.length > 0 && !roles.includes(u.platformRole))) {
        res.status(403).json({ error: "forbidden" });
        return;
      }
      next();
    })().catch(next);
  };
}

/// Company-scoped guard. Resolves the caller's active membership (MVP: one
/// company per user) and exposes it on req.ctx.
export function requireCompany(...roles: string[]): RequestHandler {
  return (req, res, next) => {
    void (async () => {
      if (!req.user) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      const m = await prisma.membership.findFirst({
        where: { userId: req.user.id, status: "active" },
        orderBy: { createdAt: "asc" },
      });
      if (!m) {
        res.status(403).json({ error: "no_company_access" });
        return;
      }
      if (roles.length > 0 && !roles.includes(m.role)) {
        res.status(403).json({ error: "forbidden" });
        return;
      }
      req.ctx = { membershipId: m.id, companyId: m.companyId, role: m.role, spendCap: m.spendCap };
      next();
    })().catch(next);
  };
}

export function isPosInt(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v > 0;
}

export function isNonNegInt(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

export function cleanStr(v: unknown, max = 500): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

export function nextError(next: NextFunction, e: unknown): void {
  next(e);
}
