import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const PASSWORD = "Demo1234!";
const GST_RATE = 0.18;

// ---- helpers mirrored from src/services (kept inline so seeding has no
// TS path-resolution surprises under tsx) ----

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const grp = (n: number) => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");

function genCode(brandName: string) {
  const p = brandName.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "GIFT";
  return `${p}-${grp(4)}-${grp(4)}-${grp(6)}`;
}

function mask(code: string) {
  return `${code.slice(0, 4)}-****-${code.slice(-4)}`;
}

function makeVA(companyName: string) {
  const digits = Array.from({ length: 10 }, () => crypto.randomInt(10)).join("");
  return {
    provider: "simulator",
    providerVaId: `va_sim_${crypto.randomUUID()}`,
    vaNumber: `VXVA${digits}`,
    ifsc: "VXBL0000001",
    beneficiaryName: `VoucherX - ${companyName}`,
    status: "active",
  };
}

function quoteFor(discountPct: number, quantity: number, unitFaceValue: number) {
  const faceValueTotal = unitFaceValue * quantity;
  const discountAmount = Math.round((faceValueTotal * discountPct) / 100);
  const voucherCost = faceValueTotal - discountAmount;
  const gst = Math.round(discountAmount * GST_RATE);
  return { faceValueTotal, discountAmount, voucherCost, gst, totalCost: voucherCost + gst };
}

const invoiceNo = () => `INV-SEED-${crypto.randomInt(10000, 99999)}`;

// ---- data ----

type BrandDef = {
  name: string;
  category: string;
  discountPct: number;
  minAmount: number;
  maxAmount: number;
  denominations?: number[];
};

const BRANDS: BrandDef[] = [
  { name: "Amazon", category: "Marketplace", discountPct: 5, minAmount: 10000, maxAmount: 1000000, denominations: [50000, 100000, 200000, 500000] },
  { name: "Flipkart", category: "Marketplace", discountPct: 4, minAmount: 10000, maxAmount: 2000000 },
  { name: "Myntra", category: "Fashion", discountPct: 6, minAmount: 10000, maxAmount: 2500000 },
  { name: "Swiggy", category: "Food & delivery", discountPct: 3, minAmount: 10000, maxAmount: 500000 },
  { name: "Zomato", category: "Food & delivery", discountPct: 3, minAmount: 10000, maxAmount: 500000 },
  { name: "BigBasket", category: "Grocery", discountPct: 4, minAmount: 10000, maxAmount: 1000000 },
  { name: "Nykaa", category: "Beauty", discountPct: 7, minAmount: 10000, maxAmount: 1000000 },
  { name: "BookMyShow", category: "Entertainment", discountPct: 5, minAmount: 10000, maxAmount: 1000000 },
  { name: "Uber", category: "Rides", discountPct: 3, minAmount: 10000, maxAmount: 500000 },
  { name: "Google Play", category: "Digital", discountPct: 2, minAmount: 10000, maxAmount: 1000000 },
  { name: "MakeMyTrip", category: "Travel", discountPct: 6, minAmount: 50000, maxAmount: 5000000 },
  { name: "Croma", category: "Electronics", discountPct: 4, minAmount: 50000, maxAmount: 2000000 },
];

