export const GST_RATE = 0.18;

export type BrandRules = {
  minAmount: number;
  maxAmount: number;
  denominations: number[];
  discountPct: number;
};

export type Quote = {
  faceValueTotal: number;
  discountAmount: number;
  voucherCost: number;
  gst: number;
  totalCost: number;
};

/// Company pays discounted face value plus GST on the platform's service margin
/// (the discount spread). All values are integer paise.
export function quote(rules: BrandRules, quantity: number, unitFaceValue: number): Quote {
  const faceValueTotal = unitFaceValue * quantity;
  const discountAmount = Math.round((faceValueTotal * rules.discountPct) / 100);
  const voucherCost = faceValueTotal - discountAmount;
  const gst = Math.round(discountAmount * GST_RATE);
  const totalCost = voucherCost + gst;
  return { faceValueTotal, discountAmount, voucherCost, gst, totalCost };
}
