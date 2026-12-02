const base = import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "";
const TOKEN_KEY = "auth_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

function bearer(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

async function j<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${base}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...bearer(), ...init?.headers },
  });
  if (r.status === 401) {
    setToken(null);
    window.dispatchEvent(new CustomEvent("auth:logout"));
  }
  if (!r.ok) {
    let message = r.statusText || `HTTP ${r.status}`;
    try {
      const body = await r.json();
      if (body?.error) message = String(body.error);
    } catch {
      /* keep statusText */
    }
    throw new Error(message);
  }
  if (r.status === 204) return undefined as T;
  return r.json() as Promise<T>;
}

// ---- types ----

export type User = { id: string; email: string; name: string | null; platformRole: string | null };
export type CompanyBrief = { id: string; legalName: string; displayName: string | null; kycStatus: string; status: string };
export type Membership = { id: string; role: string; spendCap: number | null; company: CompanyBrief };
export type Me = {
  user: User;
  memberships: Membership[];
  company: CompanyBrief | null;
  companyRole: string | null;
};
export type AuthResponse = Me & { token: string };

export type Wallet = { id: string; companyId: string; availableBalance: number; heldBalance: number };
export type VirtualAccount = {
  id: string;
  companyId: string;
  provider: string;
  vaNumber: string;
  ifsc: string;
  beneficiaryName: string;
  status: string;
};
export type Brand = {
  id: string;
  name: string;
  category: string | null;
  logoUrl: string | null;
  minAmount: number;
  maxAmount: number;
  denominations: number[];
  discountPct: number;
  active: boolean;
  termsNote: string | null;
};
export type Company = {
  id: string;
  legalName: string;
  displayName: string | null;
  gstin: string | null;
  pan: string | null;
  billingAddress: string | null;
  contactEmail: string;
  contactPhone: string | null;
  kycStatus: string;
  status: string;
  kycDocName: string | null;
  wallet?: Wallet | null;
  virtualAccount?: VirtualAccount | null;
};
export type LedgerEntry = {
  id: string;
  type: string;
  direction: string;
  amount: number;
  balanceAfter: number;
  refType: string | null;
  refId: string | null;
  memo: string | null;
  createdAt: string;
};
export type Quote = {
  faceValueTotal: number;
  discountAmount: number;
  voucherCost: number;
  gst: number;
  totalCost: number;
};
export type VoucherLite = { id: string; codeMasked: string; status: string; faceValue: number; expiry: string | null };
export type PurchaseRequest = {
  id: string;
  companyId: string;
  brandId: string;
  brand: Brand;
  quantity: number;
  unitFaceValue: number;
  faceValueTotal: number;
  discountAmount: number;
  voucherCost: number;
  gst: number;
  totalCost: number;
  status: string;
  approverId: string | null;
  rejectionReason: string | null;
  createdAt: string;
  decidedAt: string | null;
  requestedBy?: { id: string; name: string | null; email: string };
  approver?: { id: string; name: string | null; email: string } | null;
  company?: { id: string; legalName: string; displayName: string | null; kycStatus?: string };
  vouchers?: VoucherLite[];
};
export type Invoice = {
  id: string;
  number: string;
  kind: string;
  taxableValue: number;
  gst: number;
  total: number;
  status: string;
  refId: string | null;
  createdAt: string;
  company?: Company;
};
export type Member = {
  id: string;
  userId: string;
  companyId: string;
  role: string;
  spendCap: number | null;
  status: string;
  createdAt: string;
  user: { id: string; email: string; name: string | null };
};
export type AdminCompany = Company & {
  wallet: Wallet | null;
  virtualAccount: VirtualAccount | null;
  _count: { memberships: number; requests: number };
};
export type Deposit = {
  id: string;
  companyId: string;
  companyName: string;
  amount: number;
  refId: string | null;
  memo: string | null;
  createdAt: string;
};
export type AuditLog = {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  companyId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
};
export type AdminReports = {
  companies: number;
  pendingKyc: number;
  pendingApprovals: number;
  wallet: { available: number; held: number };
  gmv: { totalCost: number; faceValue: number; fulfilled: number };
  topBrands: { brandId: string; name: string; totalCost: number; count: number }[];
  recent: (PurchaseRequest & { brand: { name: string } })[];
};

// ---- client ----