export async function runSeed() {
  const prisma = new PrismaClient();
  const KEY = crypto.createHash("sha256").update(process.env.VOUCHER_ENC_KEY || "dev-voucher-key").digest();

  function encryptSecret(plain: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
    const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
  }

  try {
    const passwordHash = await bcrypt.hash(PASSWORD, 12);

    const admin = await prisma.user.upsert({
      where: { email: "admin@voucherx.dev" },
      update: { passwordHash, name: "Platform Owner", platformRole: "platform_admin" },
      create: { email: "admin@voucherx.dev", passwordHash, name: "Platform Owner", platformRole: "platform_admin" },
    });
    await prisma.user.upsert({
      where: { email: "finance@voucherx.dev" },
      update: { passwordHash, name: "Finance Ops", platformRole: "platform_finance" },
      create: { email: "finance@voucherx.dev", passwordHash, name: "Finance Ops", platformRole: "platform_finance" },
    });

    const brands = new Map<string, { id: string; discountPct: number }>();
    for (const b of BRANDS) {
      const row = await prisma.brand.upsert({
        where: { name: b.name },
        update: {
          category: b.category,
          discountPct: b.discountPct,
          minAmount: b.minAmount,
          maxAmount: b.maxAmount,
          denominations: b.denominations ?? [],
          active: true,
        },
        create: {
          name: b.name,
          category: b.category,
          discountPct: b.discountPct,
          minAmount: b.minAmount,
          maxAmount: b.maxAmount,
          denominations: b.denominations ?? [],
          termsNote: "Corporate e-voucher. Redeemable on the brand's platform. T&Cs apply.",
        },
      });
      brands.set(b.name, { id: row.id, discountPct: row.discountPct });
    }

    // Reset demo companies + demo events so the seed is repeatable.
    await prisma.paymentEvent.deleteMany({});
    await prisma.auditLog.deleteMany({});
    await prisma.company.deleteMany({ where: { id: { in: ["comp_acme", "comp_globex"] } } });

    const owner = await prisma.user.upsert({
      where: { email: "owner@acme.dev" },
      update: { passwordHash, name: "Priya Nair" },
      create: { email: "owner@acme.dev", passwordHash, name: "Priya Nair" },
    });
    const operator = await prisma.user.upsert({
      where: { email: "ops@acme.dev" },
      update: { passwordHash, name: "Arjun Rao" },
      create: { email: "ops@acme.dev", passwordHash, name: "Arjun Rao" },
    });
    const globexAdmin = await prisma.user.upsert({
      where: { email: "admin@globex.dev" },
      update: { passwordHash, name: "Neha Shah" },
      create: { email: "admin@globex.dev", passwordHash, name: "Neha Shah" },
    });

    const acme = await prisma.company.create({
      data: {
        id: "comp_acme",
        legalName: "Acme Corp Pvt Ltd",
        displayName: "Acme Corp",
        gstin: "29ABCDE1234F1Z5",
        pan: "ABCDE1234F",
        billingAddress: "12 MG Road, Bengaluru, Karnataka 560001",
        contactEmail: "owner@acme.dev",
        contactPhone: "+91 98765 43210",
        kycStatus: "active",
        kycDocName: "acme-kyc-bundle.pdf",
      },
    });
    const globex = await prisma.company.create({
      data: {
        id: "comp_globex",
        legalName: "Globex Solutions LLP",
        displayName: "Globex",
        gstin: "27PQRSX5678G1Z2",
        pan: "PQRSX5678G",
        billingAddress: "88 Andheri East, Mumbai, Maharashtra 400069",
        contactEmail: "admin@globex.dev",
        contactPhone: "+91 90000 11223",
        kycStatus: "pending_kyc",
        kycDocName: "globex-incorporation.pdf",
      },
    });

    await prisma.membership.createMany({
      data: [
        { userId: owner.id, companyId: acme.id, role: "company_admin" },
        { userId: operator.id, companyId: acme.id, role: "company_operator", spendCap: 5000000 },
        { userId: globexAdmin.id, companyId: globex.id, role: "company_admin" },
      ],
    });

    const acmeWallet = await prisma.wallet.create({ data: { companyId: acme.id } });
    await prisma.wallet.create({ data: { companyId: globex.id } });
    await prisma.virtualAccount.create({ data: { companyId: acme.id, ...makeVA(acme.legalName) } });
    await prisma.virtualAccount.create({ data: { companyId: globex.id, ...makeVA(globex.legalName) } });

    // Opening deposit: ₹2,50,000
    const topupAmount = 25_000_000;
    const topupEvent = "seed_topup_acme_1";
    await prisma.paymentEvent.create({
      data: {
        provider: "simulator",
        eventId: topupEvent,
        type: "virtual_account.credited",
        payload: { eventId: topupEvent, data: { companyId: acme.id, amountPaise: topupAmount, utr: "UTR48019233" } },
        status: "processed",
        processedAt: new Date(),
      },
    });
    await prisma.ledgerEntry.create({
      data: {
        walletId: acmeWallet.id,
        type: "topup",
        direction: "credit",
        amount: topupAmount,
        balanceAfter: topupAmount,
        refType: "virtual_account",
        refId: topupEvent,
        idempotencyKey: `topup:${topupEvent}`,
        memo: "Opening NEFT deposit · UTR48019233",
      },
    });
    await prisma.invoice.create({
      data: { companyId: acme.id, number: invoiceNo(), kind: "topup", taxableValue: topupAmount, gst: 0, total: topupAmount, refId: topupEvent },
    });

    let available = topupAmount;
    let held = 0;

    async function seedRequest(opts: {
      id: string;
      brandName: string;
      quantity: number;
      unitFaceValue: number;
      status: "fulfilled" | "pending_approval" | "rejected";
      requesterId: string;
      approverId?: string;
      reason?: string;
    }) {
      const brand = brands.get(opts.brandName)!;
      const q = quoteFor(brand.discountPct, opts.quantity, opts.unitFaceValue);
      const decided = opts.status === "pending_approval" ? null : new Date();
      await prisma.purchaseRequest.create({
        data: {
          id: opts.id,
          companyId: acme.id,
          requestedById: opts.requesterId,
          brandId: brand.id,
          quantity: opts.quantity,
          unitFaceValue: opts.unitFaceValue,
          faceValueTotal: q.faceValueTotal,
          discountAmount: q.discountAmount,
          voucherCost: q.voucherCost,
          gst: q.gst,
          totalCost: q.totalCost,
          status: opts.status,
          approverId: opts.approverId ?? null,
          decidedAt: decided,
          rejectionReason: opts.reason ?? null,
        },
      });

      available -= q.totalCost;
      held += q.totalCost;
      await prisma.ledgerEntry.create({
        data: {
          walletId: acmeWallet.id,
          type: "hold",
          direction: "debit",
          amount: q.totalCost,
          balanceAfter: available,
          refType: "purchase_request",
          refId: opts.id,
          idempotencyKey: `hold:${opts.id}`,
        },
      });

      if (opts.status === "fulfilled") {
        held -= q.totalCost;
        await prisma.ledgerEntry.create({
          data: {
            walletId: acmeWallet.id,
            type: "settle",
            direction: "debit",
            amount: q.totalCost,
            balanceAfter: available,
            refType: "purchase_request",
            refId: opts.id,
            idempotencyKey: `settle:${opts.id}`,
          },
        });
        for (let i = 0; i < opts.quantity; i++) {
          const code = genCode(opts.brandName);
          await prisma.issuedVoucher.create({
            data: {
              requestId: opts.id,
              brandId: brand.id,
              codeEnc: encryptSecret(code),
              codeMasked: mask(code),
              pinEnc: encryptSecret(String(crypto.randomInt(1000, 9999))),
              faceValue: opts.unitFaceValue,
              expiry: "2027-12-31",
            },
          });
        }
        await prisma.invoice.create({
          data: {
            companyId: acme.id,
            number: invoiceNo(),
            kind: "purchase",
            taxableValue: q.voucherCost,
            gst: q.gst,
            total: q.totalCost,
            refId: opts.id,
          },
        });
      } else if (opts.status === "rejected") {
        held -= q.totalCost;
        available += q.totalCost;
        await prisma.ledgerEntry.create({
          data: {
            walletId: acmeWallet.id,
            type: "release",
            direction: "credit",
            amount: q.totalCost,
            balanceAfter: available,
            refType: "purchase_request",
            refId: opts.id,
            idempotencyKey: `release:${opts.id}`,
          },
        });
      }
    }

    await seedRequest({
      id: "req_seed_amazon",
      brandName: "Amazon",
      quantity: 1,
      unitFaceValue: 500000,
      status: "fulfilled",
      requesterId: operator.id,
      approverId: admin.id,
    });
    await seedRequest({
      id: "req_seed_flipkart",
      brandName: "Flipkart",
      quantity: 2,
      unitFaceValue: 200000,
      status: "pending_approval",
      requesterId: operator.id,
    });
    await seedRequest({
      id: "req_seed_myntra",
      brandName: "Myntra",
      quantity: 1,
      unitFaceValue: 100000,
      status: "rejected",
      requesterId: operator.id,
      approverId: admin.id,
      reason: "Quarterly gifting budget exhausted",
    });

    await prisma.wallet.update({
      where: { id: acmeWallet.id },
      data: { availableBalance: available, heldBalance: held },
    });

    await prisma.auditLog.create({
      data: { action: "seed.run", entity: "system", after: { companies: 2, brands: BRANDS.length } },
    });

    console.log("\nSeed complete. Demo accounts (password: %s)\n", PASSWORD);
    console.log("  Platform admin : admin@voucherx.dev   (platform_admin)");
    console.log("  Platform finance: finance@voucherx.dev (platform_finance)");
    console.log("  Company owner  : owner@acme.dev        (Acme Corp, company_admin)");
    console.log("  Company operator: ops@acme.dev         (Acme Corp, company_operator)");
    console.log("  Pending KYC co.: admin@globex.dev      (Globex, company_admin)");
    console.log("\n  Acme wallet: available ₹%s, held ₹%s\n", (available / 100).toLocaleString("en-IN"), (held / 100).toLocaleString("en-IN"));
  } finally {
    await prisma.$disconnect();
  }
}
