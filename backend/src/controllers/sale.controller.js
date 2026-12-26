import { z } from "zod";
import * as saleService from "../services/sale.service.js";

const createSaleSchema = z.object({
  paymentMethod: z.enum(["CASH", "CARD", "UPI"], {
    message: "paymentMethod must be CASH, CARD, or UPI"
  }),
  customerId: z.coerce
    .number()
    .int("customerId must be a positive integer")
    .positive("customerId must be a positive integer")
    .nullable()
    .optional(),
  discount: z.coerce
    .number()
    .min(0, "discount cannot be negative")
    .finite()
    .default(0),
  items: z
    .array(
      z.object({
        productId: z.coerce
          .number()
          .int("productId must be a positive integer")
          .positive("productId must be a positive integer"),
        quantity: z.coerce
          .number()
          .int("quantity must be an integer")
          .positive("quantity must be at least 1")
          .max(10000, "quantity exceeds limit")
      })
    )
    .min(1, "At least one item is required to create a sale")
    .max(200, "Too many line items in a single sale")
});

const updateSaleStatusSchema = z.object({
  status: z.enum(["CANCELLED", "REFUNDED"], {
    message: "status must be CANCELLED or REFUNDED"
  })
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
 * Returns server-side POS configuration such as tax rate and cashier discount limit
 * (GET /api/sales/config, ADMIN & CASHIER).
 * @param {import("express").Request} _req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function getSalesConfig(_req, res, next) {
  try {
    const config = saleService.getSalesConfig();
    return res.status(200).json({
      success: true,
      data: config
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Creates a completed POS sale (POST /api/sales, ADMIN & CASHIER).
 * Rejects/ignores client-sent tax or price overrides; tax is computed on the server.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function createSale(req, res, next) {
  if (req.body && ("tax" in req.body || "taxRate" in req.body)) {
    return res.status(400).json({
      success: false,
      message: "Tax is computed on the server and cannot be set by the client"
    });
  }

  const parsed = createSaleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const sale = await saleService.createSale(
      parsed.data,
      req.user.id,
      req.user.role
    );
    return res.status(201).json({
      success: true,
      message: "Sale completed successfully",
      data: sale
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Lists sales with store-timezone date filtering and pagination (GET /api/sales, ADMIN & CASHIER).
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function getSales(req, res, next) {
  const status =
    typeof req.query.status === "string" &&
    ["COMPLETED", "CANCELLED", "REFUNDED"].includes(req.query.status.toUpperCase())
      ? req.query.status.toUpperCase()
      : undefined;

  const paymentMethod =
    typeof req.query.paymentMethod === "string" &&
    ["CASH", "CARD", "UPI"].includes(req.query.paymentMethod.toUpperCase())
      ? req.query.paymentMethod.toUpperCase()
      : undefined;

  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
  const startDate =
    typeof req.query.startDate === "string" && isoDateRe.test(req.query.startDate)
      ? req.query.startDate
      : undefined;
  const endDate =
    typeof req.query.endDate === "string" && isoDateRe.test(req.query.endDate)
      ? req.query.endDate
      : undefined;

  const rawPage = Number(req.query.page);
  const rawLimit = Number(req.query.limit);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 20;

  try {
    const result = await saleService.getSales({
      status,
      paymentMethod,
      search,
      startDate,
      endDate,
      page,
      limit
    });

    return res.status(200).json({
      success: true,
      count: result.sales.length,
      pagination: result.pagination,
      summary: result.summary,
      data: result.sales
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Retrieves a single sale receipt by ID (GET /api/sales/:id, ADMIN & CASHIER).
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function getSaleById(req, res, next) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid sale ID"
    });
  }

  try {
    const sale = await saleService.getSaleById(id);
    return res.status(200).json({
      success: true,
      data: sale
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Cancels or refunds a COMPLETED sale and restores stock atomically
 * (PATCH /api/sales/:id/status, ADMIN only).
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function updateSaleStatus(req, res, next) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid sale ID"
    });
  }

  const parsed = updateSaleStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const sale = await saleService.updateSaleStatus(
      id,
      parsed.data.status,
      req.user.id
    );
    return res.status(200).json({
      success: true,
      message: `Sale marked as ${parsed.data.status.toLowerCase()} and stock restored`,
      data: sale
    });
  } catch (error) {
    return next(error);
  }
}
