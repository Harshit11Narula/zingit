import { useState } from "react";
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Landmark,
  LayoutDashboard,
  Plus,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Store,
  XCircle,
} from "lucide-react";
import { api, type AdminCompany, type Brand, type PurchaseRequest } from "./api";
import { useAsync, rupeesToPaise } from "./hooks";
import {
  Badge,
  BrandAvatar,
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  Stat,
  StatusBadge,
  dateTime,
  inr,
  shortDate,
  useToast,
} from "./ui";

type Tab = "overview" | "companies" | "approvals" | "reconciliation" | "catalog" | "audit";

const NAV: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "companies", label: "Companies & KYC", icon: Building2 },
  { id: "approvals", label: "Approvals", icon: ClipboardCheck },
  { id: "reconciliation", label: "Reconciliation", icon: Landmark },
  { id: "catalog", label: "Catalog", icon: Store },
  { id: "audit", label: "Audit log", icon: ScrollText },
];

export default function AdminApp() {
  const [tab, setTab] = useState<Tab>("overview");

  return (
    <div className="flex flex-1">
      <aside className="hidden w-56 shrink-0 border-r border-slate-200 bg-white p-3 lg:block">
        <nav className="space-y-1">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => setTab(n.id)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                tab === n.id ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <n.icon className="h-4 w-4" /> {n.label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="min-w-0 flex-1 p-4 lg:p-6">
        <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 lg:hidden">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => setTab(n.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === n.id ? "bg-brand-600 text-white" : "text-slate-600"
              }`}
            >
              {n.label}
            </button>
          ))}
        </div>

        {tab === "overview" && <Overview />}
        {tab === "companies" && <Companies />}
        {tab === "approvals" && <Approvals />}
        {tab === "reconciliation" && <Reconciliation />}
        {tab === "catalog" && <CatalogAdmin />}
        {tab === "audit" && <AuditLog />}
      </main>
    </div>
  );
}

// ---------------- Overview ----------------

function Overview() {
  const q = useAsync(() => api.admin.reports());
  if (q.loading) return <Spinner />;
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  const r = q.data!;
  const maxBrand = Math.max(1, ...r.topBrands.map((b) => b.totalCost));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Platform overview</h1>
        <p className="text-sm text-slate-500">Companies, approvals and money movement at a glance.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Companies" value={r.companies} sub={`${r.pendingKyc} awaiting KYC`} />
        <Stat label="Pending approvals" value={r.pendingApprovals} sub="Requests to review" accent />
        <Stat
          label="Wallet float"
          value={inr(r.wallet.available)}
          sub={`Held ${inr(r.wallet.held)}`}
        />
        <Stat label="GMV" value={inr(r.gmv.totalCost)} sub={`${r.gmv.fulfilled} fulfilled · face ${inr(r.gmv.faceValue)}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Top brands by cost</h2>
          {r.topBrands.length === 0 ? (
            <EmptyState title="No fulfilled orders yet" />
          ) : (
            <div className="space-y-3">
              {r.topBrands.map((b) => (
                <div key={b.brandId}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">{b.name}</span>
                    <span className="text-slate-500">{inr(b.totalCost)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.round((b.totalCost / maxBrand) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Recent requests</h2>
          {r.recent.length === 0 ? (
            <EmptyState title="No requests yet" />
          ) : (
            <div className="divide-y divide-slate-100">
              {r.recent.map((req) => (
                <div key={req.id} className="flex items-center justify-between py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">
                      {req.company?.displayName || req.company?.legalName} · {req.brand.name}
                    </p>
                    <p className="text-xs text-slate-400">{shortDate(req.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-700">{inr(req.totalCost)}</span>
                    <StatusBadge status={req.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------------- Companies ----------------

function Companies() {
  const toast = useToast();
  const q = useAsync(() => api.admin.companies());
  const [busyId, setBusyId] = useState<string | null>(null);

  async function review(id: string, status: "active" | "rejected") {
    setBusyId(id);
    try {
      await api.admin.verifyCompany(id, status);
      toast.push(status === "active" ? "Company verified" : "KYC rejected");
      q.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Action failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  if (q.loading) return <Spinner />;
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  const companies = q.data!.companies as AdminCompany[];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Companies & KYC</h1>
          <p className="text-sm text-slate-500">Verify companies and manage their access.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={q.reload}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">KYC</th>
                <th className="px-4 py-3">Wallet</th>
                <th className="px-4 py-3">Virtual account</th>
                <th className="px-4 py-3">Team / orders</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {companies.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{c.displayName || c.legalName}</p>
                    <p className="text-xs text-slate-400">{c.gstin ?? "GSTIN not set"}</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={c.kycStatus} />
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {c.wallet ? inr(c.wallet.availableBalance) : "—"}
                    <p className="text-xs text-slate-400">held {inr(c.wallet?.heldBalance ?? 0)}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{c.virtualAccount?.vaNumber ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {c._count.memberships} / {c._count.requests}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {c.kycStatus !== "active" ? (
                        <Button size="sm" onClick={() => review(c.id, "active")} disabled={busyId === c.id}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve KYC
                        </Button>
                      ) : (
                        <Badge tone="emerald">Verified</Badge>
                      )}
                      {c.kycStatus === "pending_kyc" && (
                        <Button size="sm" variant="secondary" onClick={() => review(c.id, "rejected")} disabled={busyId === c.id}>
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ---------------- Approvals ----------------

function Approvals() {
  const toast = useToast();
  const q = useAsync(() => api.admin.requests("pending_approval"));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function approve(id: string) {
    setBusyId(id);
    try {
      const r = await api.admin.approve(id);
      toast.push(`Approved — ${r.issued} code(s) issued, invoice ${r.invoice.number}`);
      q.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Approval failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function reject() {
    if (!rejectId) return;
    setBusyId(rejectId);
    try {
      await api.admin.reject(rejectId, reason || "Rejected by platform admin");
      toast.push("Request rejected — funds released");
      setRejectId(null);
      setReason("");
      q.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Rejection failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  if (q.loading) return <Spinner />;
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  const requests = q.data!.requests as PurchaseRequest[];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Approval queue</h1>
          <p className="text-sm text-slate-500">Approve to issue codes and settle held funds.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={q.reload}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {requests.length === 0 ? (
        <EmptyState title="Nothing pending" hint="All voucher requests are reviewed." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {requests.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <BrandAvatar name={r.brand.name} />
                  <div>
                    <p className="font-semibold text-slate-900">{r.brand.name}</p>
                    <p className="text-xs text-slate-500">
                      {r.company?.displayName || r.company?.legalName} · {r.requestedBy?.name || r.requestedBy?.email}
                    </p>
                  </div>
                </div>
                <StatusBadge status={r.status} />
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center text-sm">
                <div>
                  <p className="text-xs text-slate-400">Qty</p>
                  <p className="font-semibold text-slate-800">{r.quantity}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Face / unit</p>
                  <p className="font-semibold text-slate-800">{inr(r.unitFaceValue)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Debit</p>
                  <p className="font-semibold text-brand-700">{inr(r.totalCost)}</p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                <span>{dateTime(r.createdAt)}</span>
                <span>
                  GST {inr(r.gst)} · discount {inr(r.discountAmount)}
                </span>
              </div>

              <div className="mt-3 flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setRejectId(r.id);
                    setReason("");
                  }}
                  disabled={busyId === r.id}
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </Button>
                <Button size="sm" onClick={() => approve(r.id)} disabled={busyId === r.id}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> {busyId === r.id ? "Processing…" : "Approve & issue"}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {rejectId && (
        <Modal
          title="Reject request"
          onClose={() => setRejectId(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRejectId(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={reject} disabled={busyId === rejectId}>
                Reject & release funds
              </Button>
            </>
          }
        >
          <Field label="Reason" hint="Shared with the company">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Budget not approved" />
          </Field>
        </Modal>
      )}
    </div>
  );
}

// ---------------- Reconciliation ----------------

function Reconciliation() {
  const toast = useToast();
  const depQ = useAsync(() => api.admin.reconciliation());
  const compQ = useAsync(() => api.admin.companies());
  const [companyId, setCompanyId] = useState("");
  const [direction, setDirection] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);

  async function adjust(e: React.FormEvent) {
    e.preventDefault();
    const paise = rupeesToPaise(amount);
    if (!companyId || !paise || !memo) {
      toast.push("Company, amount and memo are required", "error");
      return;
    }
    setBusy(true);
    try {
      await api.admin.adjust({ companyId, amount: paise, direction, memo });
      toast.push(`Wallet ${direction === "credit" ? "credited" : "debited"} ${inr(paise)}`);
      setAmount("");
      setMemo("");
      depQ.reload();
      compQ.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Adjustment failed", "error");
    } finally {
      setBusy(false);
    }
  }

  if (depQ.loading || compQ.loading) return <Spinner />;
  if (depQ.error) return <ErrorNote>{depQ.error}</ErrorNote>;

  const { deposits, stats } = depQ.data!;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Reconciliation</h1>
        <p className="text-sm text-slate-500">Incoming virtual-account credits and manual adjustments.</p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Stat label="Deposits" value={stats.count} />
        <Stat label="Total credited" value={inr(stats.total)} accent />
        <Stat label="Unmatched" value={stats.unmatched} sub="Needs manual review" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-2 font-semibold text-slate-900">Recent deposits</h2>
          {deposits.length === 0 ? (
            <EmptyState title="No deposits yet" />
          ) : (
            <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {deposits.map((d) => (
                <div key={d.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800">{d.companyName}</p>
                    <p className="truncate text-xs text-slate-400">{d.memo ?? d.refId}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-emerald-600">+ {inr(d.amount)}</p>
                    <p className="text-xs text-slate-400">{dateTime(d.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-2 font-semibold text-slate-900">Manual adjustment</h2>
          <form className="space-y-3" onSubmit={adjust}>
            <Field label="Company">
              <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                <option value="">Select company</option>
                {(compQ.data?.companies ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName || c.legalName}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Direction">
                <Select value={direction} onChange={(e) => setDirection(e.target.value as "credit" | "debit")}>
                  <option value="credit">Credit</option>
                  <option value="debit">Debit</option>
                </Select>
              </Field>
              <Field label="Amount (₹)">
                <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            </div>
            <Field label="Memo">
              <Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Reason for adjustment" />
            </Field>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Posting…" : "Post adjustment"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

// ---------------- Catalog ----------------

function CatalogAdmin() {
  const toast = useToast();
  const q = useAsync(() => api.admin.brands());
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [discount, setDiscount] = useState("5");
  const [minRupees, setMinRupees] = useState("100");
  const [maxRupees, setMaxRupees] = useState("10000");
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const min = rupeesToPaise(minRupees);
    const max = rupeesToPaise(maxRupees);
    if (!name || !min || !max) {
      toast.push("Name and valid amount limits are required", "error");
      return;
    }
    setBusy(true);
    try {
      await api.admin.createBrand({
        name,
        category: category || undefined,
        discountPct: Number(discount) || 0,
        minAmount: min,
        maxAmount: max,
      });
      toast.push("Brand added");
      setName("");
      setCategory("");
      q.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Create failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(b: Brand) {
    try {
      await api.admin.updateBrand(b.id, { active: !b.active });
      toast.push(`${b.name} ${b.active ? "disabled" : "enabled"}`);
      q.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Update failed", "error");
    }
  }

  if (q.loading) return <Spinner />;
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  const brands = q.data!.brands;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Catalog</h1>
        <p className="text-sm text-slate-500">Brands, discounts and amount limits.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Brand</th>
                  <th className="px-4 py-3">Discount</th>
                  <th className="px-4 py-3">Range</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {brands.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <BrandAvatar name={b.name} size="sm" />
                        <div>
                          <p className="font-medium text-slate-800">{b.name}</p>
                          <p className="text-xs text-slate-400">{b.category ?? "—"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{b.discountPct}%</td>
                    <td className="px-4 py-3 text-slate-500">
                      {inr(b.minAmount)} – {inr(b.maxAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={b.active ? "emerald" : "slate"}>{b.active ? "Active" : "Disabled"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => toggle(b)}>
                        {b.active ? "Disable" : "Enable"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-2 font-semibold text-slate-900">Add brand</h2>
          <form className="space-y-3" onSubmit={create}>
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Brand name" />
            </Field>
            <Field label="Category">
              <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Marketplace" />
            </Field>
            <Field label="Discount %">
              <Input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Min (₹)">
                <Input type="number" value={minRupees} onChange={(e) => setMinRupees(e.target.value)} />
              </Field>
              <Field label="Max (₹)">
                <Input type="number" value={maxRupees} onChange={(e) => setMaxRupees(e.target.value)} />
              </Field>
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              <Plus className="h-4 w-4" /> {busy ? "Adding…" : "Add brand"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

// ---------------- Audit ----------------

function AuditLog() {
  const q = useAsync(() => api.admin.auditLogs());
  if (q.loading) return <Spinner />;
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  const logs = q.data!.logs;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Audit log</h1>
          <p className="text-sm text-slate-500">Every approval, top-up, adjustment and reveal is recorded.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={q.reload}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5 text-slate-500">{dateTime(l.createdAt)}</td>
                  <td className="px-4 py-2.5 text-slate-700">{l.actorEmail ?? "system"}</td>
                  <td className="px-4 py-2.5">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">{l.action}</span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {l.entity}
                    {l.entityId ? <span className="ml-1 text-xs text-slate-400">· {l.entityId.slice(0, 10)}…</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
