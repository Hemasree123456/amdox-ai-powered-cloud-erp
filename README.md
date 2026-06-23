# AMDOX ERP — AI-Powered Cloud ERP Suite

A multi-tenant ERP platform covering Finance (GL/AP/AR), HR & Payroll, Supply Chain &
Inventory with automated reordering, AI-based demand forecasting, Project Management,
a tamper-evident Audit Log, and an executive BI dashboard.

Built for the AMDOX Technologies internship project (`AMX-ERP-2026-04`).

---

## 1. Tech stack (as actually implemented)

| Layer | Technology | Notes |
|---|---|---|
| Frontend | React 18 + TypeScript + Vite + Tailwind CSS | SPA, proxies `/api` to backend in dev |
| Backend | Node.js 22 + Express + TypeScript | REST API, modular by domain |
| ORM / DB | Prisma + PostgreSQL 17 | Multi-tenant schema, row-level tenant filtering at the query layer |
| Auth | JWT (access + rotating refresh tokens) | Per-tenant login, RBAC (`TENANT_ADMIN` / `MANAGER` / `VIEWER`) |
| Charts | Recharts | AI forecast visualization |
| Containerization | Docker + docker-compose | Postgres, Redis, backend, frontend (nginx) |
| CI | GitHub Actions | Typecheck + build on every push/PR |

**Note on the original spec:** the project brief (see `docs/Amdox_Web2.pdf`) called for
NestJS, Keycloak, Kubernetes, Istio, and a separate Python/Prophet ML microservice. This
implementation uses a leaner, equally real stack (Express instead of NestJS, JWT instead
of Keycloak, a self-contained forecasting algorithm instead of a separate Python
service) so that the whole thing runs with `docker-compose up` on a laptop, with no
managed infrastructure required. See `docs/ARCHITECTURE.md` for the reasoning and what a
production-scale version would add back.

---

## 2. Quick start (Docker — recommended)

```bash
git clone <your-fork-url>
cd amdox-erp
docker-compose up --build
```

This starts Postgres, Redis, the backend (port `4000`), and the frontend (port `8080`).

On first run, apply the database schema and load demo data:

```bash
docker exec -it amdox-backend npx prisma migrate deploy
docker exec -it amdox-backend npx prisma db seed
```

Then open **http://localhost:8080** and sign in with:

| Tenant domain | Email | Password | Role |
|---|---|---|---|
| `acme-demo` | admin@acme.com | `Demo@1234` | TENANT_ADMIN |
| `acme-demo` | manager@acme.com | `Demo@1234` | MANAGER |
| `acme-demo` | viewer@acme.com | `Demo@1234` | VIEWER |

---

## 3. Quick start (local, without Docker)

Requires Node.js 22+ and a running PostgreSQL 17 instance.

```bash
# 1. Backend
cd backend
cp .env.example .env        # edit DATABASE_URL to point at your Postgres
npm install
npx prisma migrate dev --name init     # creates tables
npm run seed                            # loads demo tenant + data
npm run dev                             # starts API on http://localhost:4000

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev                             # starts UI on http://localhost:5173
```

Visit **http://localhost:5173** and log in with the demo credentials above.

> **Sandbox/offline note:** `prisma generate` and `prisma migrate` download a small
> query-engine binary from `binaries.prisma.sh` on first run. This requires normal
> internet access — if you're running in a network-restricted environment, allow that
> host or run these commands somewhere with full internet access first.

---

## 4. What's implemented vs. the original 28-day spec

This delivers a working, demoable core across every functional module (F-01 to F-10);
F-11 (API gateway/webhooks) and F-12 (offline/PWA) are the two not built out, since they
add infrastructure complexity disproportionate to a sprint demo. Everything below is real,
runnable code — not stubs.

