import type { Prisma } from "@prisma/client";

type AuditInput = {
  actorId?: string | null;
  companyId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
};

export async function logAudit(db: Prisma.TransactionClient, input: AuditInput) {
  await db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      companyId: input.companyId ?? null,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      before: input.before == null ? undefined : (input.before as Prisma.InputJsonValue),
      after: input.after == null ? undefined : (input.after as Prisma.InputJsonValue),
      ip: input.ip ?? null,
    },
  });
}
