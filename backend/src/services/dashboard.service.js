import { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";

function localDate(date, timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Computes store dashboard KPIs, trends, payment breakdown, top products, and recent sales.
 * @param {{ days?: number }} [options]
 */
export async function getDashboardSummary({ days = 14 } = {}) {
  const timeZone = process.env.STORE_TIMEZONE || "Asia/Kolkata";
  const today = localDate(new Date(), timeZone);
  const trendStart = addDays(today, -(days - 1));

  const [
    totalProducts,
    totalCategories,
    totalSuppliers,
    totalCustomers,
    stockStatsRows,
    overallSalesAgg,
    todaySalesRows,
    dailyTrendRows,
    paymentRows,
    topProductRows,
    categorySalesRows,
    recentSales
  ] = await Promise.all([
    prisma.product.count({ where: { isActive: true } }),
    prisma.category.count({ where: { isActive: true } }),
    prisma.supplier.count({ where: { isActive: true } }),
    prisma.customer.count({ where: { isActive: true } }),
    prisma.$queryRaw(Prisma.sql`
      SELECT
        COUNT(*) FILTER (WHERE stock <= "minStock")::int AS "lowStockCount",
        COUNT(*) FILTER (WHERE stock = 0)::int AS "outOfStockCount",
        COALESCE(SUM(stock * "buyPrice"), 0)::float AS "inventoryCostValue",
        COALESCE(SUM(stock * "sellPrice"), 0)::float AS "inventoryRetailValue"
      FROM products
      WHERE "isActive" = true
    `),
    prisma.sale.aggregate({
      where: { status: "COMPLETED" },
      _sum: { total: true },
      _count: { id: true }
    }),
    prisma.$queryRaw(Prisma.sql`
      SELECT
        COUNT(*)::int AS "count",
        COALESCE(SUM(total), 0)::float AS "revenue"
      FROM sales
      WHERE status = 'COMPLETED'
        AND (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date = ${today}::date
    `),
    prisma.$queryRaw(Prisma.sql`
      SELECT
        to_char(d.day, 'YYYY-MM-DD') AS "date",
        COUNT(s.id)::int AS "orders",
        COALESCE(SUM(s.total), 0)::float AS "revenue"
      FROM sales s
      CROSS JOIN LATERAL (
        SELECT ((s."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date AS day
      ) d
      WHERE s.status = 'COMPLETED'
        AND d.day BETWEEN ${trendStart}::date AND ${today}::date
      GROUP BY d.day
      ORDER BY d.day ASC
    `),
    prisma.sale.groupBy({
      by: ["paymentMethod"],
      where: { status: "COMPLETED" },
      _count: { id: true },
      _sum: { total: true }
    }),
    prisma.$queryRaw(Prisma.sql`
      SELECT
        p.id AS "productId",
        p.name AS "name",
        p.sku AS "sku",
        COALESCE(SUM(si.quantity), 0)::int AS "unitsSold",
        COALESCE(SUM(si.quantity * si."unitPrice"), 0)::float AS "revenue"
      FROM sale_items si
      JOIN sales s ON s.id = si."saleId"
      JOIN products p ON p.id = si."productId"
      WHERE s.status = 'COMPLETED'
      GROUP BY p.id, p.name, p.sku
      ORDER BY "revenue" DESC
      LIMIT 6
    `),
    prisma.$queryRaw(Prisma.sql`
      SELECT
        COALESCE(c.name, 'Uncategorized') AS "category",
        COALESCE(SUM(si.quantity), 0)::int AS "unitsSold",
        COALESCE(SUM(si.quantity * si."unitPrice"), 0)::float AS "revenue"
      FROM sale_items si
      JOIN sales s ON s.id = si."saleId"
      JOIN products p ON p.id = si."productId"
      LEFT JOIN categories c ON c.id = p."categoryId"
      WHERE s.status = 'COMPLETED'
      GROUP BY c.name
      ORDER BY "revenue" DESC
      LIMIT 6
    `),
    prisma.sale.findMany({
      take: 6,
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        _count: { select: { items: true } }
      }
    })
  ]);

  const stockStats = stockStatsRows[0] ?? {
    lowStockCount: 0,
    outOfStockCount: 0,
    inventoryCostValue: 0,
    inventoryRetailValue: 0
  };
  const todayStats = todaySalesRows[0] ?? { count: 0, revenue: 0 };

  const totalRevenue = Number(overallSalesAgg._sum.total ?? 0);
  const totalSales = overallSalesAgg._count.id;
  const averageOrderValue = totalSales > 0 ? totalRevenue / totalSales : 0;

  // Fill missing days in trend array so charts have continuous dates
  const trendMap = new Map(dailyTrendRows.map((r) => [r.date, r]));
  const dailyTrend = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(trendStart, i);
    const hit = trendMap.get(date);
    dailyTrend.push({
      date,
      orders: hit ? Number(hit.orders) : 0,
      revenue: hit ? Number(Number(hit.revenue).toFixed(2)) : 0
    });
  }

  return {
    kpis: {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      todayRevenue: Number(Number(todayStats.revenue).toFixed(2)),
      totalSales,
      todaySales: Number(todayStats.count),
      averageOrderValue: Number(averageOrderValue.toFixed(2)),
      totalProducts,
      totalCategories,
      totalSuppliers,
      totalCustomers,
      lowStockCount: Number(stockStats.lowStockCount),
      outOfStockCount: Number(stockStats.outOfStockCount),
      inventoryCostValue: Number(Number(stockStats.inventoryCostValue).toFixed(2)),
      inventoryRetailValue: Number(Number(stockStats.inventoryRetailValue).toFixed(2))
    },
    dailyTrend,
    paymentBreakdown: paymentRows.map((r) => ({
      method: r.paymentMethod,
      count: r._count.id,
      revenue: Number(Number(r._sum.total ?? 0).toFixed(2))
    })),
    topProducts: topProductRows.map((r) => ({
      productId: Number(r.productId),
      name: r.name,
      sku: r.sku,
      unitsSold: Number(r.unitsSold),
      revenue: Number(Number(r.revenue).toFixed(2))
    })),
    categorySales: categorySalesRows.map((r) => ({
      category: r.category,
      unitsSold: Number(r.unitsSold),
      revenue: Number(Number(r.revenue).toFixed(2))
    })),
    recentSales
  };
}
