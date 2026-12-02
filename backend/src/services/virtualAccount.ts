import crypto from "node:crypto";

/// Deterministic-looking virtual account issued to a company. In production this
/// comes from a payment provider (Razorpay/Cashfree) — replace the generator with
/// an API call and persist the provider's identifiers.
export function makeVirtualAccount(companyName: string) {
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
