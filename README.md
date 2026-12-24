# Cartly — Smart Retail Inventory, POS & CatBoost Demand Forecasting

Full-stack retail management system built with:

- **`backend/`** — Node.js (ESM), Express 5, Prisma 6 (PostgreSQL / Neon), Zod 4, JWT + Google OAuth 2.0
- **`ml-service/`** — Python FastAPI + CatBoost (`Tweedie` loss) 14-day demand forecasting with Indian seasons, holidays, festivals, and Open-Meteo weather
- **`frontend/`** — React 18, Vite 6, Tailwind CSS 4, Recharts, Lucide React

## What Was Added / Upgraded

### Backend (`backend/`)
- Added `"type": "module"` and Prisma scripts (`db:generate`, `db:migrate`, `db:push`, `db:seed`) to [package.json](backend/package.json).
- Added global JSON error handler ([error.middleware.js](backend/src/middleware/error.middleware.js)) wired in [app.js](backend/src/app.js).
- Added transactional **Sales / POS Billing** module:
  - `POST /api/sales` — Computes totals server-side from DB `sellPrice`, atomically checks & decrements stock, issues unique `INV-YYYYMMDD-XXXXXX` invoices.
  - `GET /api/sales` — Filterable by `status`, `paymentMethod`, `search`, date range, and pagination.
  - `GET /api/sales/:id` — Full invoice receipt.
  - `PATCH /api/sales/:id/status` (ADMIN) — Marks `COMPLETED` sale as `CANCELLED` or `REFUNDED` and atomically restores product stock.
- Added **Stock Adjustment / Restock** endpoint `PATCH /api/products/:id/stock` (ADMIN) supporting `ADD`, `SUBTRACT`, and `SET`.
- Optimized `lowStock` filtering in [product.service.js](backend/src/services/product.service.js) to query directly in PostgreSQL instead of filtering all rows in memory.
- Added **Dashboard Analytics** endpoint `GET /api/dashboard/summary?days=14` for KPIs, revenue trends, payment breakdown, top products, category revenue, and recent transactions.
- Updated Google OAuth callback ([auth.controller.js](backend/src/controllers/auth.controller.js)) to redirect back to `${CLIENT_URL}/auth/callback?token=...` (while keeping JSON support with `?format=json`).
- Updated `/api/health` to report both PostgreSQL and CatBoost ML service connectivity.
- Added missing `Customer` migration ([20261223000000_update_customers/migration.sql](backend/prisma/migrations/20261223000000_update_customers/migration.sql)).
- Added idempotent database seed ([seed.js](backend/prisma/seed.js)) with admin/cashier accounts, 6 categories, 4 suppliers, 18 products, 6 customers, and 120 days of realistic seasonal sales history.

### ML Service (`ml-service/`)
- Strengthened request cache fingerprinting in [main.py](ml-service/app/main.py) to include per-product metadata, per-row sales history, and `extraFestivals`.
- Updated [weather.py](ml-service/app/weather.py) to resolve `today` in the store's timezone instead of host local date.

### Frontend (`frontend/`)
- Complete responsive React + Vite + Tailwind CSS app with Role-Based Access Control (`ADMIN` vs `CASHIER`):
  - **Login / Register / Google OAuth callback** (with seeded demo credential quick-fillers)
  - **Dashboard** — KPIs, 7/14/30d revenue area chart, payment method donut, top products bar chart, category revenue, recent invoices
  - **POS Checkout** — Search/category product grid, live stock indicators, interactive cart, customer selector, discount & GST tax, UPI/Card/Cash selector, printable receipt modal
  - **Sales History** — Search, filters, pagination, receipt preview, Admin cancel/refund with stock restore
  - **Products & Stock** — Inventory CRUD, low-stock filter, dedicated Stock Adjustment modal
  - **Customers** — Searchable CRUD directory with order counts
  - **AI Demand Forecast** (ADMIN) — CatBoost / Moving-Average status, holdout MAE/WAPE metrics, top feature importances chart, urgency filters, 14-day daily demand forecast modal chart, one-click quick restock
  - **Categories & Suppliers** (ADMIN) — Full CRUD
  - **Staff & Roles** (ADMIN) — Role promotion/demotion and account activation toggles

## Quick Start

### 1. Backend
```bash
cd backend
cp .env.example .env       # configure DATABASE_URL, DIRECT_URL, JWT_SECRET
npm install
npx prisma generate
npx prisma migrate deploy  # or: npx prisma db push
npm run db:seed
npm run dev                # http://localhost:5000
```

Demo accounts created by `npm run db:seed`:
- **Admin:** `admin@cartly.local` / `admin123`
- **Cashier:** `cashier@cartly.local` / `cashier123`

### 2. ML Service (optional — backend falls back to 30-day moving average if offline)
```bash
cd ml-service
python -m venv .venv
.venv\Scripts\activate      # Windows (or source .venv/bin/activate)
pip install -r requirements.txt
cp .env.example .env       # ensure ML_API_KEY matches backend/.env
uvicorn app.main:app --port 8000
```

### 3. Frontend
```bash
cd frontend
npm install
npm run dev                # http://localhost:5173 (proxies /api to :5000)
```

