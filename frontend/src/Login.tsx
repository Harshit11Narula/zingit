import { useState } from "react";
import { ArrowRight, Building2, Gift, ShieldCheck, Sparkles } from "lucide-react";
import { useAuth } from "./AuthContext";
import { Button, ErrorNote, Field, Input } from "./ui";

const DEMO = [
  { label: "Platform admin", email: "admin@voucherx.dev" },
  { label: "Company owner", email: "owner@acme.dev" },
  { label: "Operator", email: "ops@acme.dev" },
  { label: "Pending KYC", email: "admin@globex.dev" },
];

const DEMO_PASSWORD = "Demo1234!";

export default function Login() {
  const { login, registerCompany } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      if (mode === "login") await login(email.trim(), password);
      else
        await registerCompany({
          companyName: companyName.trim(),
          email: email.trim(),
          password,
          name: name.trim() || undefined,
          gstin: gstin.trim() || undefined,
          pan: pan.trim() || undefined,
        });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function useDemo(demoEmail: string) {
    setMode("login");
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setErr(null);
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      <div className="hidden w-1/2 flex-col justify-between bg-gradient-to-br from-brand-700 via-brand-600 to-indigo-700 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
            <Gift className="h-6 w-6" />
          </div>
          <div>
            <p className="text-lg font-bold">VoucherX</p>
            <p className="text-xs text-white/70">Corporate gifting platform</p>
          </div>
        </div>
        <div>
          <h1 className="max-w-md text-4xl font-bold leading-tight">
            Gift vouchers, any brand, one B2B portal.
          </h1>
          <p className="mt-4 max-w-md text-sm text-white/80">
            Onboard your company, fund a prepaid wallet through a dedicated virtual account, and order vouchers
            with admin approval and GST invoices.
          </p>
          <div className="mt-8 space-y-3">
            {[
              { icon: Building2, text: "Company profiles with KYC" },
              { icon: ShieldCheck, text: "Approval workflow + audit trail" },
              { icon: Sparkles, text: "Instant top-up via virtual account" },
            ].map((f) => (
              <div key={f.text} className="flex items-center gap-3 text-sm text-white/90">
                <f.icon className="h-4 w-4" /> {f.text}
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-white/50">Demo environment · all amounts in INR</p>
      </div>

      <div className="flex w-full items-center justify-center px-4 py-10 lg:w-1/2">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-2 lg:hidden">
            <Gift className="h-7 w-7 text-brand-600" />
            <span className="text-xl font-bold text-slate-900">VoucherX</span>
          </div>

          <div className="mb-5 flex rounded-xl border border-slate-200 bg-white p-1">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setErr(null);
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                  mode === m ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {m === "login" ? "Sign in" : "Create company"}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
            {err && <div className="mb-4"><ErrorNote>{err}</ErrorNote></div>}
            <form className="space-y-4" onSubmit={onSubmit}>
              {mode === "register" && (
                <>
                  <Field label="Company name">
                    <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} required placeholder="Acme Corp Pvt Ltd" />
                  </Field>
                  <Field label="Your name">
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Nair" />
                  </Field>
                </>
              )}
              <Field label="Work email">
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="you@company.com" />
              </Field>
              <Field label="Password">
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  placeholder="At least 8 characters"
                />
              </Field>
              {mode === "register" && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="GSTIN">
                    <Input value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="29ABCDE1234F1Z5" />
                  </Field>
                  <Field label="PAN">
                    <Input value={pan} onChange={(e) => setPan(e.target.value)} placeholder="ABCDE1234F" />
                  </Field>
                </div>
              )}
              <Button type="submit" disabled={busy} className="w-full py-2.5">
                {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create company account"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </div>

          {mode === "login" && (
            <div className="mt-5">
              <p className="mb-2 text-center text-xs text-slate-500">
                Demo accounts · password <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">{DEMO_PASSWORD}</code>
              </p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO.map((d) => (
                  <button
                    key={d.email}
                    onClick={() => useDemo(d.email)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs hover:border-brand-300 hover:bg-brand-50"
                  >
                    <span className="block font-semibold text-slate-700">{d.label}</span>
                    <span className="block truncate text-slate-400">{d.email}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
