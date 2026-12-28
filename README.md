# Trackly

Trackly is a web app for small and mid-size teams to track time, leave and estimated pay in one place. It is built and sold by [Geovannix](https://geovannix.com) and runs in production at `trackly.geovannix.com`.

What it does:

- **Time clock**: clock in, clock out, lunch and breaks, with correction requests that a manager approves.
- **Leave**: vacation, PTO, sick leave and other types, with balances and medical certificates.
- **Contracts**: each company writes its own rules (hourly or fixed pay, currency, surcharges, overtime, vacation, PTO, deductions), with version history.
- **Payroll estimate**: calculated per period from real hours, contracts, leave and adjustments; CSV export, printable payslips and a paid / not paid record per person.
- **Roles and companies**: director, manager and employee; every company's data is isolated with row-level security.
- **Notifications**: an in-app bell for approvals, rejections and payments.

Trackly estimates gross pay from the rules each company defines. It does not file taxes or replace an accountant.

## Stack

Vite, React and TypeScript in the browser; Supabase (Postgres with row-level security, Auth and Storage) as the backend; Vercel for hosting.

## Run it locally

Requirements: Node.js 20 or later and npm.

```bash
npm ci
cp .env.example .env   # then fill in the values
npm run dev            # http://localhost:8080
```

### Environment variables

Only names are listed here. Never commit real values.

| Name | Where | Required |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `.env` locally, Vercel project settings in production | yes |
| `VITE_SUPABASE_ANON_KEY` | `.env` locally, Vercel project settings in production (the public anon / publishable key, never the service role key) | yes |
| `VITE_SENTRY_DSN` | Vercel project settings (Production) | no: without it, error reporting stays off and nothing is sent |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel, Production only, server side (never `VITE_`) | no: without it, director invitations and card payments stay off |
| `STRIPE_SECRET_KEY` | Vercel, Production only, server side | no: without the four Stripe variables, card payments stay off |
| `STRIPE_WEBHOOK_SECRET` | Vercel, Production only, server side | see above |
| `STRIPE_PRICE_BASE_USD` | Vercel, Production only (the Stripe price id of the monthly base fee) | see above |
| `STRIPE_PRICE_SEAT_USD` | Vercel, Production only (the Stripe price id of the monthly per-person fee) | see above |
| `PADDLE_API_KEY` | Vercel, Production only (server API key, `pdl_sdbx_apikey_…` in sandbox) | Paddle card payments (USD) |
| `PADDLE_WEBHOOK_SECRET` | Vercel, Production only (notification destination secret) | see above |
| `PADDLE_PRICE_BASE_USD` / `PADDLE_PRICE_SEAT_USD` | Vercel, Production only (Paddle price ids, `pri_…`) | see above |
| `PADDLE_CLIENT_TOKEN` | Vercel, Production only (public client-side token, `test_…` / `live_…`) | see above |
| `PADDLE_ENV` | Vercel, Production only: `sandbox` (default) or `production` | see above |
| `CRON_SECRET` | Vercel, Production only (any long random value) | daily per-person sync for Paddle |

The backup and monitoring workflows use their own GitHub secrets; see [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Database

Schema changes live in `supabase/migrations`, one file per change, applied in order in the Supabase SQL Editor. Every migration is idempotent. Reverse scripts live in `supabase/rollbacks`.

## Checks

```bash
npx tsc --noEmit -p tsconfig.app.json   # types
npm run lint                            # ESLint
npm test                                # unit and component tests (Vitest)
npm run build                           # production build
```

The same checks run on every push and pull request to `main` (`.github/workflows/ci.yml`).

## Operations

Backups, monitoring and restore steps: [docs/OPERATIONS.md](docs/OPERATIONS.md). Roles and contract rules: [docs/PERMISSIONS_AND_CONTRACT.md](docs/PERMISSIONS_AND_CONTRACT.md).
