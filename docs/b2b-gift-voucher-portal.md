# VoucherX — B2B Gift Voucher Portal

**Product & Solution Spec (v0.1)**

A self-serve portal where **companies** onboard, fund a prepaid wallet through a **virtual account**, and **purchase gift vouchers of any brand**, gated by an **admin approval console** that also reconciles incoming deposits.

> Status: planning. This document defines the end-to-end solution. Open decisions are collected in §18.

---

## 1. One-liner

> Companies sign up, top up a prepaid balance via bank transfer to a dedicated virtual account, and request vouchers of any brand. The platform admin approves each request; approved vouchers are issued, invoiced (GST), and downloadable — all reconciled against the wallet ledger.

---

## 2. Goals & non-goals

**Goals**
- Self-serve **company onboarding** with KYC.
- **Prepaid wallet** funded by NEFT/IMPS/RTGS to a per-company **virtual account (VA)**, auto-reconciled.
- **Any-brand catalog** with per-brand purchase rules (amount limits, discount, validity).
- **Request → approval → issuance** workflow with an admin console.
- Correct **money handling**: immutable ledger, GST invoices, full audit trail.

**Non-goals (for MVP)**
- Consumer (C2C) flows — the existing marketplace is out of scope unless we pivot (§15).
- Card/UPI checkout — funding is bank transfer only in MVP.
- Employee distribution / bulk recipient uploads — v2 (§16).
- Multi-currency / non-India — INR only initially.

---

## 3. Actors & roles

| Role | Scope | Can do |
|---|---|---|
| **Platform Admin** (owner/ops) | Platform | Review company KYC, approve/reject voucher requests, adjust wallets, manage catalog, reconcile deposits, view reports |
| **Platform Finance** | Platform | Invoices, reconciliation exceptions, ledger exports |
| **Company Admin** (company owner) | One company | Manage company profile, invite/remove operators, set per-operator spend caps, view wallet & invoices |
| **Company Operator** | One company | Create voucher requests, view own requests & codes, view wallet balance |
| **Recipient** (v2) | — | Receive/redeem issued voucher (external to portal) |

**Assumption A1:** an operator belongs to exactly one company in MVP; membership is modeled so multi-company is a later extension.

---

## 4. Two consoles

| Console | Audience | Primary jobs |
|---|---|---|
| **Company Console** | company_admin, company_operator | Onboard, KYC upload, view VA + wallet, top-up instructions, create/track voucher requests, download vouchers & invoices, manage team |
| **Admin Console** | platform_admin, platform_finance | Company/KYC review, voucher-request approval queue, deposit reconciliation, catalog & pricing, adjustments, reports/audit |

> Requirement #3/#4 ("admin portal (owner)", "our admin portal") = the **platform** admin console. Company-side approvals are optional policy (§7.3, open question Q2).

---

## 5. Domain model

| Entity | Purpose | Key fields |
|---|---|---|
| **Company** | Tenant / legal entity | legalName, gstin, pan, kycStatus, status, billingAddress, contact |
| **User** | Login identity | email, passwordHash, name, platformRole? |
| **Membership** | User ↔ Company + company role | companyId, userId, role (company_admin/operator), spendCap? |
| **Wallet** | Per-company prepaid balance | availableBalance, heldBalance (paise) |
| **LedgerEntry** | Immutable money movements | type, direction, amount, balanceAfter, refType, refId, idempotencyKey |
| **VirtualAccount** | Provider-issued VA per company | vaNumber, ifsc, providerVaId, status |
| **PaymentEvent** | Raw provider webhook (idempotency/audit) | eventId, type, payload, processedAt |
| **Brand** | Catalog + purchase rules | name, logo, min/max amount, denominations, discountPct, active |
| **PurchaseRequest** | A voucher buy request | brandId, qty, unitFaceValue, totalCost, status, approver, reason |
| **IssuedVoucher** | Actual e-code after fulfilment | codeEnc, pinEnc?, faceValue, expiry, status, assignedTo? |
| **Invoice** | GST invoice (topup/purchase) | number, taxableValue, gst, total, pdfUrl, refId |
| **AuditLog** | Who did what, when | actor, action, entity, before/after, ip |

### 5.1 Proposed Prisma additions

All money is **integer paise** (matches the existing repo). Statuses are `String` with documented values (matches existing convention).

