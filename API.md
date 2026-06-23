# API Reference

Base URL (dev): `http://localhost:4000/api`
All endpoints except `/auth/register-tenant`, `/auth/login`, `/auth/refresh`, and the
`/health/*` checks require `Authorization: Bearer <accessToken>`.

## Auth

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/register-tenant` | — | Create a new tenant + its first TENANT_ADMIN user |
| POST | `/auth/login` | — | `{ tenantDomain, email, password }` → `{ accessToken, refreshToken, user, tenant }` |
| POST | `/auth/refresh` | — | `{ refreshToken }` → new `{ accessToken, refreshToken }` (rotates the refresh token) |
| GET | `/auth/me` | ✓ | Returns the authenticated user's profile |

## Finance

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/finance/accounts` | any | List chart of accounts |
| POST | `/finance/accounts` | ADMIN/MANAGER | Create a GL account |
| POST | `/finance/journal-entries` | ADMIN/MANAGER | Post a journal entry — **rejected if debits ≠ credits** |
| GET | `/finance/journal-entries` | any | List recent journal entries with lines |
| GET | `/finance/trial-balance` | any | Aggregated debit/credit per account; `balanced: boolean` |
| POST | `/finance/invoices` | any | Create an AP or AR invoice |
| GET | `/finance/invoices?type=&status=` | any | List invoices, optionally filtered |
| GET | `/finance/invoices/aging-report` | any | Outstanding balances bucketed: current / 1-30 / 31-60 / 61-90 / 90+ days |
| PATCH | `/finance/invoices/:id/status` | ADMIN/MANAGER | Transition invoice status |

## HR & Payroll

| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/hr/employees` | ADMIN/MANAGER | Create employee |
| GET | `/hr/employees` | any | List employees with manager info |
| GET | `/hr/employees/org-chart` | any | Tree-structured org chart from manager relationships |
| POST | `/hr/leave-requests` | any | Submit a leave request |
| PATCH | `/hr/leave-requests/:id` | ADMIN/MANAGER | Approve or reject |
| GET | `/hr/leave-requests` | any | List all leave requests |
| POST | `/hr/attendance/clock-in` | any | `{ employeeId }` |
| POST | `/hr/attendance/:id/clock-out` | any | Computes overtime minutes automatically |
| POST | `/hr/payroll/run` | ADMIN | `{ periodMonth, periodYear }` — batch gross-to-net calc for all active employees |
| GET | `/hr/payroll/payslips` | any | List generated payslips |

## Supply Chain

| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/supply-chain/vendors` | ADMIN/MANAGER | Create vendor |
| GET | `/supply-chain/vendors` | any | List active vendors |
| POST | `/supply-chain/inventory` | ADMIN/MANAGER | Create inventory item |
| GET | `/supply-chain/inventory` | any | List inventory with stock levels |
| POST | `/supply-chain/inventory/movement` | any | `{ itemId, unitsChange, recordDemand }` — records a stock change; **auto-creates a draft PO + queues vendor notification if resulting stock ≤ reorderPoint** |
| POST | `/supply-chain/purchase-orders` | ADMIN/MANAGER | Manually create a PO |
| GET | `/supply-chain/purchase-orders` | any | List POs with lines + vendor |
| POST | `/supply-chain/purchase-orders/:id/receive` | ADMIN/MANAGER | Marks PO received, increments stock |

## AI Forecasting

| Method | Path | Description |
|---|---|---|
| POST | `/forecasting/run` | `{ itemId, horizonDays }` — runs the forecasting engine against real `DemandRecord` history, persists and returns the result including backtested MAPE |
| GET | `/forecasting/item/:itemId/latest` | Most recent saved forecast for an item |
| GET | `/forecasting/dashboard` | All inventory items with their latest forecast attached, for the frontend chart picker |

## Projects

| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/projects` | ADMIN/MANAGER | Create project |
| GET | `/projects` | any | List projects with computed `variancePct` / `overBudgetAlert` |
| PATCH | `/projects/:id/spend` | ADMIN/MANAGER | `{ amount }` — increments actual spend |
| POST | `/projects/tasks` | ADMIN/MANAGER | Create task; validates dependency graph stays acyclic |
| PATCH | `/projects/tasks/:id/status` | any | Update task status |
| GET | `/projects/:projectId/gantt` | any | Tasks for a project, ordered by start date |
| GET | `/projects/resource-utilization` | any | Active task count per employee |

## Notifications

| Method | Path | Description |
|---|---|---|
| GET | `/notifications` | List recent notifications for the tenant |
| POST | `/notifications/send` | `{ channel, eventType, payload, userId? }` — queues + simulates dispatch with retry bookkeeping |

## Audit

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/audit` | ADMIN/MANAGER | Recent audit log entries |
| GET | `/audit/verify` | ADMIN | Walks the hash chain; `{ valid, brokenAt? }` |

## Dashboard

| Method | Path | Description |
|---|---|---|
| GET | `/dashboard/summary` | Aggregated KPIs: active employees, AP/AR totals, active projects, low-stock count, pending leave requests |

## Health

| Method | Path | Description |
|---|---|---|
| GET | `/health/live` | Liveness probe |
| GET | `/health/ready` | Readiness probe |

---

### Example: login then call an authenticated endpoint

```bash
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"tenantDomain":"acme-demo","email":"admin@acme.com","password":"Demo@1234"}'

# → { "accessToken": "...", "refreshToken": "...", "user": {...}, "tenant": {...} }

curl http://localhost:4000/api/dashboard/summary \
  -H "Authorization: Bearer <accessToken>"
```
