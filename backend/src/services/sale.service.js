import crypto from "crypto";
import { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);
const DEFAULT_TAX_RATE_PERCENT = "5";
const DEFAULT_CASHIER_MAX_DISCOUNT_PERCENT = "10";
const DEFAULT_TIMEZONE = "Asia/Kolkata";
const TX_OPTIONS = { maxWait: 5000, timeout: 15000 };

const SALE_INCLUDE = {
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true
    }
  },
  customer: {
    select: {
      id: true,
      name: true,
      phone: true,
      email: true
    }
  },
  items: {
    include: {
      product: {
        select: {
          id: true,
          name: true,
          sku: true,
          barcode: true,
          categoryId: true
        }
      }
    }
  }
};

/**
 * Creates an Error instance annotated with an HTTP status code.
 * @param {string} message - Human-readable error message.
 * @param {number} statusCode - HTTP status code.
 * @returns {Error} Annotated error instance.
 */
function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

/**
 * Reads a bounded non-negative percentage from environment configuration as a Prisma.Decimal.
 * @param {string | undefined} rawValue - Raw environment variable string.
 * @param {string} fallback - Default percentage string.
 * @param {string} envName - Variable name for error reporting.
 * @returns {Prisma.Decimal} Validated percentage between 0 and 100.
 */
function readPercentEnv(rawValue, fallback, envName) {
  const value = rawValue !== undefined && rawValue.trim() !== "" ? rawValue.trim() : fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    throw createHttpError(`Invalid server configuration for ${envName}`, 500);
  }
  return new Prisma.Decimal(value);
}

/**
 * Returns server-enforced POS pricing settings (tax rate and cashier discount cap).
 * @returns {{ taxRatePercent: number, cashierMaxDiscountPercent: number, storeTimezone: string }}
 */
export function getSalesConfig() {
  const taxRatePercent = readPercentEnv(
    process.env.TAX_RATE_PERCENT,
    DEFAULT_TAX_RATE_PERCENT,
    "TAX_RATE_PERCENT"
  );
  const cashierMaxDiscountPercent = readPercentEnv(
    process.env.CASHIER_MAX_DISCOUNT_PERCENT,
    DEFAULT_CASHIER_MAX_DISCOUNT_PERCENT,
    "CASHIER_MAX_DISCOUNT_PERCENT"
  );
  const storeTimezone = process.env.STORE_TIMEZONE?.trim() || DEFAULT_TIMEZONE;

  return {
    taxRatePercent: taxRatePercent.toNumber(),
    cashierMaxDiscountPercent: cashierMaxDiscountPercent.toNumber(),
    storeTimezone
  };
}

/**
 * Formats a Date as YYYY-MM-DD in the configured store timezone.
 * @param {Date} date - JavaScript Date instance.
 * @param {string} timeZone - IANA timezone identifier.
 * @returns {string} ISO date string in the store timezone.
 */
function formatLocalDate(date, timeZone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

/**
 * Adds a whole number of calendar days to an ISO YYYY-MM-DD date string.
 * @param {string} isoDate - Date string in YYYY-MM-DD format.
 * @param {number} days - Number of days to add.
 * @returns {string} Resulting YYYY-MM-DD string.
 */
function addIsoDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Computes the timezone offset in milliseconds for an instant in an IANA timezone.
 * @param {Date} utcDate - Instant in UTC.
 * @param {string} timeZone - IANA timezone identifier.
 * @returns {number} Offset in milliseconds (local - UTC).
 */
function getTimezoneOffsetMs(utcDate, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(utcDate);

  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value);
    }
  }

  const localAsUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    map.hour,
    map.minute,
    map.second
  );
  return localAsUtc - Math.floor(utcDate.getTime() / 1000) * 1000;
}

/**
 * Converts the start of a local calendar day (00:00:00.000 in `timeZone`) into a UTC Date.
 * Uses two-pass adjustment to stay exact across DST transitions.
 * @param {string} isoDate - Local date string in YYYY-MM-DD format.
 * @param {string} timeZone - IANA timezone identifier.
 * @returns {Date} Exact UTC Date representing 00:00:00.000 in `timeZone`.
 */
function zonedStartOfDayToUtc(isoDate, timeZone) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const wallUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const pass1 = new Date(wallUtcMs - getTimezoneOffsetMs(new Date(wallUtcMs), timeZone));
  return new Date(wallUtcMs - getTimezoneOffsetMs(pass1, timeZone));
}

/**
 * Merges duplicate product IDs in a cart and sorts deterministically by productId ascending
 * so database row locks are always acquired in a consistent order (preventing deadlocks).
 * @param {{ productId: number, quantity: number }[]} items - Raw cart line items.
 * @returns {{ productId: number, quantity: number }[]} Merged and sorted line items.
 */
function mergeAndSortCartItems(items) {
  const map = new Map();
  for (const item of items) {
    map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity);
  }
  return Array.from(map.entries())
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => a.productId - b.productId);
}