```prisma
model Company {
  id            String   @id @default(cuid())
  legalName     String
  displayName   String?
  gstin         String?
  pan           String?
  billingAddress String?
  contactEmail  String
  contactPhone  String?
  /// pending_kyc | active | suspended | rejected
  kycStatus     String   @default("pending_kyc")
  status        String   @default("active")
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  memberships   Membership[]
  wallet        Wallet?
  virtualAcct   VirtualAccount?
  requests      PurchaseRequest[]
  invoices      Invoice[]
}

model User {
  id           String   @id @default(cuid())
  email        String   @unique
  passwordHash String
  name         String?
  /// null = company user; platform_admin | platform_finance | platform_support
  platformRole String?
  createdAt    DateTime @default(now())
  memberships  Membership[]
}

model Membership {
  id        String   @id @default(cuid())
  userId    String
  companyId String
  /// company_admin | company_operator
  role      String   @default("company_operator")
  spendCap  Int?     // paise, optional per-operator cap
  status    String   @default("active")
  createdAt DateTime @default(now())
  @@unique([userId, companyId])
  @@index([companyId])
}

model Wallet {
  id               String   @id @default(cuid())
  companyId        String   @unique
  availableBalance Int      @default(0) // paise
  heldBalance      Int      @default(0) // paise
  updatedAt        DateTime @updatedAt
  entries          LedgerEntry[]
}

model LedgerEntry {
  id             String   @id @default(cuid())
  walletId       String
  /// topup | hold | settle | release | refund | adjustment | invoice
  type           String
  /// credit | debit
  direction      String
  amount         Int
  balanceAfter   Int
  /// virtual_account | purchase_request | manual
  refType        String?
  refId          String?
  idempotencyKey String   @unique
  memo           String?
  createdAt      DateTime @default(now())
  @@index([walletId, createdAt])
}

model VirtualAccount {
  id              String   @id @default(cuid())
  companyId       String   @unique
  provider        String   // razorpay | cashfree | ...
  providerVaId    String
  vaNumber        String   @unique
  ifsc            String
  beneficiaryName String
  status          String   @default("active")
  createdAt       DateTime @default(now())
}

model PaymentEvent {
  id          String   @id @default(cuid())
  provider    String
  eventId     String   @unique
  type        String
  payload     Json
  /// received | processed | ignored | failed
  status      String   @default("received")
  processedAt DateTime?
  createdAt   DateTime @default(now())
}

model Brand {
  id            String  @id @default(cuid())
  name          String  @unique
  category      String?
  logoUrl       String?
  minAmount     Int     @default(10000)   // paise
  maxAmount     Int     @default(1000000) // paise
  denominations Int[]   @default([])      // empty = open amount
  discountPct   Int     @default(0)       // company discount off face value
  active        Boolean @default(true)
  termsNote     String?
  createdAt     DateTime @default(now())
}

model PurchaseRequest {
  id              String   @id @default(cuid())
  companyId       String
  requestedById   String
  brandId         String
  quantity        Int      @default(1)
  unitFaceValue   Int      // paise
  totalCost       Int      // paise charged to wallet
  gst             Int      @default(0)
  /// pending_approval | approved | processing | fulfilled | rejected | failed | cancelled
  status          String   @default("pending_approval")
  approverId      String?
  decidedAt       DateTime?
  rejectionReason String?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
  vouchers        IssuedVoucher[]
  @@index([companyId, status])
}

model IssuedVoucher {
  id         String   @id @default(cuid())
  requestId  String
  brandId    String
  codeEnc    String   // envelope-encrypted
  pinEnc     String?
  faceValue  Int
  expiry     String?
  /// issued | delivered | redeemed | expired | void
  status     String   @default("issued")
  assignedTo String?
  createdAt  DateTime @default(now())
  @@index([requestId])
}

model Invoice {
  id           String   @id @default(cuid())
  companyId    String
  number       String   @unique
  /// topup | purchase
  kind         String
  taxableValue Int
  gst          Int
  total        Int
  status       String   @default("issued")
  pdfUrl       String?
  refId        String?
  createdAt    DateTime @default(now())
  @@index([companyId])
}

model AuditLog {
  id        String   @id @default(cuid())
  actorId   String?
  companyId String?
  action    String
  entity    String
  entityId  String?
  before    Json?
  after     Json?
  ip        String?
  createdAt DateTime @default(now())
  @@index([entity, entityId])
}
```

---

## 6. Money & pricing rules

- **Unit:** integer paise everywhere (as in the existing code).
- **Wallet is ledger-derived.** `availableBalance`/`heldBalance` are caches; the sum of `LedgerEntry` is the source of truth and must reconcile. Never mutate balance without a ledger entry.
- **Hold semantics:**
  - `hold` → available ↓, held ↑ (on request submit)
  - `settle` → held ↓ (on successful fulfilment; debit)
  - `release` → available ↑, held ↓ (on reject/fail/cancel)
