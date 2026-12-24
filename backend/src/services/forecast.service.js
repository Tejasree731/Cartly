import { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";

const HISTORY_DAYS = 365;   // history sent to the model
const MA_DAYS = 30;         // fallback moving-average window
const FORECAST_DAYS = 7;
const HORIZON_DAYS = 14;    // CatBoost forecast horizon (weather forecast limit is 16 days)
const MAX_LOOKAHEAD = 90;   // how far we extrapolate when searching for a stock-out date
const ML_TIMEOUT_MS = 90_000;

// Read lazily: server.js calls dotenv.config() after the ESM imports are evaluated.
const cfg = () => ({
  mlUrl: process.env.ML_SERVICE_URL || "http://localhost:8000",
  mlKey: process.env.ML_API_KEY || "",
  timezone: process.env.STORE_TIMEZONE || "Asia/Kolkata",
  store: {
    latitude: Number(process.env.STORE_LAT || 17.385),
    longitude: Number(process.env.STORE_LON || 78.4867),
    timezone: process.env.STORE_TIMEZONE || "Asia/Kolkata",
    country: process.env.STORE_COUNTRY || "IN",
    subdivision: process.env.STORE_SUBDIVISION || "TG",
  },
});

// ---------------------------------------------------------------- date helpers
/** YYYY-MM-DD of `date` in the store's timezone. */
function localDate(date, timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- data access
/** Units sold per product per local day, completed sales only, up to and including `asOf`. */
async function fetchDailySales(startDate, asOf, timeZone) {
  const rows = await prisma.$queryRaw(Prisma.sql`
    SELECT si."productId" AS "productId",
           to_char(d.day, 'YYYY-MM-DD') AS "date",
           SUM(si.quantity)::int AS "quantity"
    FROM sale_items si
    JOIN sales s ON s.id = si."saleId"
    CROSS JOIN LATERAL (
      SELECT ((s."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date AS day
    ) d
    WHERE s.status = 'COMPLETED'
      AND d.day BETWEEN ${startDate}::date AND ${asOf}::date
    GROUP BY si."productId", d.day
    ORDER BY d.day
  `);
  return rows.map((r) => ({
    productId: Number(r.productId),
    date: r.date,
    quantity: Number(r.quantity),
  }));
}

// ---------------------------------------------------------------- ML service
async function callMlService(payload) {
  const { mlUrl, mlKey } = cfg();
  const res = await fetch(`${mlUrl}/forecast`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(mlKey && { "x-api-key": mlKey }) },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(ML_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`ML service responded ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json();
}

// ---------------------------------------------------------------- inventory math
/** Demand over the first `days` days; beyond the forecast array we extrapolate its last-week mean. */
function demandOver(daily, days) {
  const tail = daily.slice(-7);
  const tailMean = tail.length ? tail.reduce((a, b) => a + b, 0) / tail.length : 0;
  let total = 0;
  for (let i = 0; i < days; i++) total += i < daily.length ? daily[i] : tailMean;
  return total;
}

/** First day (1-based) on which cumulative demand eats all stock above safety stock. */
function daysUntilStockout(daily, stock, safetyStock) {
  const usable = stock - safetyStock;
  if (usable <= 0) return 0;
  const tail = daily.slice(-7);
  const tailMean = tail.length ? tail.reduce((a, b) => a + b, 0) / tail.length : 0;
  let cum = 0;
  for (let i = 0; i < MAX_LOOKAHEAD; i++) {
    cum += i < daily.length ? daily[i] : tailMean;
    if (cum >= usable) return i + 1;
  }
  return null; // lasts beyond the lookahead window
}

function buildRow(product, daily, method, totalSold30, forecastStart, today) {
  const stock = product.stock;
  const safetyStock = product.minStock;
  const leadTime = product.leadTimeDays;

  const next7 = demandOver(daily, FORECAST_DAYS);
  const reorderPoint = Math.ceil(demandOver(daily, leadTime)) + safetyStock;
  const targetStock = Math.ceil(demandOver(daily, leadTime + FORECAST_DAYS)) + safetyStock;
  const suggestedOrderQuantity = Math.max(0, targetStock - stock);

  const stockoutIn = daysUntilStockout(daily, stock, safetyStock);
  let reorderDate = null;
  if (stockoutIn !== null) {
    // Order must be placed `leadTime` days before stock hits safety level; never in the past.
    const candidate = addDays(forecastStart, stockoutIn - leadTime - 1);
    reorderDate = candidate < today ? today : candidate;
  }

  return {
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    currentStock: stock,
    totalSoldLast30Days: totalSold30,
    averageDailyDemand: Number((next7 / FORECAST_DAYS).toFixed(2)),
    forecastNext7Days: Math.ceil(next7),
    reorderPoint,
    suggestedOrderQuantity,
    reorderDate,
    daysUntilStockout: stockoutIn,
    stockStatus: stock <= reorderPoint ? "REORDER" : "SUFFICIENT",
    forecastMethod: method,
    dailyForecast: daily,
  };
}

// ---------------------------------------------------------------- public API
export async function getDemandForecast({ includeDaily = false } = {}) {
  const { timezone, store } = cfg();
  const now = new Date();
  const today = localDate(now, timezone);
  const asOf = addDays(today, -1);                 // last complete day
  const forecastStart = today;
  const startDate = addDays(asOf, -(HISTORY_DAYS - 1));

  const [products, history] = await Promise.all([
    prisma.product.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    fetchDailySales(startDate, asOf, timezone),
  ]);

  // Units sold in the last MA_DAYS complete days, per product (moving-average inputs + reporting)
  const maStart = addDays(asOf, -(MA_DAYS - 1));
  const sold30 = new Map();
  for (const r of history) {
    if (r.date >= maStart) sold30.set(r.productId, (sold30.get(r.productId) ?? 0) + r.quantity);
  }

  // ---- try CatBoost
  let ml = null;
  let warning = null;
  if (history.length > 0) {
    try {
      ml = await callMlService({
        asOf,
        horizon: HORIZON_DAYS,
        store,
        products: products.map((p) => ({
          productId: p.id,
          categoryId: p.categoryId,
          sellPrice: Number(p.sellPrice),
        })),
        history,
      });
    } catch (err) {
      warning = `CatBoost unavailable, used moving average: ${err.message}`;
      console.error("[forecast]", warning);
    }
  }
  const mlByProduct = new Map((ml?.forecasts ?? []).map((f) => [f.productId, f.daily.map((d) => d.quantity)]));

  const data = products.map((product) => {
    const totalSold = sold30.get(product.id) ?? 0;
    const catboostDaily = mlByProduct.get(product.id);

    let row;
    if (catboostDaily) {
      row = buildRow(product, catboostDaily, "CATBOOST", totalSold, forecastStart, today);
    } else if (totalSold > 0) {
      // Moving-average fallback: flat daily demand = average of the last 30 days
      const flat = Array(HORIZON_DAYS).fill(totalSold / MA_DAYS);
      row = buildRow(product, flat, "MOVING_AVERAGE", totalSold, forecastStart, today);
    } else {
      row = {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        currentStock: product.stock,
        totalSoldLast30Days: 0,
        averageDailyDemand: 0,
        forecastNext7Days: 0,
        reorderPoint: product.minStock,
        suggestedOrderQuantity: null,
        reorderDate: null,
        daysUntilStockout: null,
        stockStatus: "INSUFFICIENT_HISTORY",
        forecastMethod: null,
        dailyForecast: [],
      };
    }

    if (!includeDaily) delete row.dailyForecast;
    else row.dailyForecast = row.dailyForecast.map((q, i) => ({ date: addDays(forecastStart, i), quantity: q }));
    return row;
  });

  return {
    meta: {
      method: ml ? "CATBOOST" : "MOVING_AVERAGE",
      generatedAt: now.toISOString(),
      forecastFrom: forecastStart,
      horizonDays: HORIZON_DAYS,
      model: ml?.model ?? null,
      warning,
    },
    data,
  };
}
