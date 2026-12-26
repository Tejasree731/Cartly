import { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import { recordStockMovement } from "./inventory.service.js";

const TX_OPTIONS = { maxWait: 5000, timeout: 15000 };

const PRODUCT_INCLUDE = {
  category: {
    select: {
      id: true,
      name: true
    }
  },
  supplier: {
    select: {
      id: true,
      name: true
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
 * Enriches a product record with computed low-stock status.
 * @param {object} product - Prisma product record.
 * @returns {object} Product with `isLowStock` boolean indicator.
 */
function formatProduct(product) {
  return {
    ...product,
    isLowStock: product.stock <= product.minStock
  };
}

/**
 * Normalizes product text fields before database persistence.
 * @param {object} data - Validated product input.
 * @returns {object} Normalized Prisma input data.
 */
function normalizeProductData(data) {
  return {
    ...data,
    ...(data.name !== undefined ? { name: data.name.trim() } : {}),
    ...(data.sku !== undefined ? { sku: data.sku.trim() } : {}),
    ...(data.barcode !== undefined
      ? { barcode: data.barcode ? data.barcode.trim() : null }
      : {}),
    ...(data.description !== undefined
      ? { description: data.description ? data.description.trim() : null }
      : {})
  };
}

/**
 * Verifies that a referenced category exists and is active.
 * @param {number} categoryId - Category ID to validate.
 */
async function ensureActiveCategory(categoryId) {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, isActive: true },
    select: { id: true }
  });

  if (!category) {
    throw createHttpError("Active category not found", 404);
  }
}

/**
 * Verifies that a referenced supplier exists and is active when provided.
 * @param {number | null | undefined} supplierId - Optional supplier ID to validate.
 */
async function ensureActiveSupplier(supplierId) {
  if (supplierId === undefined || supplierId === null) {
    return;
  }

  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, isActive: true },
    select: { id: true }
  });

  if (!supplier) {
    throw createHttpError("Active supplier not found", 404);
  }
}

/**
 * Enforces case-insensitive uniqueness on SKU and barcode.
 * @param {{ sku?: string, barcode?: string | null }} normalized - Normalized product fields.
 * @param {number} [excludeId] - Product ID to exclude during updates.
 */
async function ensureUniqueProductIdentifiers(normalized, excludeId) {
  if (normalized.sku !== undefined) {
    const duplicateSku = await prisma.product.findFirst({
      where: {
        ...(excludeId ? { id: { not: excludeId } } : {}),
        sku: {
          equals: normalized.sku,
          mode: "insensitive"
        }
      },
      select: { id: true }
    });

    if (duplicateSku) {
      throw createHttpError("A product with this SKU already exists", 409);
    }
  }

  if (normalized.barcode) {
    const duplicateBarcode = await prisma.product.findFirst({
      where: {
        ...(excludeId ? { id: { not: excludeId } } : {}),
        barcode: {
          equals: normalized.barcode,
          mode: "insensitive"
        }
      },
      select: { id: true }
    });

    if (duplicateBarcode) {
      throw createHttpError("A product with this barcode already exists", 409);
    }
  }
}

/**
 * Creates a new product after validating SKU/barcode uniqueness and category/supplier existence.
 * Records an opening-stock ADJUSTMENT ledger row when initial stock is greater than zero.
 * @param {object} data - Validated product creation payload.
 * @param {number} userId - Authenticated admin user's ID.
 * @returns {Promise<object>} Newly created product with category and supplier info.
 */
export async function createProduct(data, userId) {
  const normalized = normalizeProductData(data);

  await ensureUniqueProductIdentifiers(normalized);
  await ensureActiveCategory(normalized.categoryId);
  await ensureActiveSupplier(normalized.supplierId);

  const product = await prisma.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: normalized,
      include: PRODUCT_INCLUDE
    });

    if (created.stock > 0) {
      await recordStockMovement(tx, {
        type: "ADJUSTMENT",
        quantity: created.stock,
        stockBefore: 0,
        stockAfter: created.stock,
        note: "Opening stock on product creation",
        productId: created.id,
        userId
      });
    }

    return created;
  }, TX_OPTIONS);

  return formatProduct(product);
}

/**
 * Lists all active products, optionally filtered by search term and low-stock status.
 * @param {{ search?: string, lowStock?: boolean }} [filters] - Query filters.
 * @returns {Promise<object[]>} Matching active products ordered by newest first.
 */
export async function getProducts({ search = "", lowStock = false } = {}) {
  let lowStockIds = null;

  if (lowStock) {
    const rows = await prisma.$queryRaw(Prisma.sql`
      SELECT id FROM products
      WHERE "isActive" = true AND stock <= "minStock"
    `);
    lowStockIds = rows.map((r) => Number(r.id));
    if (lowStockIds.length === 0) {
      return [];
    }
  }

  const products = await prisma.product.findMany({
    where: {
      isActive: true,
      ...(lowStockIds ? { id: { in: lowStockIds } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { sku: { contains: search, mode: "insensitive" } },
              { barcode: { contains: search, mode: "insensitive" } }
            ]
          }
        : {})
    },
    include: PRODUCT_INCLUDE,
    orderBy: lowStock ? [{ stock: "asc" }, { name: "asc" }] : { createdAt: "desc" }
  });

  return products.map(formatProduct);
}

