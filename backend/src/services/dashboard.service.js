import { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import {
  addIsoDays,
  buildStoreDateRangeFilter,
  formatLocalDate,
  getStoreTimezone,
  zonedStartOfDayToUtc
} from "../utils/timezone.js";

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);

/**
 * Rounds a Prisma.Decimal or numeric value to 2 decimal places as a Number for JSON responses.
 * @param {Prisma.Decimal | number | string | null | undefined} value
 * @returns {number}
 */
function toMoneyNumber(value) {
  return new Prisma.Decimal(value ?? 0)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Computes profit margin percentage: (profit / revenue) * 100 rounded to 2 decimal places.
 * @param {Prisma.Decimal | number | string} profit
 * @param {Prisma.Decimal | number | string} revenue
 * @returns {number}
 */
function computeMarginPercent(profit, revenue) {
  const rev = new Prisma.Decimal(revenue ?? 0);
  if (rev.lte(ZERO)) {
    return 0;
  }
  return new Prisma.Decimal(profit ?? 0)
    .div(rev)
    .mul(HUNDRED)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Computes store dashboard KPIs (including cost/profit/margin from SaleItem snapshots),
 * store-timezone daily trends, payment breakdown, top products, category sales,
 * low-stock & out-of-stock lists, and recent sales.
 * @param {{ days?: number }} [options]
 * @returns {Promise<object>}
 */
export async function getDashboardSummary({ days = 14 } = {}) {
  const timeZone = getStoreTimezone();
  const today = formatLocalDate(new Date(), timeZone);
  const trendStart = addIsoDays(today, -(days - 1));

  const todayStartUtc = zonedStartOfDayToUtc(today, timeZone);
  const tomorrowStartUtc = zonedStartOfDayToUtc(addIsoDays(today, 1), timeZone);
  const trendStartUtc = zonedStartOfDayToUtc(trendStart, timeZone);

  const [
    totalProducts,
    totalCategories,
    totalSuppliers,
    totalCustomers,
    stockStatsRows,
    lowStockProducts,
    outOfStockProducts,
    overallSalesAgg,
    overallCostRows,
    todaySalesAgg,
    todayCostRows,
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
        COALESCE(SUM(stock * "buyPrice"), 0)::numeric(14,2) AS "inventoryCostValue",
        COALESCE(SUM(stock * "sellPrice"), 0)::numeric(14,2) AS "inventoryRetailValue"
      FROM products
      WHERE "isActive" = true
    `),
    prisma.$queryRaw(Prisma.sql`
      SELECT
        p.id,
        p.name,
        p.sku,
        p.stock,
        p."minStock",
        p."leadTimeDays",
        c.name AS "categoryName",
        s.name AS "supplierName"
      FROM products p
      LEFT JOIN categories c ON c.id = p."categoryId"
      LEFT JOIN suppliers s ON s.id = p."supplierId"
      WHERE p."isActive" = true
        AND p.stock > 0
        AND p.stock <= p."minStock"
      ORDER BY p.stock ASC, p.name ASC
      LIMIT 10
    `),
    prisma.$queryRaw(Prisma.sql`
      SELECT
        p.id,
        p.name,
        p.sku,
        p.stock,
        p."minStock",
        p."leadTimeDays",
        c.name AS "categoryName",
        s.name AS "supplierName"
      FROM products p
      LEFT JOIN categories c ON c.id = p."categoryId"
      LEFT JOIN suppliers s ON s.id = p."supplierId"
      WHERE p."isActive" = true
        AND p.stock = 0
      ORDER BY p.name ASC
      LIMIT 10
    `),
    prisma.sale.aggregate({
      where: { status: "COMPLETED" },
      _sum: { subtotal: true, discount: true, tax: true, total: true },
      _count: { id: true }
    }),
    prisma.$queryRaw(Prisma.sql`
      SELECT COALESCE(SUM(si.quantity * si."costPrice"), 0)::numeric(14,2) AS "totalCost"
      FROM sale_items si
      JOIN sales s ON s.id = si."saleId"
      WHERE s.status = 'COMPLETED'
    `),
    prisma.sale.aggregate({
      where: {
        status: "COMPLETED",
        createdAt: { gte: todayStartUtc, lt: tomorrowStartUtc }
      },
      _sum: { subtotal: true, discount: true, tax: true, total: true },
      _count: { id: true }
    }),
    prisma.$queryRaw(Prisma.sql`
      SELECT COALESCE(SUM(si.quantity * si."costPrice"), 0)::numeric(14,2) AS "totalCost"
      FROM sale_items si
      JOIN sales s ON s.id = si."saleId"
      WHERE s.status = 'COMPLETED'
        AND s."createdAt" >= ${todayStartUtc}
        AND s."createdAt" < ${tomorrowStartUtc}
    `),
    prisma.$queryRaw(Prisma.sql`
      WITH daily_sales AS (
        SELECT
          to_char(((s."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "date",
          COUNT(s.id)::int AS "orders",
          COALESCE(SUM(s.total), 0)::numeric(14,2) AS "revenue",
          COALESCE(SUM(s.subtotal - s.discount), 0)::numeric(14,2) AS "netRevenue"
        FROM sales s
        WHERE s.status = 'COMPLETED'
          AND s."createdAt" >= ${trendStartUtc}
          AND s."createdAt" < ${tomorrowStartUtc}
        GROUP BY 1
      ),
      daily_cost AS (
        SELECT
          to_char(((s."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "date",
          COALESCE(SUM(si.quantity * si."costPrice"), 0)::numeric(14,2) AS "cost"
        FROM sale_items si
        JOIN sales s ON s.id = si."saleId"
        WHERE s.status = 'COMPLETED'
          AND s."createdAt" >= ${trendStartUtc}
          AND s."createdAt" < ${tomorrowStartUtc}
        GROUP BY 1
      )
      SELECT
        ds."date",
        ds."orders",
        ds."revenue",
        ds."netRevenue",
        COALESCE(dc."cost", 0)::numeric(14,2) AS "cost"
      FROM daily_sales ds
      LEFT JOIN daily_cost dc ON dc."date" = ds."date"
      ORDER BY ds."date" ASC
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
        COALESCE(SUM(si."lineTotal"), 0)::numeric(14,2) AS "revenue",
        COALESCE(SUM(si.quantity * si."costPrice"), 0)::numeric(14,2) AS "cost"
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
        COALESCE(SUM(si."lineTotal"), 0)::numeric(14,2) AS "revenue",
        COALESCE(SUM(si.quantity * si."costPrice"), 0)::numeric(14,2) AS "cost"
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

  const totalRevenueDec = new Prisma.Decimal(overallSalesAgg._sum.total ?? 0);
  const totalNetRevenueDec = new Prisma.Decimal(overallSalesAgg._sum.subtotal ?? 0).minus(
    new Prisma.Decimal(overallSalesAgg._sum.discount ?? 0)
  );
  const totalCostDec = new Prisma.Decimal(overallCostRows[0]?.totalCost ?? 0);
  const grossProfitDec = totalNetRevenueDec.minus(totalCostDec);

  const todayRevenueDec = new Prisma.Decimal(todaySalesAgg._sum.total ?? 0);
  const todayNetRevenueDec = new Prisma.Decimal(todaySalesAgg._sum.subtotal ?? 0).minus(
    new Prisma.Decimal(todaySalesAgg._sum.discount ?? 0)
  );
  const todayCostDec = new Prisma.Decimal(todayCostRows[0]?.totalCost ?? 0);
  const todayProfitDec = todayNetRevenueDec.minus(todayCostDec);

  const totalSales = overallSalesAgg._count.id;
  const averageOrderValue =
    totalSales > 0 ? totalRevenueDec.div(totalSales) : ZERO;

  // Fill missing days in trend array so charts have continuous dates in store timezone
  const trendMap = new Map(dailyTrendRows.map((r) => [r.date, r]));
  const dailyTrend = [];
  for (let i = 0; i < days; i++) {
    const date = addIsoDays(trendStart, i);
    const hit = trendMap.get(date);
    const netRev = new Prisma.Decimal(hit?.netRevenue ?? 0);
    const cost = new Prisma.Decimal(hit?.cost ?? 0);
    const profit = netRev.minus(cost);

    dailyTrend.push({
      date,
      orders: hit ? Number(hit.orders) : 0,
      revenue: toMoneyNumber(hit?.revenue ?? 0),
      cost: toMoneyNumber(cost),
      profit: toMoneyNumber(profit)
    });
  }

  return {
    storeTimezone: timeZone,
    kpis: {
      totalRevenue: toMoneyNumber(totalRevenueDec),
      todayRevenue: toMoneyNumber(todayRevenueDec),
      totalCost: toMoneyNumber(totalCostDec),
      grossProfit: toMoneyNumber(grossProfitDec),
      profitMarginPercent: computeMarginPercent(grossProfitDec, totalNetRevenueDec),
      todayCost: toMoneyNumber(todayCostDec),
      todayProfit: toMoneyNumber(todayProfitDec),
      todayMarginPercent: computeMarginPercent(todayProfitDec, todayNetRevenueDec),
      totalSales,
      todaySales: todaySalesAgg._count.id,
      averageOrderValue: toMoneyNumber(averageOrderValue),
      totalProducts,
      totalCategories,
      totalSuppliers,
      totalCustomers,
      lowStockCount: Number(stockStats.lowStockCount),
      outOfStockCount: Number(stockStats.outOfStockCount),
      inventoryCostValue: toMoneyNumber(stockStats.inventoryCostValue),
      inventoryRetailValue: toMoneyNumber(stockStats.inventoryRetailValue)
    },
    dailyTrend,
    paymentBreakdown: paymentRows.map((r) => ({
      method: r.paymentMethod,
      count: r._count.id,
      revenue: toMoneyNumber(r._sum.total ?? 0)
    })),
    topProducts: topProductRows.map((r) => {
      const rev = new Prisma.Decimal(r.revenue ?? 0);
      const cost = new Prisma.Decimal(r.cost ?? 0);
      const profit = rev.minus(cost);
      return {
        productId: Number(r.productId),
        name: r.name,
        sku: r.sku,
        unitsSold: Number(r.unitsSold),
        revenue: toMoneyNumber(rev),
        cost: toMoneyNumber(cost),
        profit: toMoneyNumber(profit),
        marginPercent: computeMarginPercent(profit, rev)
      };
    }),
    categorySales: categorySalesRows.map((r) => {
      const rev = new Prisma.Decimal(r.revenue ?? 0);
      const cost = new Prisma.Decimal(r.cost ?? 0);
      const profit = rev.minus(cost);
      return {
        category: r.category,
        unitsSold: Number(r.unitsSold),
        revenue: toMoneyNumber(rev),
        cost: toMoneyNumber(cost),
        profit: toMoneyNumber(profit),
        marginPercent: computeMarginPercent(profit, rev)
      };
    }),
    lowStockProducts: lowStockProducts.map((p) => ({
      id: Number(p.id),
      name: p.name,
      sku: p.sku,
      stock: Number(p.stock),
      minStock: Number(p.minStock),
      leadTimeDays: Number(p.leadTimeDays),
      category: p.categoryName ?? null,
      supplier: p.supplierName ?? null
    })),
    outOfStockProducts: outOfStockProducts.map((p) => ({
      id: Number(p.id),
      name: p.name,
      sku: p.sku,
      stock: Number(p.stock),
      minStock: Number(p.minStock),
      leadTimeDays: Number(p.leadTimeDays),
      category: p.categoryName ?? null,
      supplier: p.supplierName ?? null
    })),
    recentSales
  };
}

/**
 * Generates a paginated sales & profit report filtered in the store timezone.
 * @param {{ startDate?: string, endDate?: string, status?: string, paymentMethod?: string, page?: number, limit?: number }} [filters]
 * @returns {Promise<{ summary: object, pagination: object, rows: object[] }>}
 */
export async function getSalesReport({
  startDate,
  endDate,
  status,
  paymentMethod,
  page = 1,
  limit = 20
} = {}) {
  const timeZone = getStoreTimezone();
  const createdAtFilter = buildStoreDateRangeFilter(startDate, endDate, timeZone);

  const where = {
    ...(status ? { status } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {})
  };

  const completedWhere = {
    ...where,
    status: "COMPLETED"
  };

  const skip = (page - 1) * limit;

  const [sales, totalCount, completedAgg, completedCostRows] = await Promise.all([
    prisma.sale.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: limit,
      include: {
        user: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true } },
        items: {
          select: {
            quantity: true,
            costPrice: true,
            lineTotal: true
          }
        }
      }
    }),
    prisma.sale.count({ where }),
    prisma.sale.aggregate({
      where: completedWhere,
      _sum: { subtotal: true, discount: true, tax: true, total: true },
      _count: { id: true }
    }),
    prisma.$queryRaw(Prisma.sql`
      SELECT COALESCE(SUM(si.quantity * si."costPrice"), 0)::numeric(14,2) AS "totalCost"
      FROM sale_items si
      JOIN sales s ON s.id = si."saleId"
      WHERE s.status = 'COMPLETED'
        ${paymentMethod ? Prisma.sql`AND s."paymentMethod"::text = ${paymentMethod}` : Prisma.empty}
        ${createdAtFilter?.gte ? Prisma.sql`AND s."createdAt" >= ${createdAtFilter.gte}` : Prisma.empty}
        ${createdAtFilter?.lt ? Prisma.sql`AND s."createdAt" < ${createdAtFilter.lt}` : Prisma.empty}
    `)
  ]);

  const rows = sales.map((sale) => {
    let itemCost = ZERO;
    for (const item of sale.items) {
      itemCost = itemCost.plus(new Prisma.Decimal(item.costPrice).mul(item.quantity));
    }
    const netRevenue = new Prisma.Decimal(sale.subtotal).minus(new Prisma.Decimal(sale.discount));
    const profit = netRevenue.minus(itemCost);

    return {
      id: sale.id,
      invoiceNumber: sale.invoiceNumber,
      status: sale.status,
      paymentMethod: sale.paymentMethod,
      createdAt: sale.createdAt,
      cashier: sale.user?.name ?? null,
      customer: sale.customer?.name ?? "Walk-in Customer",
      itemCount: sale.items.length,
      subtotal: toMoneyNumber(sale.subtotal),
      discount: toMoneyNumber(sale.discount),
      tax: toMoneyNumber(sale.tax),
      total: toMoneyNumber(sale.total),
      cost: toMoneyNumber(itemCost),
      grossProfit: toMoneyNumber(profit),
      profitMarginPercent: computeMarginPercent(profit, netRevenue)
    };
  });

  const sumSubtotal = new Prisma.Decimal(completedAgg._sum.subtotal ?? 0);
  const sumDiscount = new Prisma.Decimal(completedAgg._sum.discount ?? 0);
  const sumTax = new Prisma.Decimal(completedAgg._sum.tax ?? 0);
  const sumTotal = new Prisma.Decimal(completedAgg._sum.total ?? 0);
  const sumNetRevenue = sumSubtotal.minus(sumDiscount);
  const sumCost = new Prisma.Decimal(completedCostRows[0]?.totalCost ?? 0);
  const sumProfit = sumNetRevenue.minus(sumCost);

  return {
    summary: {
      storeTimezone: timeZone,
      completedCount: completedAgg._count.id,
      subtotal: toMoneyNumber(sumSubtotal),
      discount: toMoneyNumber(sumDiscount),
      tax: toMoneyNumber(sumTax),
      revenue: toMoneyNumber(sumTotal),
      cost: toMoneyNumber(sumCost),
      grossProfit: toMoneyNumber(sumProfit),
      profitMarginPercent: computeMarginPercent(sumProfit, sumNetRevenue)
    },
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / limit))
    },
    rows
  };
}

/**
 * Generates a paginated inventory valuation and stock-health report.
 * @param {{ status?: "ALL" | "LOW_STOCK" | "OUT_OF_STOCK" | "HEALTHY", categoryId?: number, search?: string, page?: number, limit?: number }} [filters]
 * @returns {Promise<{ summary: object, pagination: object, rows: object[] }>}
 */
export async function getInventoryReport({
  status = "ALL",
  categoryId,
  search = "",
  page = 1,
  limit = 20
} = {}) {
  let statusFilterIds = null;
  if (status === "LOW_STOCK") {
    const ids = await prisma.$queryRaw(Prisma.sql`
      SELECT id FROM products
      WHERE "isActive" = true AND stock > 0 AND stock <= "minStock"
    `);
    statusFilterIds = ids.map((r) => Number(r.id));
  } else if (status === "HEALTHY") {
    const ids = await prisma.$queryRaw(Prisma.sql`
      SELECT id FROM products
      WHERE "isActive" = true AND stock > "minStock"
    `);
    statusFilterIds = ids.map((r) => Number(r.id));
  }

  const baseWhere = {
    isActive: true,
    ...(categoryId ? { categoryId } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { sku: { contains: search, mode: "insensitive" } },
            { barcode: { contains: search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const where = {
    ...baseWhere,
    ...(status === "OUT_OF_STOCK" ? { stock: 0 } : {}),
    ...(statusFilterIds !== null ? { id: { in: statusFilterIds } } : {})
  };

  const skip = (page - 1) * limit;

  const [products, totalCount, summaryRows] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        category: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } }
      },
      orderBy: [{ stock: "asc" }, { name: "asc" }],
      skip,
      take: limit
    }),
    prisma.product.count({ where }),
    prisma.$queryRaw(Prisma.sql`
      SELECT
        COUNT(*)::int AS "totalProducts",
        COUNT(*) FILTER (WHERE stock > 0 AND stock <= "minStock")::int AS "lowStockCount",
        COUNT(*) FILTER (WHERE stock = 0)::int AS "outOfStockCount",
        COALESCE(SUM(stock), 0)::int AS "totalUnits",
        COALESCE(SUM(stock * "buyPrice"), 0)::numeric(14,2) AS "inventoryCostValue",
        COALESCE(SUM(stock * "sellPrice"), 0)::numeric(14,2) AS "inventoryRetailValue"
      FROM products
      WHERE "isActive" = true
        ${categoryId ? Prisma.sql`AND "categoryId" = ${categoryId}` : Prisma.empty}
    `)
  ]);

  const rows = products.map((p) => {
    const buy = new Prisma.Decimal(p.buyPrice);
    const sell = new Prisma.Decimal(p.sellPrice);
    const costValue = buy.mul(p.stock);
    const retailValue = sell.mul(p.stock);
    const stockStatus =
      p.stock === 0 ? "OUT_OF_STOCK" : p.stock <= p.minStock ? "LOW_STOCK" : "HEALTHY";

    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      category: p.category?.name ?? null,
      supplier: p.supplier?.name ?? null,
      buyPrice: toMoneyNumber(buy),
      sellPrice: toMoneyNumber(sell),
      unitMarginPercent: computeMarginPercent(sell.minus(buy), sell),
      stock: p.stock,
      minStock: p.minStock,
      leadTimeDays: p.leadTimeDays,
      stockStatus,
      costValue: toMoneyNumber(costValue),
      retailValue: toMoneyNumber(retailValue)
    };
  });

  const stats = summaryRows[0] ?? {
    totalProducts: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    totalUnits: 0,
    inventoryCostValue: 0,
    inventoryRetailValue: 0
  };
  const invCost = new Prisma.Decimal(stats.inventoryCostValue ?? 0);
  const invRetail = new Prisma.Decimal(stats.inventoryRetailValue ?? 0);

  return {
    summary: {
      totalProducts: Number(stats.totalProducts),
      lowStockCount: Number(stats.lowStockCount),
      outOfStockCount: Number(stats.outOfStockCount),
      totalUnits: Number(stats.totalUnits),
      inventoryCostValue: toMoneyNumber(invCost),
      inventoryRetailValue: toMoneyNumber(invRetail),
      potentialProfit: toMoneyNumber(invRetail.minus(invCost))
    },
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / limit))
    },
    rows
  };
}
