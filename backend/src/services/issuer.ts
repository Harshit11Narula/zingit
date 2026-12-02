import crypto from "node:crypto";

export type IssuedCode = { code: string; pin: string | null; expiry: string };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function group(len: number): string {
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

function prefix(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "GIFT";
}

function expiryISO(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

/// Stub issuer. Swap this implementation for a real aggregator (Gyftr, Xoxoday,
/// Qwikcilver, Runa) without touching callers: same input -> issued codes.
export async function issueVouchers(input: {
  brandName: string;
  faceValue: number;
  quantity: number;
}): Promise<IssuedCode[]> {
  const p = prefix(input.brandName);
  const codes: IssuedCode[] = [];
  for (let i = 0; i < input.quantity; i++) {
    codes.push({
      code: `${p}-${group(4)}-${group(4)}-${group(6)}`,
      pin: group(4),
      expiry: expiryISO(),
    });
  }
  return codes;
}