/**
 * Lists all active products whose stock is at or below minStock.
 * Filtered directly in PostgreSQL.
 * @returns {Promise<object[]>} Low-stock products ordered by lowest stock first.
 */
export async function getLowStockProducts() {
  return getProducts({ lowStock: true });
}

/**
 * Fetches a single active product by ID, throwing 404 if not found.
 * @param {number} id - Product ID.
 * @returns {Promise<object>} Active product record.
 */
export async function getProductById(id) {
  const product = await prisma.product.findFirst({
    where: {
      id,
      isActive: true
    },
    include: PRODUCT_INCLUDE
  });

  if (!product) {
    throw createHttpError("Product not found", 404);
  }

  return formatProduct(product);
}

/**
 * Updates an active product after checking existence, uniqueness, and category/supplier validity.
 * @param {number} id - Product ID.
 * @param {object} data - Validated product fields to update.
 * @returns {Promise<object>} Updated product record.
 */
export async function updateProduct(id, data) {
  const existing = await prisma.product.findFirst({
    where: { id, isActive: true },
    select: { id: true }
  });

  if (!existing) {
    throw createHttpError("Product not found", 404);
  }

  const normalized = normalizeProductData(data);

  await ensureUniqueProductIdentifiers(normalized, id);

  if (normalized.categoryId !== undefined) {
    await ensureActiveCategory(normalized.categoryId);
  }

  if (normalized.supplierId !== undefined) {
    await ensureActiveSupplier(normalized.supplierId);
  }

  const product = await prisma.product.update({
    where: { id },
    data: normalized,
    include: PRODUCT_INCLUDE
  });

  return formatProduct(product);
}

/**
 * Adjusts or sets an active product's stock atomically under a row lock,
 * prevents negative stock, and records a StockMovement ledger entry.
 * @param {number} id - Product ID.
 * @param {{ mode: "ADD" | "SUBTRACT" | "SET", quantity: number, type?: "ADJUSTMENT" | "PURCHASE", note: string }} adjustment
 * @param {number} userId - Authenticated admin user's ID.
 * @returns {Promise<object>} Updated product record.
 */
export async function adjustProductStock(
  id,
  { mode, quantity, type = "ADJUSTMENT", note },
  userId
) {
  return prisma.$transaction(async (tx) => {
    // Lock the product row to eliminate lost updates across concurrent adjustments/sales.
    const locked = await tx.$queryRaw(Prisma.sql`
      SELECT id, name, stock, "isActive"
      FROM products
      WHERE id = ${id}
      FOR UPDATE
    `);

    const existing = locked[0];
    if (!existing || !existing.isActive) {
      throw createHttpError("Product not found", 404);
    }

    const stockBefore = Number(existing.stock);
    let stockAfter = stockBefore;

    if (mode === "ADD") {
      stockAfter = stockBefore + quantity;
    } else if (mode === "SUBTRACT") {
      stockAfter = stockBefore - quantity;
    } else if (mode === "SET") {
      stockAfter = quantity;
    }

    if (stockAfter < 0) {
      throw createHttpError(
        `Stock cannot go below 0 for "${existing.name}". Current stock: ${stockBefore}`,
        400
      );
    }

    const delta = stockAfter - stockBefore;
    if (delta === 0) {
      throw createHttpError(
        `Stock adjustment results in zero change for "${existing.name}"`,
        400
      );
    }

    if (type === "PURCHASE" && delta < 0) {
      throw createHttpError(
        "PURCHASE movement type can only be used when increasing stock",
        400
      );
    }

    const updated = await tx.product.update({
      where: { id },
      data: { stock: stockAfter },
      include: PRODUCT_INCLUDE
    });

    await recordStockMovement(tx, {
      type,
      quantity: delta,
      stockBefore,
      stockAfter,
      note: note.trim(),
      productId: id,
      userId
    });

    return formatProduct(updated);
  }, TX_OPTIONS);
}

/**
 * Soft-deletes (deactivates) an active product without breaking historical sale relations.
 * @param {number} id - Product ID.
 * @returns {Promise<object>} Deactivated product record.
 */
export async function deactivateProduct(id) {
  const existing = await prisma.product.findFirst({
    where: { id, isActive: true },
    select: { id: true }
  });

  if (!existing) {
    throw createHttpError("Product not found", 404);
  }

  const product = await prisma.product.update({
    where: { id },
    data: { isActive: false },
    include: PRODUCT_INCLUDE
  });

  return formatProduct(product);
}