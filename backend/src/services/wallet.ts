import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;

export class WalletError extends Error {
  constructor(public code: "INSUFFICIENT_FUNDS") {
    super(code);
    this.name = "WalletError";
  }
}

async function ensureWallet(db: Db, companyId: string) {
  const existing = await db.wallet.findUnique({ where: { companyId } });
  if (existing) return existing;
  return db.wallet.create({ data: { companyId } });
}

/// Credit a deposit. Idempotent on refId so a replayed webhook cannot double-credit.
export async function creditTopup(
  db: Db,
  companyId: string,
  amount: number,
  refId: string,
  memo?: string,
) {
  const idempotencyKey = `topup:${refId}`;
  const dup = await db.ledgerEntry.findUnique({ where: { idempotencyKey } });
  if (dup) return dup;

  const wallet = await ensureWallet(db, companyId);
  const updated = await db.wallet.update({
    where: { id: wallet.id },
    data: { availableBalance: { increment: amount } },
  });
  return db.ledgerEntry.create({
    data: {
      walletId: updated.id,
      type: "topup",
      direction: "credit",
      amount,
      balanceAfter: updated.availableBalance,
      refType: "virtual_account",
      refId,
      idempotencyKey,
      memo,
    },
  });
}

/// Move funds from available to held when a request is submitted.
export async function holdFunds(db: Db, companyId: string, amount: number, requestId: string) {
  const idempotencyKey = `hold:${requestId}`;
  const dup = await db.ledgerEntry.findUnique({ where: { idempotencyKey } });
  if (dup) return dup;

  await ensureWallet(db, companyId);
  const r = await db.wallet.updateMany({
    where: { companyId, availableBalance: { gte: amount } },
    data: { availableBalance: { decrement: amount }, heldBalance: { increment: amount } },
  });
  if (r.count === 0) throw new WalletError("INSUFFICIENT_FUNDS");

  const wallet = await db.wallet.findUniqueOrThrow({ where: { companyId } });
  return db.ledgerEntry.create({
    data: {
      walletId: wallet.id,
      type: "hold",
      direction: "debit",
      amount,
      balanceAfter: wallet.availableBalance,
      refType: "purchase_request",
      refId: requestId,
      idempotencyKey,
      memo: `Funds held for request ${requestId}`,
    },
  });
}

/// Clear held funds on successful fulfilment.
export async function settleFunds(db: Db, companyId: string, amount: number, requestId: string) {
  const idempotencyKey = `settle:${requestId}`;
  const dup = await db.ledgerEntry.findUnique({ where: { idempotencyKey } });
  if (dup) return dup;

  const r = await db.wallet.updateMany({
    where: { companyId, heldBalance: { gte: amount } },
    data: { heldBalance: { decrement: amount } },
  });
  if (r.count === 0) throw new WalletError("INSUFFICIENT_FUNDS");

  const wallet = await db.wallet.findUniqueOrThrow({ where: { companyId } });
  return db.ledgerEntry.create({
    data: {
      walletId: wallet.id,
      type: "settle",
      direction: "debit",
      amount,
      balanceAfter: wallet.availableBalance,
      refType: "purchase_request",
      refId: requestId,
      idempotencyKey,
      memo: `Settled request ${requestId}`,
    },
  });
}

/// Return held funds to available (reject / cancel / fulfilment failure).
export async function releaseFunds(db: Db, companyId: string, amount: number, requestId: string) {
  const idempotencyKey = `release:${requestId}`;
  const dup = await db.ledgerEntry.findUnique({ where: { idempotencyKey } });
  if (dup) return dup;

  const r = await db.wallet.updateMany({
    where: { companyId, heldBalance: { gte: amount } },
    data: { heldBalance: { decrement: amount }, availableBalance: { increment: amount } },
  });
  if (r.count === 0) throw new WalletError("INSUFFICIENT_FUNDS");

  const wallet = await db.wallet.findUniqueOrThrow({ where: { companyId } });
  return db.ledgerEntry.create({
    data: {
      walletId: wallet.id,
      type: "release",
      direction: "credit",
      amount,
      balanceAfter: wallet.availableBalance,
      refType: "purchase_request",
      refId: requestId,
      idempotencyKey,
      memo: `Released funds for request ${requestId}`,
    },
  });
}

/// Manual finance adjustment. Debits cannot overdraw the wallet.
export async function adjustFunds(
  db: Db,
  companyId: string,
  amount: number,
  direction: "credit" | "debit",
  memo: string,
  actorId: string,
) {
  await ensureWallet(db, companyId);
  let wallet;
  if (direction === "credit") {
    wallet = await db.wallet.update({
      where: { companyId },
      data: { availableBalance: { increment: amount } },
    });
  } else {
    const r = await db.wallet.updateMany({
      where: { companyId, availableBalance: { gte: amount } },
      data: { availableBalance: { decrement: amount } },
    });
    if (r.count === 0) throw new WalletError("INSUFFICIENT_FUNDS");
    wallet = await db.wallet.findUniqueOrThrow({ where: { companyId } });
  }

  return db.ledgerEntry.create({
    data: {
      walletId: wallet.id,
      type: "adjustment",
      direction,
      amount,
      balanceAfter: wallet.availableBalance,
      refType: "manual",
      refId: actorId,
      idempotencyKey: `adjust:${crypto.randomUUID()}`,
      memo,
    },
  });
}