- **Cost formula (assumption A2):** `unitCost = round(unitFaceValue × (1 − discountPct/100))`; `totalCost = unitCost × quantity + gst`. GST applies to the platform service/margin per finance policy.
- **Pricing models to choose (Q3):** (a) company pays discounted face value, platform margin = spread vs aggregator cost; or (b) company pays face value, platform earns issuer commission. Default spec assumes (a).

Example: face ₹1,000, discount 5%, qty 1 → cost ₹950 + GST → debited on approval.

---

## 7. End-to-end flows

### 7.1 Company onboarding & KYC

| # | Step | Owner | Result |
|---|---|---|---|
| 1 | Register (email + password) and create company profile | company_admin | `Company` status `pending_kyc` |
| 2 | Upload KYC docs (GST cert, PAN, incorporation, cancelled cheque) | company_admin | Docs stored, queued for review |
| 3 | Platform admin reviews & verifies | platform_admin | `kycStatus = active`, VA provisioned |
| 4 | Invite operators (email invite → accept) | company_admin | `Membership` created |

### 7.2 Virtual account top-up & auto-reconciliation

```mermaid
sequenceDiagram
  participant Op as Company Operator
  participant Bank
  participant VA as Payment Provider (VA)
  participant API as VoucherX API
  participant Admin as Admin Console
  Op->>VA: View VA number + IFSC (in portal)
  Op->>Bank: NEFT/IMPS/RTGS from company account
  Bank->>VA: Credit to company's VA
  VA-->>API: Webhook `virtual_account.credited` (signed)
  API->>API: Verify signature, dedupe by eventId
  API->>API: Append LedgerEntry(topup, credit) + update Wallet
  API-->>Admin: Balance + deposit visible in real time
```

| # | Rule | Detail |
|---|---|---|
| 1 | Signature verification | Reject unsigned/invalid webhooks |
| 2 | Idempotency | Unique `eventId` in `PaymentEvent`; replay-safe |
| 3 | Unmatched deposits | Wrong/absent reference → exception queue for manual match by finance |
| 4 | Fallback | Nightly reconciliation job pulls provider statements to catch missed webhooks |
| 5 | Source of truth | Credit wallet only after verified webhook; never on client claim |

### 7.3 Voucher request → approval → issuance

```mermaid
sequenceDiagram
  participant Op as Company Operator
  participant API as VoucherX API
  participant Admin as Platform Admin
  participant Issuer as Voucher Issuer/Aggregator
  Op->>API: Select brand + amount → POST /purchase-requests
  API->>API: Validate rules, hold funds (available→held)
  API-->>Admin: Request appears in approval queue
  Admin->>API: Approve / Reject
  alt Approved
    API->>Issuer: Issue voucher(s)
    Issuer-->>API: Codes
    API->>API: Settle hold, store IssuedVoucher(enc), make GST invoice
    API-->>Op: Vouchers ready (secure download)
  else Rejected
    API->>API: Release hold, notify operator with reason
  end
```

**State machine**

| From | Event | To | Side effect |
|---|---|---|---|
| — | create | `pending_approval` | hold funds |
| `pending_approval` | approve | `processing` | call issuer |
| `processing` | success | `fulfilled` | settle hold, store codes, invoice |
| `processing` | failure | `failed` | release hold, alert admin |
| `pending_approval` | reject | `rejected` | release hold, notify |
| `pending_approval` | cancel (by operator) | `cancelled` | release hold |
| `approved/processing` | — | — | cancellation disallowed; use refund path |

### 7.4 Delivery, redemption, reporting
- Operator downloads issued codes via **secure, audited reveal** (masked by default; reveal logged).
- Redemption status syncs from issuer/aggregator (webhook or poll) → `redeemed/expired`.
- Reports: spend by brand/department, expiry alerts, unused balance.

### 7.5 Cancellation / refund / adjustment
- Reject or fulfilment failure → `release` hold automatically.
- **Wallet refunds to bank are not self-serve** (open question Q4). Finance issues `adjustment` ledger entries with a reason, fully audited.

---

## 8. Functional requirements by module

