import { z } from "zod";
import * as inventoryService from "../services/inventory.service.js";

const isoDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

const movementsQuerySchema = z.object({
  productId: z.coerce
    .number({ message: "productId must be a positive integer" })
    .int("productId must be a positive integer")
    .positive("productId must be a positive integer")
    .optional(),
  type: z
    .enum(["SALE", "RETURN", "PURCHASE", "ADJUSTMENT"], {
      message: "type must be SALE, RETURN, PURCHASE, or ADJUSTMENT"
    })
    .optional(),
  startDate: isoDateString.optional(),
  endDate: isoDateString.optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

/**
 * Lists inventory ledger movements with filtering and pagination
 * (GET /api/inventory/movements, ADMIN only).
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function getStockMovements(req, res, next) {
  const rawQuery = {
    ...(req.query.productId !== undefined && req.query.productId !== ""
      ? { productId: req.query.productId }
      : {}),
    ...(typeof req.query.type === "string" && req.query.type.trim() !== ""
      ? { type: req.query.type.trim().toUpperCase() }
      : {}),
    ...(typeof req.query.startDate === "string" && req.query.startDate.trim() !== ""
      ? { startDate: req.query.startDate.trim() }
      : {}),
    ...(typeof req.query.endDate === "string" && req.query.endDate.trim() !== ""
      ? { endDate: req.query.endDate.trim() }
      : {}),
    ...(req.query.page !== undefined && req.query.page !== ""
      ? { page: req.query.page }
      : {}),
    ...(req.query.limit !== undefined && req.query.limit !== ""
      ? { limit: req.query.limit }
      : {})
  };

  const parsed = movementsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const result = await inventoryService.getStockMovements(parsed.data);
    return res.status(200).json({
      success: true,
      count: result.movements.length,
      pagination: result.pagination,
      data: result.movements
    });
  } catch (error) {
    return next(error);
  }
}
