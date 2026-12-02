import { Gift, LogOut, ShieldCheck, Building2 } from "lucide-react";
import { useAuth } from "./AuthContext";
import Login from "./Login";
import CompanyApp from "./CompanyApp";
import AdminApp from "./AdminApp";
import { Badge, Button, Spinner, ToastProvider } from "./ui";

export default function App() {
  const { me, loading, logout } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Spinner label="Starting VoucherX…" />
      </div>
    );
  }

  if (!me) return <Login />;

  const isPlatform = Boolean(me.user.platformRole);
  const companyName = me.company?.displayName || me.company?.legalName;

  return (
    <ToastProvider>
      <div className="flex min-h-screen flex-col bg-slate-50">
        <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="flex h-14 items-center justify-between px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
                <Gift className="h-5 w-5" />
              </div>
              <div className="leading-tight">
                <p className="text-sm font-bold text-slate-900">VoucherX</p>
                <p className="text-[11px] text-slate-500">B2B gift vouchers</p>
              </div>
              <span className="mx-2 hidden h-6 w-px bg-slate-200 sm:block" />
              <span className="hidden items-center gap-1.5 text-xs font-medium text-slate-600 sm:flex">
                {isPlatform ? <ShieldCheck className="h-4 w-4 text-brand-600" /> : <Building2 className="h-4 w-4 text-brand-600" />}
                {isPlatform ? "Platform admin console" : `Company console · ${companyName ?? ""}`}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right leading-tight">
                <p className="text-sm font-semibold text-slate-800">{me.user.name || me.user.email}</p>
                <p className="text-[11px] text-slate-500">{me.user.email}</p>
              </div>
              <Badge tone={isPlatform ? "brand" : "emerald"}>
                {isPlatform ? me.user.platformRole?.replace(/_/g, " ") : me.companyRole?.replace(/_/g, " ")}
              </Badge>
              <Button variant="ghost" size="sm" onClick={logout} title="Sign out">
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </header>

        {isPlatform ? (
          <AdminApp />
        ) : me.company ? (
          <CompanyApp />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
            <p className="text-lg font-semibold text-slate-800">No company access</p>
            <p className="max-w-sm text-sm text-slate-500">
              This account is not linked to a company. Ask your company admin to invite you, or sign in with a
              company account.
            </p>
            <Button onClick={logout}>Sign out</Button>
          </div>
        )}
      </div>
    </ToastProvider>
  );
}
