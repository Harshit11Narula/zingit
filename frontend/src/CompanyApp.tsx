import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ClipboardList,
  Download,
  Eye,
  LayoutDashboard,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import {
  api,
  downloadInvoiceFile,
  type Brand,
  type Company,
  type Invoice,
  type PurchaseRequest,
  type Quote,
  type Wallet as WalletType,
} from "./api";
import { useAuth } from "./AuthContext";
import { rupeesToPaise, useAsync } from "./hooks";
import {
  Badge,
  BrandAvatar,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorNote,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  Stat,
  StatusBadge,
  Textarea,
  inr,
  shortDate,
  useToast,
} from "./ui";

type Tab = "overview" | "catalog" | "requests" | "wallet" | "team" | "company";

const NAV: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "catalog", label: "Buy vouchers", icon: ShoppingBag },
  { id: "requests", label: "Requests", icon: ClipboardList },
  { id: "wallet", label: "Wallet", icon: Wallet },
  { id: "team", label: "Team", icon: Users },
  { id: "company", label: "Company", icon: Building2 },
];

export default function CompanyApp() {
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

        {tab === "overview" && <Overview onBuy={() => setTab("catalog")} onRequests={() => setTab("requests")} />}
        {tab === "catalog" && <Catalog onSubmitted={() => setTab("requests")} />}
        {tab === "requests" && <Requests />}
        {tab === "wallet" && <WalletSection />}
        {tab === "team" && <TeamSection />}
        {tab === "company" && <CompanySection />}
      </main>
    </div>
  );
}

// ---------------- Overview ----------------

