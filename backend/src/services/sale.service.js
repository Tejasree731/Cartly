import crypto from "crypto";
import prisma from "../config/prisma.js";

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

function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function generateInvoiceNumber() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `INV-${y}${m}${d}-${rand}`;
}

/**
 * Normalizes and merges duplicate product IDs in a checkout cart.
 * @param {{ productId: number, quantity: number }[]} items
 * @returns {{ productId: number, quantity: number }[]}
 */
function mergeCartItems(items) {
  const map = new Map();
  for (const item of items) {
    map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity);
  }
  return Array.from(map.entries()).map(([productId, quantity]) => ({
    productId,
    quantity
  }));
}

/**
 * Creates a completed POS sale inside a database transaction:
 * - Uses authoritative DB sellPrice (never trusts client prices)
 * - Verifies products/customers are active and stock is sufficient
 * - Decrements product stock atomically
 * @param {object} input
 * @param {number} userId
 */
export async function createSale(input, userId) {
  const mergedItems = mergeCartItems(input.items);
  const productIds = mergedItems.map((i) => i.productId);
  const discount = roundMoney(input.discount ?? 0);
  const taxRate = input.taxRate ?? 0;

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

    const products = await tx.product.findMany({
      where: {
        id: { in: productIds },
        isActive: true
      }
    });

    const productMap = new Map(products.map((p) => [p.id, p]));

    let subtotal = 0;
    const saleItemsData = [];

    for (const item of mergedItems) {
      const product = productMap.get(item.productId);
      if (!product) {
        throw createHttpError(`Product #${item.productId} not found or inactive`, 404);
      }

      if (product.stock < item.quantity) {
        throw createHttpError(
          `Insufficient stock for "${product.name}". Available: ${product.stock}, requested: ${item.quantity}`,
          400
        );
      }

      const unitPrice = Number(product.sellPrice);
      subtotal += unitPrice * item.quantity;

      saleItemsData.push({
        productId: product.id,
        quantity: item.quantity,
        unitPrice
      });
    }

    subtotal = roundMoney(subtotal);

    if (discount > subtotal) {
      throw createHttpError("Discount cannot exceed sale subtotal", 400);
    }

    const taxableAmount = roundMoney(subtotal - discount);
    const tax = input.tax !== undefined
      ? roundMoney(input.tax)
      : roundMoney((taxableAmount * taxRate) / 100);
    const total = roundMoney(taxableAmount + tax);

    // Atomic conditional stock decrement per product to prevent overselling
    for (const item of mergedItems) {
      const updated = await tx.product.updateMany({
        where: {
          id: item.productId,
          isActive: true,
          stock: { gte: item.quantity }
        },
        data: {
          stock: { decrement: item.quantity }
        }
      });

      if (updated.count === 0) {
        const product = productMap.get(item.productId);
        throw createHttpError(
          `Insufficient stock for "${product?.name ?? item.productId}" due to concurrent checkout`,
          409
        );
      }
    }

    return tx.sale.create({
      data: {
        invoiceNumber: generateInvoiceNumber(),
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
      include: SALE_INCLUDE
    });
  });
}

/**
 * Lists sales with filtering, pagination, and aggregate totals.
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
    ...(startDate || endDate
      ? {
          createdAt: {
            ...(startDate ? { gte: new Date(`${startDate}T00:00:00.000Z`) } : {}),
            ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {})
          }
        }
      : {})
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
      completedRevenue: Number(aggregate._sum.total ?? 0),
      totalDiscount: Number(aggregate._sum.discount ?? 0),
      totalTax: Number(aggregate._sum.tax ?? 0)
    }
  };
}

/**
 * Retrieves a single sale receipt by ID.
 * @param {number} id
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
 * Transitions a COMPLETED sale to CANCELLED or REFUNDED and restores product stock atomically.
 * @param {number} id
 * @param {"CANCELLED" | "REFUNDED"} status
 */
export async function updateSaleStatus(id, status) {
  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id },
      include: { items: true }
    });

    if (!sale) {
      throw createHttpError("Sale not found", 404);
    }

    if (sale.status !== "COMPLETED") {
      throw createHttpError(
        `Cannot change status of a ${sale.status} sale`,
        400
      );
    }

    for (const item of sale.items) {
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } }
      });
    }

    return tx.sale.update({
      where: { id },
      data: { status },
      include: SALE_INCLUDE
    });
  });
}

