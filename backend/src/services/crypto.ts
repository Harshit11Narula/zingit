import crypto from "node:crypto";

const KEY = crypto
  .createHash("sha256")
  .update(process.env.VOUCHER_ENC_KEY || "dev-voucher-key")
  .digest();

/// AES-256-GCM. Format: base64(iv).base64(tag).base64(ciphertext)
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(".");
}

export function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) throw new Error("INVALID_CIPHERTEXT");
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const dec = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
  return dec.toString("utf8");
}

/// Mask a code for safe display: keep first 4 and last 4 characters.
export function maskCode(code: string): string {
  const clean = code.trim();
  if (clean.length <= 8) return clean.slice(0, 2) + "****";
  return `${clean.slice(0, 4)}-****-${clean.slice(-4)}`;
}
