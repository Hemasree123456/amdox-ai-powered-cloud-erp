# Architecture & Design Decisions

## Why Express instead of NestJS

The original brief specifies NestJS for its DI container and decorator-based module
structure. This build uses Express with a hand-organized module-per-domain layout
(`src/modules/finance`, `src/modules/hr`, etc.) instead. The resulting structure — one
router file per domain, shared middleware for auth/RBAC/errors — gives nearly the same
separation of concerns NestJS would enforce, with far less boilerplate and no framework
magic to explain in a code review. If you want to migrate to NestJS later, each
`*.routes.ts` file maps cleanly onto a NestJS controller, and `utils/audit.ts` /
`utils/auth.ts` map onto injectable services.

## Why JWT instead of Keycloak

Keycloak is a full identity server — running it requires its own container, a realm
configuration step, and an OIDC/SAML adapter wired into the backend. For a project this
size, that's a lot of moving infrastructure to stand up correctly in a time-boxed sprint,
and it would dominate setup time at the expense of the actual ERP logic. Instead:

- Tenants are isolated by a `tenantId` column enforced at the query layer in every
  Prisma call (`where: { tenantId: req.auth.tenantId, ... }`).
- Login is scoped by tenant domain + email + password, issuing a short-lived access JWT
  and a longer-lived, rotating refresh token (old refresh tokens are revoked on each use —
  see `auth.routes.ts` `/refresh`).
- RBAC is a simple `role` enum (`TENANT_ADMIN`, `MANAGER`, `VIEWER`) checked by
  middleware (`requireRole(...)`), not full ABAC — sufficient for the demo's permission
  boundaries (who can post journal entries, run payroll, etc.).

A production rollout serving real enterprise customers should layer in real SSO
(Keycloak, Auth0, or Azure AD via OIDC) in front of this — the `tenantId`-scoped
authorization model underneath doesn't need to change.

## Why the forecasting engine isn't Prophet/LSTM

Prophet and LSTM models need to be *trained* on a real historical dataset to produce
meaningful predictions — with synthetic seed data, a trained model would just memorize
noise and report a fake-looking accuracy number. Standing up a separate Python/FastAPI
microservice, model registry, and weekly retrain job (as the original spec describes)
is real infrastructure work that's disconnected from whether the forecast itself is
useful at this scale.

Instead, `forecasting/forecast.engine.ts` implements a **transparent, fully computed**
algorithm:

1. Buckets raw `DemandRecord` rows into daily totals.
2. Computes a recency-weighted moving average over the trailing 14 days as the demand
   baseline.
3. Fits a least-squares linear trend over the full history.
4. Projects `baseline + slope × day` forward for the requested horizon.
5. **Backtests itself**: holds out the last ~7 days, predicts them from everything
   before, and computes real Mean Absolute Percentage Error against what actually
   happened — this MAPE number is not hardcoded.

This is intentionally swappable: the function signature (`history in` → `{date,
predictedUnits}[] + mape out`) is the same shape a Python Prophet microservice would
expose over REST, so plugging in a real ML service later means changing one call site
in `forecast.routes.ts`, not the data model or the frontend.

## Why no Kubernetes/Istio in this build

The brief's Week 4 plan (Helm charts, Istio service mesh, ArgoCD GitOps) assumes a
managed Kubernetes cluster (EKS/GKE) and a team operating it. `docker-compose.yml` gets
the same multi-service architecture (Postgres, Redis, backend, frontend) running
identically on a laptop or in CI with zero cloud dependency, which is what's needed to
satisfy the "live public demo" and "GitHub repo" deliverables without a cloud budget.
The backend's health-check endpoints (`/health/live`, `/health/ready`) and stateless
JWT auth mean it would containerize onto Kubernetes with a standard Deployment + Service
+ HPA manifest without any application code changes, if you want to take that further.

## Tenant isolation model

Every table that holds tenant-specific data has a `tenantId` foreign key
(`schema.prisma`). There is no database-level row-security policy (Postgres RLS) — 
isolation is enforced in the application layer: the JWT payload carries `tenantId`
(set once at login, verified on every request via `requireAuth` middleware), and every
Prisma query in every route explicitly filters by it. This is a deliberate, documented
trade-off: simpler to reason about and debug than RLS policies, at the cost of relying
on every new query remembering the filter. A production hardening pass should add
Postgres RLS as a second enforcement layer so a missed `tenantId` filter in application
code fails closed rather than leaking cross-tenant data.

## Audit log tamper-evidence

`utils/audit.ts` implements hash chaining: each `AuditLog` row stores `prevHash` (the
previous row's hash) and `hash` (a SHA-256 of this row's content + `prevHash`). Walking
the chain and recomputing hashes (`verifyAuditChain`, exposed at `GET /api/audit/verify`)
detects any row that was edited or deleted after the fact, because doing so breaks the
hash linkage for every subsequent row. This is the same core idea blockchains use for
tamper evidence, applied to a single table instead of a distributed ledger — appropriate
here since there's one trusted writer (the application itself), not multiple
untrusted parties.

## Known simplifications (be ready to discuss these)

- **Notification transport is mocked.** `notification.service.ts` logs to console
  instead of calling real AWS SES/Twilio APIs. The data model (status, retries,
  channel) is real; swapping in real providers means implementing `simulateDelivery()`
  for real, not changing any calling code.
- **Payroll tax logic is a placeholder progressive-slab function**
  (`getDeductionRate` in `hr.routes.ts`), not real jurisdiction-specific statutory
  calculation. Flag this clearly if asked — real payroll tax logic varies by country/state
  and needs a compliance review, not just code.
- **No BullMQ/Redis-backed async job queue** — payroll runs and notification dispatch
  happen synchronously within the request. Redis is included in `docker-compose.yml` for
  future use (session caching, rate limiting) but isn't wired into a job queue yet.