/**
 * Creates a completed POS sale inside an atomic database transaction:
 * - Uses authoritative DB sellPrice and server-side TAX_RATE_PERCENT (ignores any client pricing/tax)
 * - Enforces CASHIER_MAX_DISCOUNT_PERCENT for CASHIER role
 * - Locks and decrements product stock in ascending productId order to prevent deadlocks and overselling
 * - Generates a deterministic collision-free invoiceNumber from the sale primary key
 * @param {{ paymentMethod: "CASH" | "CARD" | "UPI", customerId?: number | null, discount?: number, items: { productId: number, quantity: number }[] }} input
 * @param {number} userId - Authenticated user's ID.
 * @param {"ADMIN" | "CASHIER"} userRole - Authenticated user's role.
 * @returns {Promise<object>} Created sale with items, customer, and cashier details.
 */
export async function createSale(input, userId, userRole) {
  const mergedItems = mergeAndSortCartItems(input.items);
  const productIds = mergedItems.map((i) => i.productId);
  const discount = new Prisma.Decimal(input.discount ?? 0).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP
  );

  const taxRatePercent = readPercentEnv(
    process.env.TAX_RATE_PERCENT,
    DEFAULT_TAX_RATE_PERCENT,
    "TAX_RATE_PERCENT"
  );
  const cashierMaxDiscountPercent = readPercentEnv(
    process.env.CASHIER_MAX_DISCOUNT_PERCENT,
    DEFAULT_CASHIER_MAX_DISCOUNT_PERCENT,
    "CASHIER_MAX_DISCOUNT_PERCENT"
  );
  const storeTimezone = process.env.STORE_TIMEZONE?.trim() || DEFAULT_TIMEZONE;

  return prisma.$transaction(async (tx) => {
    if (input.customerId) {
      const customer = await tx.customer.findFirst({
        where: { id: input.customerId, isActive: true },
        select: { id: true }
      });
      if (!customer) {
        throw createHttpError("Active customer not found", 404);
      }
    }

    // Lock product rows in ascending ID order before checking stock & prices to avoid deadlocks.
    const lockedProducts = await tx.$queryRaw(Prisma.sql`
      SELECT id, name, "sellPrice", stock, "isActive"
      FROM products
      WHERE id IN (${Prisma.join(productIds)})
      ORDER BY id ASC
      FOR UPDATE
    `);

    const productMap = new Map(lockedProducts.map((p) => [Number(p.id), p]));

    let subtotal = ZERO;
    const saleItemsData = [];

    for (const item of mergedItems) {
      const product = productMap.get(item.productId);
      if (!product || !product.isActive) {
        throw createHttpError(
          `Product #${item.productId} not found or inactive`,
          404
        );
      }

      if (Number(product.stock) < item.quantity) {
        throw createHttpError(
          `Insufficient stock for "${product.name}". Available: ${product.stock}, requested: ${item.quantity}`,
          400
        );
      }

      const unitPrice = new Prisma.Decimal(product.sellPrice);
      subtotal = subtotal.plus(unitPrice.mul(item.quantity));

      saleItemsData.push({
        productId: Number(product.id),
        quantity: item.quantity,
        unitPrice
      });
    }

    subtotal = subtotal.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (discount.gt(subtotal)) {
      throw createHttpError("Discount cannot exceed sale subtotal", 400);
    }

    if (userRole === "CASHIER") {
      const maxCashierDiscount = subtotal
        .mul(cashierMaxDiscountPercent)
        .div(HUNDRED)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      if (discount.gt(maxCashierDiscount)) {
        throw createHttpError(
          `Cashiers can apply at most ${cashierMaxDiscountPercent.toString()}% discount (max ${maxCashierDiscount.toFixed(2)})`,
          403
        );
      }
    }

    const taxableAmount = subtotal.minus(discount);
    const tax = taxableAmount
      .mul(taxRatePercent)
      .div(HUNDRED)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const total = taxableAmount
      .plus(tax)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    // Atomic bulk stock decrement in a single round-trip (rows already locked in ascending ID order).
    const values = Prisma.join(
      mergedItems.map((i) => Prisma.sql`(${i.productId}::int, ${i.quantity}::int)`)
    );
    const decremented = await tx.$queryRaw(Prisma.sql`
      UPDATE products AS p
      SET stock = p.stock - v.qty,
          "updatedAt" = NOW()
      FROM (VALUES ${values}) AS v(id, qty)
      WHERE p.id = v.id
        AND p."isActive" = true
        AND p.stock >= v.qty
      RETURNING p.id
    `);

    if (decremented.length !== mergedItems.length) {
      throw createHttpError(
        "Insufficient stock for one or more items due to concurrent checkout",
        409
      );
    }

    const ymd = formatLocalDate(new Date(), storeTimezone).replace(/-/g, "");
    const tempInvoice = `TMP-${crypto.randomUUID()}`;

    const created = await tx.sale.create({
      data: {
        invoiceNumber: tempInvoice,
        status: "COMPLETED",
        subtotal,
        discount,
        tax,
        total,
        paymentMethod: input.paymentMethod,
        userId,
        customerId: input.customerId ?? null,
        items: {
          create: saleItemsData
        }
      },
      select: { id: true }
    });

    const invoiceNumber = `INV-${ymd}-${String(created.id).padStart(6, "0")}`;

    return tx.sale.update({
      where: { id: created.id },
      data: { invoiceNumber },
      include: SALE_INCLUDE
    });
  }, TX_OPTIONS);
}

