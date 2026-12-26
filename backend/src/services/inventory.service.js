import prisma from "../config/prisma.js";
import { buildStoreDateRangeFilter, getStoreTimezone } from "../utils/timezone.js";

const MOVEMENT_INCLUDE = {
  product: {
    select: {
      id: true,
      name: true,
      sku: true,
      barcode: true,
      stock: true
    }
  },
  sale: {
    select: {
      id: true,
      invoiceNumber: true,
      status: true
    }
  },
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true
    }
  }
};

/**
 * Records a single stock movement inside an active Prisma transaction.
 * @param {import("@prisma/client").Prisma.TransactionClient} tx - Active transaction client.
 * @param {{ type: "SALE" | "RETURN" | "PURCHASE" | "ADJUSTMENT", quantity: number, stockBefore: number, stockAfter: number, note?: string | null, productId: number, saleId?: number | null, userId: number }} entry
 * @returns {Promise<object>} Created StockMovement row.
 */
export function recordStockMovement(tx, entry) {
  return tx.stockMovement.create({
    data: {
      type: entry.type,
      quantity: entry.quantity,
      stockBefore: entry.stockBefore,
      stockAfter: entry.stockAfter,
      note: entry.note ? entry.note.slice(0, 255) : null,
      productId: entry.productId,
      saleId: entry.saleId ?? null,
      userId: entry.userId
    }
  });
}

/**
 * Bulk-inserts multiple stock movement entries inside an active Prisma transaction.
 * @param {import("@prisma/client").Prisma.TransactionClient} tx - Active transaction client.
 * @param {{ type: "SALE" | "RETURN" | "PURCHASE" | "ADJUSTMENT", quantity: number, stockBefore: number, stockAfter: number, note?: string | null, productId: number, saleId?: number | null, userId: number }[]} entries
 */
export async function recordStockMovements(tx, entries) {
  if (!entries.length) {
    return;
  }

  await tx.stockMovement.createMany({
    data: entries.map((entry) => ({
      type: entry.type,
      quantity: entry.quantity,
      stockBefore: entry.stockBefore,
      stockAfter: entry.stockAfter,
      note: entry.note ? entry.note.slice(0, 255) : null,
      productId: entry.productId,
      saleId: entry.saleId ?? null,
      userId: entry.userId
    }))
  });
}

/**
 * Lists inventory ledger movements with optional product, type, and store-timezone date filters.
 * @param {{ productId?: number, type?: "SALE" | "RETURN" | "PURCHASE" | "ADJUSTMENT", startDate?: string, endDate?: string, page?: number, limit?: number }} [filters]
 * @returns {Promise<{ movements: object[], pagination: object }>}
 */
export async function getStockMovements({
  productId,
  type,
  startDate,
  endDate,
  page = 1,
  limit = 20
} = {}) {
  const createdAtFilter = buildStoreDateRangeFilter(
    startDate,
    endDate,
    getStoreTimezone()
  );

  const where = {
    ...(productId ? { productId } : {}),
    ...(type ? { type } : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {})
  };

  const skip = (page - 1) * limit;

  const [movements, totalCount] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      include: MOVEMENT_INCLUDE,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: limit
    }),
    prisma.stockMovement.count({ where })
  ]);

  return {
    movements,
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / limit))
    }
  };
}