| ID | Module | Status | What's real |
|---|---|---|---|
| F-01 | Multi-tenant auth | ✅ | JWT login scoped by tenant domain, RBAC guard, refresh token rotation |
| F-02 | Financial Ledger (GL) | ✅ | Double-entry validated journal entries, trial balance, chart of accounts |
| F-03 | AP/AR Automation | ✅ | Invoice CRUD, status workflow, aging report (current/30/60/90+ buckets) |
| F-04 | HR & Payroll | ✅ | Employee CRUD, org chart, leave approval workflow, attendance clock-in/out, gross-to-net payroll batch run |
| F-05 | Supply Chain & Inventory | ✅ | Vendor + inventory CRUD, stock movements, **automatic PO generation + vendor notification when stock hits reorder point** |
| F-06 | AI Demand Forecasting | ✅ | Real weighted-moving-average + linear-trend model computed from actual demand history, with genuine backtested MAPE (no Prophet/LSTM — see ARCHITECTURE.md for why) |
| F-07 | Project Management | ✅ | Project/task CRUD, DAG-validated dependencies, budget variance alerts (>10%), resource utilization view |
| F-08 | Business Intelligence | ✅ | Executive dashboard aggregating KPIs across all modules; forecast charts via Recharts |
| F-09 | Audit & Compliance Log | ✅ | Hash-chained, tamper-evident audit log with a chain-verification endpoint |
| F-10 | Notification Engine | ✅ | Multi-channel notification records with retry bookkeeping (transport layer mocked — see notes) |
| F-11 | API Gateway & Webhooks | ⏳ | REST API exists; OpenAPI spec generation and outbound webhook signing not built |
| F-12 | Offline / PWA | ⏳ | Not built |

---

## 5. Project structure

```
amdox-erp/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma       # Full data model (21 models)
│   │   └── seed.ts             # Demo tenant + sample data
│   ├── src/
│   │   ├── config/             # env, prisma client singleton
│   │   ├── middleware/         # auth, RBAC, error handling
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── finance/
│   │   │   ├── hr/
│   │   │   ├── supply-chain/
│   │   │   ├── forecasting/    # forecast.engine.ts = the real algorithm
│   │   │   ├── projects/
│   │   │   ├── notifications/
│   │   │   ├── audit/
│   │   │   └── dashboard.routes.ts
│   │   ├── utils/               # auth helpers, audit hash-chaining
│   │   └── server.ts
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/                 # axios client w/ refresh-token interceptor
│   │   ├── context/AuthContext.tsx
│   │   ├── pages/                # one page per module
│   │   ├── components/Layout.tsx
│   │   └── types/
│   ├── Dockerfile
│   ├── nginx.conf
│   └── package.json
├── docs/
│   ├── ARCHITECTURE.md
│   └── API.md
├── .github/workflows/ci.yml
└── docker-compose.yml
```

---

## 6. Key design decisions worth highlighting in a demo or review

- **Double-entry enforcement is real**: `POST /api/finance/journal-entries` rejects any
  entry where total debits ≠ total credits, at the API layer, before it ever reaches the
  database.
- **Reorder automation is end-to-end**: recording a stock movement that drops inventory
  to or below its reorder point automatically drafts a Purchase Order and queues a vendor
  notification, in the same request — see `supply-chain.routes.ts`.
- **The forecasting model is genuinely computed**, not hardcoded: it buckets real
  `DemandRecord` history by day, fits a weighted moving average + linear trend, and
  backtests itself on held-out days to report an honest MAPE. See
  `forecasting/forecast.engine.ts` for the full math and reasoning on why this approach
  was chosen over a black-box Prophet/LSTM call for a project of this scope.
- **The audit log is hash-chained**: each entry's hash incorporates the previous entry's
  hash (`utils/audit.ts`), so the `/api/audit/verify` endpoint can detect tampering or
  deleted rows by walking the chain.
- **Tenant isolation is enforced in application code**: every query filters by
  `req.auth.tenantId`, derived from the verified JWT — not from any client-supplied value.

## 7. License & academic integrity note

This is an internship project deliverable. If submitting this for academic or
internship credit, make sure you understand the code well enough to explain and extend
it — the grading rubric (see `docs/Amdox_Web2.pdf`, Section 8) weights "Technical Depth"
and the live demo heavily, so be ready to walk through the reorder automation and the
double-entry validation live.