/**
 * Lists sales with store-timezone date filtering, pagination, and aggregate totals.
 * @param {{ status?: string, paymentMethod?: string, search?: string, startDate?: string, endDate?: string, page?: number, limit?: number }} [filters]
 * @returns {Promise<{ sales: object[], pagination: object, summary: object }>}
 */
export async function getSales({
  status,
  paymentMethod,
  search = "",
  startDate,
  endDate,
  page = 1,
  limit = 20
} = {}) {
  const storeTimezone = process.env.STORE_TIMEZONE?.trim() || DEFAULT_TIMEZONE;

  const createdAtFilter =
    startDate || endDate
      ? {
          ...(startDate
            ? { gte: zonedStartOfDayToUtc(startDate, storeTimezone) }
            : {}),
          ...(endDate
            ? { lt: zonedStartOfDayToUtc(addIsoDays(endDate, 1), storeTimezone) }
            : {})
        }
      : undefined;

  const where = {
    ...(status ? { status } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
    ...(search
      ? {
          OR: [
            { invoiceNumber: { contains: search, mode: "insensitive" } },
            { customer: { name: { contains: search, mode: "insensitive" } } },
            { user: { name: { contains: search, mode: "insensitive" } } }
          ]
        }
      : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {})
  };

  const skip = (page - 1) * limit;

  const [sales, totalCount, aggregate] = await Promise.all([
    prisma.sale.findMany({
      where,
      include: SALE_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit
    }),
    prisma.sale.count({ where }),
    prisma.sale.aggregate({
      where: { ...where, status: "COMPLETED" },
      _sum: { total: true, discount: true, tax: true },
      _count: { id: true }
    })
  ]);

  return {
    sales,
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / limit))
    },
    summary: {
      completedCount: aggregate._count.id,
      completedRevenue: new Prisma.Decimal(aggregate._sum.total ?? 0)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        .toNumber(),
      totalDiscount: new Prisma.Decimal(aggregate._sum.discount ?? 0)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        .toNumber(),
      totalTax: new Prisma.Decimal(aggregate._sum.tax ?? 0)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        .toNumber()
    }
  };
}

/**
 * Retrieves a single sale receipt by ID.
 * @param {number} id - Sale primary key.
 * @returns {Promise<object>} Sale receipt with items and customer/user details.
 */
export async function getSaleById(id) {
  const sale = await prisma.sale.findUnique({
    where: { id },
    include: SALE_INCLUDE
  });

  if (!sale) {
    throw createHttpError("Sale not found", 404);
  }

  return sale;
}

/**
 * Transitions a COMPLETED sale to CANCELLED or REFUNDED in a race-safe atomic update
 * and restores product stock in ascending productId order to prevent deadlocks.
 * @param {number} id - Sale primary key.
 * @param {"CANCELLED" | "REFUNDED"} status - Target status.
 * @returns {Promise<object>} Updated sale record.
 */
export async function updateSaleStatus(id, status) {
  return prisma.$transaction(async (tx) => {
    // Atomic compare-and-set: only one concurrent caller can transition from COMPLETED.
    const transitioned = await tx.sale.updateMany({
      where: {
        id,
        status: "COMPLETED"
      },
      data: { status }
    });

    if (transitioned.count === 0) {
      const existing = await tx.sale.findUnique({
        where: { id },
        select: { id: true, status: true }
      });

      if (!existing) {
        throw createHttpError("Sale not found", 404);
      }

      throw createHttpError(
        `Cannot change status of a ${existing.status} sale`,
        400
      );
    }

    const sale = await tx.sale.findUnique({
      where: { id },
      include: SALE_INCLUDE
    });

    if (sale.items.length > 0) {
      const sortedItems = mergeAndSortCartItems(sale.items);
      const sortedIds = sortedItems.map((i) => i.productId);

      // Lock product rows in ascending ID order before bulk restoring stock.
      await tx.$queryRaw(Prisma.sql`
        SELECT id FROM products WHERE id IN (${Prisma.join(sortedIds)}) ORDER BY id ASC FOR UPDATE
      `);

      const values = Prisma.join(
        sortedItems.map((i) => Prisma.sql`(${i.productId}::int, ${i.quantity}::int)`)
      );
      await tx.$queryRaw(Prisma.sql`
        UPDATE products AS p
        SET stock = p.stock + v.qty,
            "updatedAt" = NOW()
        FROM (VALUES ${values}) AS v(id, qty)
        WHERE p.id = v.id
      `);
    }

    return sale;
  }, TX_OPTIONS);
}
