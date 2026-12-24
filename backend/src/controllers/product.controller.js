import { z } from "zod";
import * as productService from "../services/product.service.js";

const productBaseSchema = z.object({
  name: z
    .string({ message: "Product name is required" })
    .trim()
    .min(1, "Product name is required")
    .max(150, "Product name must not exceed 150 characters"),
  sku: z
    .string({ message: "SKU is required" })
    .trim()
    .min(1, "SKU is required")
    .max(50, "SKU must not exceed 50 characters"),
  barcode: z
    .string()
    .trim()
    .max(100, "Barcode must not exceed 100 characters")
    .nullable()
    .optional(),
  description: z
    .string()
    .trim()
    .max(1000, "Description must not exceed 1000 characters")
    .nullable()
    .optional(),
  buyPrice: z.coerce
    .number({ message: "buyPrice must be a valid number" })
    .positive("buyPrice must be greater than 0")
    .finite()
    .max(99999999.99, "buyPrice exceeds maximum allowed value"),
  sellPrice: z.coerce
    .number({ message: "sellPrice must be a valid number" })
    .positive("sellPrice must be greater than 0")
    .finite()
    .max(99999999.99, "sellPrice exceeds maximum allowed value"),
  stock: z.coerce
    .number()
    .int("stock must be an integer")
    .min(0, "stock cannot be negative"),
  minStock: z.coerce
    .number()
    .int("minStock must be an integer")
    .min(0, "minStock cannot be negative"),
  leadTimeDays: z.coerce
    .number()
    .int("leadTimeDays must be an integer")
    .min(0, "leadTimeDays cannot be negative"),
  categoryId: z.coerce
    .number({ message: "categoryId is required" })
    .int("categoryId must be a positive integer")
    .positive("categoryId must be a positive integer"),
  supplierId: z.coerce
    .number({ message: "supplierId must be a positive integer" })
    .int("supplierId must be a positive integer")
    .positive("supplierId must be a positive integer")
    .nullable()
    .optional()
});

const createProductSchema = productBaseSchema.extend({
  stock: productBaseSchema.shape.stock.default(0),
  minStock: productBaseSchema.shape.minStock.default(10),
  leadTimeDays: productBaseSchema.shape.leadTimeDays.default(3)
});

const updateProductSchema = productBaseSchema
  .omit({ stock: true })
  .partial();

const adjustStockSchema = z.object({
  mode: z.enum(["ADD", "SUBTRACT", "SET"], {
    message: "mode must be ADD, SUBTRACT, or SET"
  }),
  quantity: z.coerce
    .number({ message: "quantity must be a valid integer" })
    .int("quantity must be an integer")
    .min(0, "quantity cannot be negative")
    .max(1000000, "quantity exceeds limit")
});

/**
 * Parses and validates a positive safe integer route parameter.
 * @param {string} value - Raw ID parameter value.
 * @returns {number | null} Positive integer ID or null if invalid.
 */
function parseId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Maps service and Prisma errors to consistent JSON HTTP responses.
 * @param {import("express").Response} res - Express response object.
 * @param {Error & { statusCode?: number, code?: string }} error - Thrown error.
 * @returns {import("express").Response} JSON error response.
 */
function handleError(res, error) {
  if (error.statusCode) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message
    });
  }

  if (error.code === "P2002") {
    return res.status(409).json({
      success: false,
      message: "SKU or barcode already exists"
    });
  }

  if (error.code === "P2025") {
    return res.status(404).json({
      success: false,
      message: "Product not found"
    });
  }

  console.error("Product controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error"
  });
}

/**
 * Creates a new product (POST /api/products, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function createProduct(req, res) {
  const parsed = createProductSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const product = await productService.createProduct(parsed.data);

    return res.status(201).json({
      success: true,
      message: "Product created successfully",
      data: product
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Lists active products with optional search and lowStock filter (GET /api/products, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getProducts(req, res) {
  try {
    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : "";
    const lowStock = req.query.lowStock === "true";

    const products = await productService.getProducts({ search, lowStock });

    return res.status(200).json({
      success: true,
      count: products.length,
      data: products
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Lists active products at or below minStock (GET /api/products/low-stock, ADMIN & CASHIER).
 * @param {import("express").Request} _req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getLowStockProducts(_req, res) {
  try {
    const products = await productService.getLowStockProducts();

    return res.status(200).json({
      success: true,
      count: products.length,
      data: products
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Retrieves a single active product by ID (GET /api/products/:id, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getProductById(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID"
    });
  }

  try {
    const product = await productService.getProductById(id);

    return res.status(200).json({
      success: true,
      data: product
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Updates an active product by ID (PATCH /api/products/:id, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function updateProduct(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID"
    });
  }

  const parsed = updateProductSchema.safeParse(req.body);

  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return res.status(400).json({
      success: false,
      message: "Provide valid product fields",
      errors: parsed.success ? undefined : parsed.error.issues
    });
  }

  try {
    const product = await productService.updateProduct(id, parsed.data);

    return res.status(200).json({
      success: true,
      message: "Product updated successfully",
      data: product
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Adjusts or restocks an active product's inventory (PATCH /api/products/:id/stock, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function adjustProductStock(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID"
    });
  }

  const parsed = adjustStockSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const product = await productService.adjustProductStock(id, parsed.data);

    return res.status(200).json({
      success: true,
      message: "Product stock updated successfully",
      data: product
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Soft-deletes (deactivates) a product by ID (DELETE /api/products/:id, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function deactivateProduct(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID"
    });
  }

  try {
    const product = await productService.deactivateProduct(id);

    return res.status(200).json({
      success: true,
      message: "Product deactivated successfully",
      data: product
    });
  } catch (error) {
    return handleError(res, error);
  }
}