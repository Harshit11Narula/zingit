import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";

export function nextInvoiceNumber(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rand = crypto.randomInt(10000, 99999);
  return `INV-${ymd}-${rand}`;
}

type InvoiceInput = {
  companyId: string;
  kind: "topup" | "purchase";
  taxableValue: number;
  gst: number;
  total: number;
  refId?: string | null;
};

export async function createInvoice(db: Prisma.TransactionClient, input: InvoiceInput) {
  return db.invoice.create({
    data: {
      companyId: input.companyId,
      number: nextInvoiceNumber(),
      kind: input.kind,
      taxableValue: input.taxableValue,
      gst: input.gst,
      total: input.total,
      refId: input.refId ?? null,
    },
  });
}
