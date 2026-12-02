import { prisma } from "../db.js";

export async function buildContext(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, platformRole: true },
  });
  const memberships = await prisma.membership.findMany({
    where: { userId, status: "active" },
    orderBy: { createdAt: "asc" },
    include: {
      company: {
        select: { id: true, legalName: true, displayName: true, kycStatus: true, status: true },
      },
    },
  });
  const primary = memberships[0] ?? null;
  return {
    user,
    memberships,
    company: primary?.company ?? null,
    companyRole: primary?.role ?? null,
  };
}