export const api = {
  auth: {
    login: (body: { email: string; password: string }) =>
      j<AuthResponse>("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
    registerCompany: (body: {
      companyName: string;
      email: string;
      password: string;
      name?: string;
      gstin?: string;
      pan?: string;
      billingAddress?: string;
      contactPhone?: string;
    }) => j<AuthResponse>("/api/auth/register-company", { method: "POST", body: JSON.stringify(body) }),
    me: () => j<Me>("/api/auth/me"),
  },
  company: {
    get: () =>
      j<{ company: Company; membership: { role: string; spendCap: number | null; id: string }; pendingRequests: number }>(
        "/api/company",
      ),
    update: (body: Partial<Company>) => j<{ company: Company }>("/api/company", { method: "PATCH", body: JSON.stringify(body) }),
    submitKyc: (body: { gstin?: string; pan?: string; billingAddress?: string; kycDocName?: string }) =>
      j<{ company: Company }>("/api/company/kyc", { method: "POST", body: JSON.stringify(body) }),
    members: () => j<{ members: Member[] }>("/api/company/members"),
    inviteMember: (body: { email: string; name?: string; role?: string; spendCap?: number | null }) =>
      j<{ membership: Member; tempPassword: string | null }>("/api/company/members", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    removeMember: (id: string) => j<void>(`/api/company/members/${id}`, { method: "DELETE" }),
    stats: () =>
      j<{
        wallet: Wallet;
        pendingRequests: number;
        fulfilled: number;
        spent: number;
        faceValueBought: number;
        recentRequests: PurchaseRequest[];
      }>("/api/company/stats"),
  },
  brands: () => j<{ brands: Brand[] }>("/api/brands"),
  wallet: {
    get: () => j<{ wallet: Wallet; virtualAccount: VirtualAccount | null }>("/api/wallet"),
    ledger: () => j<{ entries: LedgerEntry[] }>("/api/wallet/ledger"),
  },
  requests: {
    quote: (body: { brandId: string; quantity: number; unitFaceValue: number }) =>
      j<Quote & { brand: Brand; quantity: number; unitFaceValue: number }>("/api/purchase-requests/quote", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    create: (body: { brandId: string; quantity: number; unitFaceValue: number }) =>
      j<{ request: PurchaseRequest }>("/api/purchase-requests", { method: "POST", body: JSON.stringify(body) }),
    list: () => j<{ requests: PurchaseRequest[] }>("/api/purchase-requests"),
    get: (id: string) => j<{ request: PurchaseRequest }>(`/api/purchase-requests/${id}`),
    cancel: (id: string) => j<{ request: PurchaseRequest }>(`/api/purchase-requests/${id}/cancel`, { method: "POST" }),
    reveal: (voucherId: string) =>
      j<{ id: string; code: string; pin: string | null; faceValue: number; expiry: string | null }>(
        `/api/vouchers/${voucherId}/reveal`,
        { method: "POST" },
      ),
    invoices: () => j<{ invoices: Invoice[] }>("/api/invoices"),
  },
  admin: {
    companies: () => j<{ companies: AdminCompany[] }>("/api/admin/companies"),
    verifyCompany: (id: string, status: string) =>
      j<{ company: Company }>(`/api/admin/companies/${id}/verify`, { method: "POST", body: JSON.stringify({ status }) }),
    requests: (status = "all") => j<{ requests: PurchaseRequest[] }>(`/api/admin/purchase-requests?status=${status}`),
    approve: (id: string) =>
      j<{ request: PurchaseRequest; invoice: Invoice; issued: number }>(`/api/admin/purchase-requests/${id}/approve`, {
        method: "POST",
      }),
    reject: (id: string, reason: string) =>
      j<{ request: PurchaseRequest }>(`/api/admin/purchase-requests/${id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    reconciliation: () => j<{ deposits: Deposit[]; stats: { count: number; total: number; unmatched: number } }>(
      "/api/admin/reconciliation",
    ),
    adjust: (body: { companyId: string; amount: number; direction: "credit" | "debit"; memo: string }) =>
      j<{ entry: LedgerEntry; wallet: Wallet }>("/api/admin/wallet-adjustments", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    reports: () => j<AdminReports>("/api/admin/reports"),
    auditLogs: () => j<{ logs: AuditLog[] }>("/api/admin/audit-logs"),
    brands: () => j<{ brands: Brand[] }>("/api/admin/brands"),
    createBrand: (body: {
      name: string;
      category?: string;
      discountPct?: number;
      minAmount?: number;
      maxAmount?: number;
      denominations?: number[];
    }) => j<{ brand: Brand }>("/api/admin/brands", { method: "POST", body: JSON.stringify(body) }),
    updateBrand: (id: string, body: { active?: boolean; discountPct?: number; category?: string | null }) =>
      j<{ brand: Brand }>(`/api/admin/brands/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  },
  dev: {
    simulateDeposit: (amount: number, companyId?: string) =>
      j<{ wallet: Wallet; invoice: Invoice; entry: LedgerEntry }>("/api/dev/simulate-deposit", {
        method: "POST",
        body: JSON.stringify({ amount, companyId }),
      }),
  },
};

export async function downloadInvoiceFile(id: string, filename: string) {
  const r = await fetch(`${base}/api/invoices/${id}/file`, { headers: bearer() });
  if (!r.ok) throw new Error("download_failed");
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