| Module | Key requirements | Priority |
|---|---|---|
| Auth & RBAC | Register/login, invites, role checks, per-operator spend caps | P0 |
| Company & KYC | Profile CRUD, doc upload, admin verification | P0 |
| Wallet & VA | Balances, ledger view, VA details, provider provisioning | P0 |
| Top-up reconciliation | Webhook ingest, idempotency, exception queue, nightly reconcile | P0 |
| Catalog | Brands + purchase rules (min/max, denominations, discount) | P0 |
| Purchase requests | Create with hold, list/detail, cancel | P0 |
| Approval console | Queue, approve/reject with reason | P0 |
| Issuance | Aggregator integration, code storage (encrypted), download | P0 |
| Invoices | GST invoice generation + PDF | P1 |
| Reports & audit | Spend/usage reports, audit log UI, ledger exports | P1 |
| Notifications | Email on approval, low balance, voucher ready, expiry | P1 |
| Team management (company) | Invite/remove operators, set caps | P1 |
| Employee distribution | Recipient upload, email delivery, redemption tracking | P2 |

---

## 9. API surface (proposed)

| Area | Endpoint | Role |
|---|---|---|
| Auth | `POST /auth/register-company` | public |
| Auth | `POST /auth/login` | public |
| Auth | `POST /auth/invite` · `POST /auth/accept-invite` | company_admin |
| Company | `GET/PATCH /company` · `POST /company/kyc` | company_admin |
| Team | `GET/POST/DELETE /company/members` | company_admin |
| Wallet | `GET /wallet` · `GET /wallet/ledger` · `GET /wallet/virtual-account` | company member |
| Catalog | `GET /brands` | company member / admin |
| Requests | `POST /purchase-requests` · `GET /purchase-requests` · `GET /purchase-requests/:id` · `POST /purchase-requests/:id/cancel` | company operator |
| Vouchers | `GET /purchase-requests/:id/vouchers` · `POST /vouchers/:id/reveal` | company member (audited) |
| Invoices | `GET /invoices` · `GET /invoices/:id/pdf` | company member |
| Webhook | `POST /webhooks/payments/:provider` | public (signed) |
| Admin – KYC | `GET /admin/companies` · `POST /admin/companies/:id/verify` | platform_admin |
| Admin – Approvals | `GET /admin/purchase-requests` · `POST /admin/purchase-requests/:id/approve` · `.../reject` | platform_admin |
| Admin – Finance | `GET /admin/reconciliation` · `POST /admin/wallet-adjustments` · `GET /admin/reports` | platform_finance |
| Admin – Audit | `GET /admin/audit-logs` | platform_admin |

---

## 10. Payment / virtual account integration design

| Concern | Approach |
|---|---|
| Provider | Razorpay or Cashfree virtual accounts (already noted in `backend/src/integrations/README.md`) |
| Provisioning | Create VA on company activation; store `providerVaId`, `vaNumber`, `ifsc` |
| Inbound webhook | Verify signature → persist `PaymentEvent` (dedupe) → post ledger credit → update wallet |
| Idempotency key | `provider:eventId` and `topup:{providerReference}` |
| Reconciliation | Nightly statement pull; auto-match by VA + amount + reference; exceptions to finance queue |
| Security | Raw body preserved for signature check; secret in env; constant-time compare |
| Failure modes | Missed webhook (caught by reconcile job), duplicate (deduped), wrong reference (exception queue) |

---

## 11. Voucher issuance integration

- Define an **issuer adapter interface**: `issueVouchers({ brandId, faceValue, quantity }) → codes[]`, `getStatus(code)`, `void(code)`.
- MVP may start with a **stub adapter** (generated codes) behind the interface; swap to a real aggregator (e.g. Gyftr / Xoxoday / Qwikcilver) without touching business logic.
- Store codes **encrypted at rest** (envelope encryption via KMS); reveal is audited and optionally one-time.

---

## 12. Security, compliance & audit

| Area | Requirement |
|---|---|
| AuthN/AuthZ | Reuse JWT/bcrypt/rate-limit/helmet from existing repo; add membership-scoped RBAC |
| Code secrecy | Encrypt voucher codes/PINs; masked UI; audited reveal |
| Money integrity | Immutable ledger; balance reconcile job; no direct balance mutation |
| Audit | Every approval, adjustment, reveal, KYC change logged with actor/IP |
| GST | GST invoices with company GSTIN; input-tax-credit friendly |
| KYC/AML | Company + beneficial-owner checks; document retention |
| **PPI regulation (India)** | Selling stored-value gift vouchers may fall under RBI PPI rules. **Legal review required** on structuring (advance/credit ledger vs PPI) — flag Q5 |
| Data protection | DPDP Act 2023: minimize PII, consent for recipient data (v2) |
| PCI | Reduced: bank-transfer funding; no card data stored |

---

## 13. Non-functional requirements