function Overview({ onBuy, onRequests }: { onBuy: () => void; onRequests: () => void }) {
  const statsQ = useAsync(() => api.company.stats());
  const walletQ = useAsync(() => api.wallet.get());
  const companyQ = useAsync(() => api.company.get());

  if (statsQ.loading || walletQ.loading || companyQ.loading) return <Spinner />;
  if (statsQ.error) return <ErrorNote>{statsQ.error}</ErrorNote>;

  const s = statsQ.data!;
  const w = s.wallet;
  const va = walletQ.data?.virtualAccount;
  const company = companyQ.data?.company;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Welcome back</h1>
        <p className="text-sm text-slate-500">
          {company?.displayName || company?.legalName} · {company?.gstin ?? "GSTIN not added"}
        </p>
      </div>

      {company && company.kycStatus !== "active" && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4" />
          <span>
            KYC is <b>{company.kycStatus.replace(/_/g, " ")}</b>. Your account can be funded and used once the platform
            team verifies it.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Available balance" value={inr(w.availableBalance)} sub="Ready to spend" accent />
        <Stat label="Held for approval" value={inr(w.heldBalance)} sub={`${s.pendingRequests} pending`} />
        <Stat label="Face value bought" value={inr(s.faceValueBought)} sub={`${s.fulfilled} fulfilled orders`} />
        <Stat label="Total spent" value={inr(s.spent)} sub="incl. GST" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Recent requests</h2>
            <button onClick={onRequests} className="text-xs font-semibold text-brand-600 hover:underline">
              View all
            </button>
          </div>
          {s.recentRequests.length === 0 ? (
            <EmptyState title="No requests yet" hint="Buy your first voucher from the catalog." />
          ) : (
            <div className="divide-y divide-slate-100">
              {s.recentRequests.map((r) => (
                <div key={r.id} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-2.5">
                    <BrandAvatar name={r.brand.name} size="sm" />
                    <div className="leading-tight">
                      <p className="text-sm font-medium text-slate-800">
                        {r.brand.name} · {r.quantity}× {inr(r.unitFaceValue)}
                      </p>
                      <p className="text-xs text-slate-400">{shortDate(r.createdAt)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-slate-700">{inr(r.totalCost)}</span>
                    <StatusBadge status={r.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-2 font-semibold text-slate-900">Virtual account</h2>
            {va ? (
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-400">Account number</p>
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-slate-800">{va.vaNumber}</p>
                    <CopyButton text={va.vaNumber} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-slate-400">IFSC</p>
                    <p className="font-mono text-slate-800">{va.ifsc}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-wide text-slate-400">Beneficiary</p>
                    <p className="truncate text-slate-800">{va.beneficiaryName}</p>
                  </div>
                </div>
                <p className="text-xs text-slate-500">Transfer via NEFT/IMPS/RTGS — credits reconcile automatically.</p>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Virtual account will be issued after KYC verification.</p>
            )}
          </Card>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={onBuy}>
              <Plus className="h-4 w-4" /> Buy
            </Button>
            <Button variant="secondary" onClick={onRequests}>
              Requests
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- Catalog ----------------

function Catalog({ onSubmitted }: { onSubmitted: () => void }) {
  const brandsQ = useAsync(() => api.brands());
  const walletQ = useAsync(() => api.wallet.get());
  const [selected, setSelected] = useState<Brand | null>(null);

  if (brandsQ.loading || walletQ.loading) return <Spinner />;
  if (brandsQ.error) return <ErrorNote>{brandsQ.error}</ErrorNote>;

  const brands = brandsQ.data!.brands;
  const available = walletQ.data?.wallet.availableBalance ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Buy vouchers</h1>
          <p className="text-sm text-slate-500">Any brand, any amount within limits. Funds are held until approval.</p>
        </div>
        <Badge tone="brand">Available balance {inr(available)}</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {brands.map((b) => (
          <Card key={b.id} className="flex flex-col p-5">
            <div className="flex items-start justify-between">
              <BrandAvatar name={b.name} />
              <Badge tone="emerald">{b.discountPct}% off</Badge>
            </div>
            <h3 className="mt-3 font-semibold text-slate-900">{b.name}</h3>
            <p className="text-xs text-slate-500">{b.category ?? "Gift card"}</p>
            <p className="mt-2 text-xs text-slate-500">
              {inr(b.minAmount)} – {inr(b.maxAmount)} per voucher
            </p>
            <div className="mt-auto pt-4">
              <Button className="w-full" onClick={() => setSelected(b)}>
                Buy voucher <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {selected && (
        <BuyModal
          brand={selected}
          available={available}
          onClose={() => setSelected(null)}
          onDone={() => {
            setSelected(null);
            onSubmitted();
          }}
        />
      )}
    </div>
  );
}

function BuyModal({
  brand,
  available,
  onClose,
  onDone,
}: {
  brand: Brand;
  available: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [quantity, setQuantity] = useState(1);
  const [amount, setAmount] = useState(brand.denominations.length ? "" : String(brand.minAmount / 100));
  const [denom, setDenom] = useState<number | null>(brand.denominations[0] ?? null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const unit = brand.denominations.length > 0 ? denom : rupeesToPaise(amount);

  useEffect(() => {
    if (!unit) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      api.requests
        .quote({ brandId: brand.id, quantity, unitFaceValue: unit })
        .then((q) => {
          if (!cancelled) {
            setQuote(q);
            setErr(null);
          }
        })
        .catch((e: unknown) => {
          if (!cancelled) {
            setQuote(null);
            setErr(e instanceof Error ? e.message : "Invalid amount");
          }
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [brand.id, quantity, unit]);

  const insufficient = quote ? quote.totalCost > available : false;
  const canSubmit = Boolean(unit && quote && !insufficient && !busy);

  async function submit() {
    if (!unit) return;
    setBusy(true);
    setErr(null);
    try {
      await api.requests.create({ brandId: brand.id, quantity, unitFaceValue: unit });
      toast.push("Request submitted — funds held pending approval");
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to submit");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Buy ${brand.name} vouchers`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!canSubmit}>
            {busy ? "Submitting…" : "Submit request"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantity" hint="1 – 50">
            <Input
              type="number"
              min={1}
              max={50}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            />
          </Field>
          {brand.denominations.length > 0 ? (
            <Field label="Denomination">
              <div className="flex flex-wrap gap-1.5 pt-1">
                {brand.denominations.map((d) => (
                  <button
                    key={d}
                    onClick={() => setDenom(d)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      denom === d ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600"
                    }`}
                  >
                    {inr(d)}
                  </button>
                ))}
              </div>
            </Field>
          ) : (
            <Field label="Amount per voucher (₹)" hint={`${inr(brand.minAmount)} – ${inr(brand.maxAmount)}`}>
              <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1000" />
            </Field>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
          <Row label="Face value" value={quote ? inr(quote.faceValueTotal) : "—"} />
          <Row label={`Discount (${brand.discountPct}%)`} value={quote ? `- ${inr(quote.discountAmount)}` : "—"} tone="emerald" />
          <Row label="GST (18%)" value={quote ? inr(quote.gst) : "—"} />
          <div className="mt-2 border-t border-slate-200 pt-2">
            <Row label="Total debit" value={quote ? inr(quote.totalCost) : "—"} bold />
          </div>
          <p className="mt-2 text-xs text-slate-500">Wallet available: {inr(available)}</p>
        </div>

        {err && <ErrorNote>{err}</ErrorNote>}
        {insufficient && <ErrorNote>Insufficient balance. Add funds from the Wallet tab first.</ErrorNote>}
      </div>
    </Modal>
  );
}

function Row({ label, value, tone, bold }: { label: string; value: string; tone?: "emerald"; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-slate-500">{label}</span>
      <span className={`${bold ? "font-bold text-slate-900" : tone === "emerald" ? "text-emerald-600" : "text-slate-700"}`}>
        {value}
      </span>
    </div>
  );
}

// ---------------- Requests ----------------

function Requests() {
  const listQ = useAsync(() => api.requests.list());
  const [openId, setOpenId] = useState<string | null>(null);

  if (listQ.loading) return <Spinner />;
  if (listQ.error) return <ErrorNote>{listQ.error}</ErrorNote>;
  const requests = listQ.data!.requests;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Voucher requests</h1>
          <p className="text-sm text-slate-500">Track approvals, download codes and invoices.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={listQ.reload}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {requests.length === 0 ? (
        <EmptyState title="No requests yet" hint="Buy vouchers from the catalog to get started." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Brand</th>
                  <th className="px-4 py-3">Qty × amount</th>
                  <th className="px-4 py-3">Total debit</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <BrandAvatar name={r.brand.name} size="sm" />
                        <span className="font-medium text-slate-800">{r.brand.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.quantity} × {inr(r.unitFaceValue)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{inr(r.totalCost)}</td>
                    <td className="px-4 py-3 text-slate-500">{shortDate(r.createdAt)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="secondary" size="sm" onClick={() => setOpenId(r.id)}>
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {openId && <RequestDetail id={openId} onClose={() => setOpenId(null)} onChanged={listQ.reload} />}
    </div>
  );
}

function RequestDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const q = useAsync(() => api.requests.get(id));
  const [revealed, setRevealed] = useState<Record<string, { code: string; pin: string | null }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  async function reveal(voucherId: string) {
    setBusyId(voucherId);
    try {
      const r = await api.requests.reveal(voucherId);
      setRevealed((m) => ({ ...m, [voucherId]: { code: r.code, pin: r.pin } }));
      toast.push("Voucher revealed — access recorded in the audit log");
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Reveal failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function cancel() {
    setCancelling(true);
    try {
      await api.requests.cancel(id);
      toast.push("Request cancelled — funds released");
      onChanged();
      onClose();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Cancel failed", "error");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <Modal
      title="Request detail"
      onClose={onClose}
      wide
      footer={
        q.data?.request.status === "pending_approval" ? (
          <Button variant="danger" onClick={cancel} disabled={cancelling}>
            {cancelling ? "Cancelling…" : "Cancel request"}
          </Button>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {q.loading ? (
        <Spinner />
      ) : q.error ? (
        <ErrorNote>{q.error}</ErrorNote>
      ) : q.data ? (
        <RequestDetailBody
          request={q.data.request}
          revealed={revealed}
          busyId={busyId}
          onReveal={reveal}
        />
      ) : null}
    </Modal>
  );
}

function RequestDetailBody({
  request: r,
  revealed,
  busyId,
  onReveal,
}: {
  request: PurchaseRequest;
  revealed: Record<string, { code: string; pin: string | null }>;
  busyId: string | null;
  onReveal: (id: string) => void;
}) {
  const toast = useToast();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BrandAvatar name={r.brand.name} />
          <div>
            <p className="font-semibold text-slate-900">{r.brand.name}</p>
            <p className="text-xs text-slate-500">
              {r.quantity} × {inr(r.unitFaceValue)} · {shortDate(r.createdAt)}
            </p>
          </div>
        </div>
        <StatusBadge status={r.status} />
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
        <Row label="Face value" value={inr(r.faceValueTotal)} />
        <Row label="Discount" value={`- ${inr(r.discountAmount)}`} tone="emerald" />
        <Row label="Voucher cost" value={inr(r.voucherCost)} />
        <Row label="GST" value={inr(r.gst)} />
        <Row label="Total debited" value={inr(r.totalCost)} bold />
        <Row label="Requested by" value={r.requestedBy?.name || r.requestedBy?.email || "—"} />
      </div>

      {r.rejectionReason && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          Rejected: {r.rejectionReason}
        </div>
      )}

      {r.status === "fulfilled" && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-800">Issued vouchers</h4>
            <span className="text-xs text-slate-500">{r.vouchers?.length ?? 0} codes</span>
          </div>
          <div className="space-y-2">
            {(r.vouchers ?? []).map((v) => {
              const rev = revealed[v.id];
              return (
                <div key={v.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="select-all font-mono text-sm font-semibold text-slate-800">
                        {rev ? rev.code : v.codeMasked}
                      </p>
                      <p className="text-xs text-slate-500">
                        {inr(v.faceValue)} · expires {v.expiry ?? "—"}
                        {rev?.pin ? ` · PIN ${rev.pin}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {rev ? (
                        <CopyButton text={`${rev.code}${rev.pin ? ` | PIN ${rev.pin}` : ""}`} label="Copy code" />
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onReveal(v.id)}
                          disabled={busyId === v.id}
                        >
                          <Eye className="h-3.5 w-3.5" /> {busyId === v.id ? "…" : "Reveal"}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-400">Reveals are recorded in the audit log.</p>
        </div>
      )}

      {r.status === "pending_approval" && (
        <p className="text-xs text-slate-500">
          Funds of {inr(r.totalCost)} are held. The platform admin must approve before codes are issued.
        </p>
      )}

      {r.status === "fulfilled" && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => toast.push("Invoices are available under Wallet → Invoices", "info")}
        >
          Where is my invoice?
        </Button>
      )}
    </div>
  );
}

// ---------------- Wallet ----------------

function WalletSection() {
  const toast = useToast();
  const walletQ = useAsync(() => api.wallet.get());
  const ledgerQ = useAsync(() => api.wallet.ledger());
  const invoicesQ = useAsync(() => api.requests.invoices());
  const [amount, setAmount] = useState("10000");
  const [busy, setBusy] = useState(false);

  async function deposit() {
    const paise = rupeesToPaise(amount);
    if (!paise) {
      toast.push("Enter a valid amount", "error");
      return;
    }
    setBusy(true);
    try {
      await api.dev.simulateDeposit(paise);
      toast.push(`Deposit of ${inr(paise)} credited`);
      walletQ.reload();
      ledgerQ.reload();
      invoicesQ.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Deposit failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function download(inv: Invoice) {
    try {
      await downloadInvoiceFile(inv.id, `${inv.number}.txt`);
    } catch {
      toast.push("Download failed", "error");
    }
  }

  if (walletQ.loading) return <Spinner />;
  if (walletQ.error) return <ErrorNote>{walletQ.error}</ErrorNote>;

  const wallet = walletQ.data!.wallet as WalletType;
  const va = walletQ.data!.virtualAccount;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Wallet</h1>
        <p className="text-sm text-slate-500">Prepay via your virtual account; the ledger is the source of truth.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Available</p>
          <p className="mt-1 text-3xl font-bold text-brand-700">{inr(wallet.availableBalance)}</p>
          <p className="mt-1 text-xs text-slate-500">Held: {inr(wallet.heldBalance)}</p>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-2 font-semibold text-slate-900">Virtual account</h2>
          {va ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">Account number</p>
                <div className="flex items-center gap-2">
                  <p className="font-mono text-sm text-slate-800">{va.vaNumber}</p>
                  <CopyButton text={va.vaNumber} />
                </div>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">IFSC</p>
                <p className="font-mono text-sm text-slate-800">{va.ifsc}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">Beneficiary</p>
                <p className="truncate text-sm text-slate-800">{va.beneficiaryName}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Issued after KYC verification.</p>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Add balance</h2>
            <p className="text-xs text-slate-500">
              In production, a bank transfer to your virtual account credits automatically via the provider webhook.
              This demo simulates that credit.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <Field label="Amount (₹)">
              <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-36" />
            </Field>
            <Button onClick={deposit} disabled={busy}>
              {busy ? "Crediting…" : "Simulate NEFT credit"}
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-2 font-semibold text-slate-900">Ledger</h2>
          {ledgerQ.loading ? (
            <Spinner />
          ) : (
            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {(ledgerQ.data?.entries ?? []).map((e) => (
                <div key={e.id} className="flex items-center justify-between py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium capitalize text-slate-700">{e.type}</p>
                    <p className="truncate text-xs text-slate-400">{e.memo ?? e.refType ?? "—"}</p>
                  </div>
                  <div className="text-right">
                    <p className={e.direction === "credit" ? "font-semibold text-emerald-600" : "font-semibold text-slate-700"}>
                      {e.direction === "credit" ? "+" : "−"} {inr(e.amount)}
                    </p>
                    <p className="text-xs text-slate-400">bal {inr(e.balanceAfter)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-2 font-semibold text-slate-900">Invoices</h2>
          {invoicesQ.loading ? (
            <Spinner />
          ) : (invoicesQ.data?.invoices.length ?? 0) === 0 ? (
            <EmptyState title="No invoices yet" />
          ) : (
            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {invoicesQ.data!.invoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <p className="font-medium text-slate-700">{inv.number}</p>
                    <p className="text-xs capitalize text-slate-400">
                      {inv.kind} · {shortDate(inv.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-slate-700">{inr(inv.total)}</span>
                    <Button size="sm" variant="secondary" onClick={() => download(inv)}>
                      <Download className="h-3.5 w-3.5" /> Download
                    </Button>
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

// ---------------- Team ----------------

function TeamSection() {
  const { me } = useAuth();
  const isAdmin = me?.companyRole === "company_admin";
  const toast = useToast();
  const membersQ = useAsync(() => api.company.members());
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("company_operator");
  const [cap, setCap] = useState("");
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.company.inviteMember({
        email,
        name: name || undefined,
        role,
        spendCap: cap ? rupeesToPaise(cap) ?? undefined : undefined,
      });
      setTempPassword(res.tempPassword);
      toast.push("Team member added");
      setEmail("");
      setName("");
      setCap("");
      membersQ.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Invite failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Remove this team member?")) return;
    try {
      await api.company.removeMember(id);
      toast.push("Member removed");
      membersQ.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Remove failed", "error");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Team</h1>
        <p className="text-sm text-slate-500">Operators can request vouchers; admins manage the company.</p>
      </div>

      <Card className="p-5">
        <h2 className="mb-3 font-semibold text-slate-900">Members</h2>
        {membersQ.loading ? (
          <Spinner />
        ) : (
          <div className="divide-y divide-slate-100">
            {(membersQ.data?.members ?? []).map((m) => (
              <div key={m.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                    {(m.user.name || m.user.email).slice(0, 2).toUpperCase()}
                  </div>
                  <div className="leading-tight">
                    <p className="text-sm font-medium text-slate-800">{m.user.name || m.user.email}</p>
                    <p className="text-xs text-slate-500">{m.user.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {m.spendCap ? <span className="text-xs text-slate-500">cap {inr(m.spendCap)}</span> : null}
                  <Badge tone={m.role === "company_admin" ? "brand" : "slate"}>
                    {m.role.replace(/_/g, " ")}
                  </Badge>
                  {isAdmin && m.userId !== me?.user.id && (
                    <Button size="sm" variant="ghost" onClick={() => remove(m.id)}>
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {isAdmin && (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Invite a team member</h2>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={invite}>
            <Field label="Email">
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" />
            </Field>
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" />
            </Field>
            <Field label="Role">
              <Select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="company_operator">Operator</option>
                <option value="company_admin">Company admin</option>
              </Select>
            </Field>
            <Field label="Spend cap (₹, optional)">
              <Input type="number" value={cap} onChange={(e) => setCap(e.target.value)} placeholder="e.g. 50000" />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy}>
                <Plus className="h-4 w-4" /> {busy ? "Adding…" : "Add member"}
              </Button>
            </div>
          </form>
          {tempPassword && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Demo invite created. Temporary password: <code className="font-mono font-bold">{tempPassword}</code> — share
              it securely (production sends an email).
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ---------------- Company profile ----------------

function CompanySection() {
  const { me } = useAuth();
  const isAdmin = me?.companyRole === "company_admin";
  const toast = useToast();
  const q = useAsync(() => api.company.get());
  const [form, setForm] = useState<Partial<Company>>({});
  const [doc, setDoc] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.data) {
      setForm(q.data.company);
      setDoc(q.data.company.kycDocName ?? "");
    }
  }, [q.data]);

  async function save() {
    setBusy(true);
    try {
      await api.company.update(form);
      toast.push("Company profile updated");
      q.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Save failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function submitKyc() {
    setBusy(true);
    try {
      await api.company.submitKyc({
        gstin: form.gstin ?? undefined,
        pan: form.pan ?? undefined,
        billingAddress: form.billingAddress ?? undefined,
        kycDocName: doc,
      });
      toast.push("KYC submitted for verification");
      q.reload();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Submit failed", "error");
    } finally {
      setBusy(false);
    }
  }

  if (q.loading) return <Spinner />;
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  const company = q.data!.company;

  const kycTone = company.kycStatus === "active" ? "emerald" : company.kycStatus === "rejected" ? "rose" : "amber";

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Company</h1>
          <p className="text-sm text-slate-500">Profile and KYC verification.</p>
        </div>
        <Badge tone={kycTone as "emerald" | "amber" | "rose"}>KYC {company.kycStatus.replace(/_/g, " ")}</Badge>
      </div>

      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2 text-sm text-slate-600">
          <ShieldCheck className="h-4 w-4 text-brand-600" />
          {company.kycStatus === "active"
            ? "Your company is verified. Virtual account and vouchers are fully enabled."
            : company.kycStatus === "rejected"
              ? "KYC was rejected. Update your details and resubmit."
              : "KYC is under review by the platform team."}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Legal name">
            <Input value={form.legalName ?? ""} onChange={(e) => setForm({ ...form, legalName: e.target.value })} disabled={!isAdmin} />
          </Field>
          <Field label="Display name">
            <Input value={form.displayName ?? ""} onChange={(e) => setForm({ ...form, displayName: e.target.value })} disabled={!isAdmin} />
          </Field>
          <Field label="GSTIN">
            <Input value={form.gstin ?? ""} onChange={(e) => setForm({ ...form, gstin: e.target.value })} disabled={!isAdmin} />
          </Field>
          <Field label="PAN">
            <Input value={form.pan ?? ""} onChange={(e) => setForm({ ...form, pan: e.target.value })} disabled={!isAdmin} />
          </Field>
          <Field label="Contact email">
            <Input value={form.contactEmail ?? ""} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} disabled={!isAdmin} />
          </Field>
          <Field label="Contact phone">
            <Input value={form.contactPhone ?? ""} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} disabled={!isAdmin} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Billing address">
              <Textarea
                rows={2}
                value={form.billingAddress ?? ""}
                onChange={(e) => setForm({ ...form, billingAddress: e.target.value })}
                disabled={!isAdmin}
              />
            </Field>
          </div>
        </div>
        {isAdmin && (
          <div className="mt-3">
            <Button onClick={save} disabled={busy}>
              Save profile
            </Button>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="mb-1 font-semibold text-slate-900">KYC documents</h2>
        <p className="mb-3 text-xs text-slate-500">
          Demo: name the uploaded bundle. Production would accept a real document upload.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Document name">
            <Input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="gst-certificate.pdf" disabled={!isAdmin} />
          </Field>
          {isAdmin && (
            <Button variant="secondary" onClick={submitKyc} disabled={busy}>
              Submit for verification
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