| Attribute | Target |
|---|---|
| Availability | 99.9% for API + webhook endpoint |
| Latency | p95 < 300 ms for reads; approvals < 1 s |
| Webhook durability | 100% persisted before ack; replay-safe |
| Reconcile accuracy | ≥ 99.5% auto-match; 100% eventual via exceptions |
| Observability | Structured logs (pino), metrics, alert on reconcile drift & fulfilment failures |
| Backups | Daily DB backups; point-in-time recovery |

---

## 14. Screens inventory

**Company Console:** Signup/onboarding · Company profile · KYC upload · Team · Wallet & ledger · Virtual account details · Brand catalog · New request · My requests · Voucher download · Invoices.

**Admin Console:** Companies list · KYC review · Approval queue · Request detail · Reconciliation/deposits · Adjustments · Catalog management · Reports · Audit log.

---

## 15. Relationship to the existing repo

The current code is a **C2C marketplace** (users sell/buy vouchers with escrow, 3% fee + 18% GST). This B2B portal is a **different domain**. Recommendation and reuse:

| Existing asset | Reuse in B2B | Notes |
|---|---|---|
| Express + Prisma + Postgres + Docker | ✅ | Same stack |
| Auth (JWT, bcrypt, rate-limit, helmet) | ✅ | Add memberships + platform roles |
| Brand catalog | ✅ | Extend with purchase rules (min/max, discount) |
| Money-in-paise convention | ✅ | Keep |
| C2C `Voucher`/`Order`/fee model | ⚠️ | Different pricing; **pivot vs coexist** = decision Q1 |
| `integrations/README.md` (Razorpay/Stripe stubs) | ✅ | Use Razorpay/Cashfree VA |

**Decision Q1 (recommended):** pivot the schema to B2B and archive C2C models to keep scope tight, reusing auth + brand + infra. Coexisting add a `segment` dimension and roughly doubles auth/roles complexity.

---

## 16. Phased delivery roadmap

| Phase | Scope | Acceptance | Risk |
|---|---|---|---|
| **P0 Foundations** | Company + Membership + RBAC, seed catalog | Platform/company/operator roles enforced end-to-end | Low |
| **P1 Onboarding & KYC** | Company profile, doc upload, admin verification, invites | A company can register, submit KYC, get approved; operators invited | Low |
| **P2 Wallet & VA** | VA provisioning (sandbox), webhook ingest, ledger, balances | A sandbox bank credit appears in wallet + admin console, idempotent | **High** (payments) |
| **P3 Requests & approval** | Catalog, request+hold, admin approve/reject | Operator requests → admin approves → hold settles/releases correctly | Med |
| **P4 Issuance & invoices** | Issuer adapter (stub→real), encrypted codes, GST invoices | Approved request yields downloadable codes + invoice | **High** (issuer) |
| **P5 Ops & reporting** | Reconciliation exceptions, adjustments, reports, audit UI | Finance can reconcile and audit every movement | Med |
| **P6 v2** | Employee distribution (CSV/email), redemption sync, SSO, approval policies, client API | Bulk recipients receive vouchers; redemption tracked | Med |

**Build risk-first:** prove P2 (payments/reconciliation) and P4 (issuer) early with sandboxes — they carry the most uncertainty.

---

## 17. Success metrics

- Time from signup → first funded top-up.
- Approval SLA (request → decision).
- Reconciliation auto-match rate; unresolved exceptions count.
- Issuance success rate; voucher redemption rate.
- GMV, take rate (margin), repeat-purchase rate.

---

## 18. Open questions & decisions

| # | Question | Recommended default |
|---|---|---|
| Q1 | Pivot from C2C to B2B, or coexist? | Pivot; archive C2C models |
| Q2 | Who approves — platform admin only, or company admin first? | **Platform admin** per requirement; optional company-admin pre-approval via policy |
| Q3 | Pricing model — discounted face value vs face value + commission? | Discounted face value (spread margin) |
| Q4 | Are wallet balances refundable to bank? | No self-serve; finance adjustments only |
| Q5 | PPI regulatory classification of stored value | **Legal review** before launch |
| Q6 | Issuer sourcing — aggregator vs direct brand APIs? | Aggregator adapter (abstraction in §11) |
| Q7 | Auto-approve threshold for small requests? | Configurable; off for MVP |
| Q8 | Operator scope — one company or many? | One company (MVP) |

---

## 19. Assumptions

- **A1** Operator belongs to one company (MVP).
- **A2** Cost = discounted face value + GST on service.
- **A3** India-only, INR, bank-transfer funding only.
- **A4** Platform admin owns the approval console; company admin owns its tenants.
- **A5** Voucher codes are e-codes delivered via download (email delivery is v2).
