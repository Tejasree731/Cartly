import { z } from "zod";
import {
  getDashboardSummary,
  getInventoryReport,
  getSalesReport
} from "../services/dashboard.service.js";

const isoDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

const salesReportQuerySchema = z.object({
  startDate: isoDateString.optional(),
  endDate: isoDateString.optional(),
  status: z
    .enum(["COMPLETED", "CANCELLED", "REFUNDED"], {
      message: "status must be COMPLETED, CANCELLED, or REFUNDED"
    })
    .optional(),
  paymentMethod: z
    .enum(["CASH", "CARD", "UPI"], {
      message: "paymentMethod must be CASH, CARD, or UPI"
    })
    .optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const inventoryReportQuerySchema = z.object({
  status: z
    .enum(["ALL", "LOW_STOCK", "OUT_OF_STOCK", "HEALTHY"], {
      message: "status must be ALL, LOW_STOCK, OUT_OF_STOCK, or HEALTHY"
    })
    .default("ALL"),
  categoryId: z.coerce
    .number({ message: "categoryId must be a positive integer" })
    .int("categoryId must be a positive integer")
    .positive("categoryId must be a positive integer")
    .optional(),
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

/**
 * Returns dashboard analytics summary including profit, margins, and stock alerts
 * (GET /api/dashboard/summary, ADMIN & CASHIER).
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function getSummary(req, res, next) {
  try {
    const rawDays = Number(req.query.days);
    const days = Number.isInteger(rawDays) && rawDays >= 7 && rawDays <= 90 ? rawDays : 14;
    const data = await getDashboardSummary({ days });

    return res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Returns a paginated sales & profit report filtered in the store timezone
 * (GET /api/dashboard/reports/sales, ADMIN only).
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function getSalesReportHandler(req, res, next) {
  const raw = {
    ...(typeof req.query.startDate === "string" && req.query.startDate.trim() !== ""
      ? { startDate: req.query.startDate.trim() }
      : {}),
    ...(typeof req.query.endDate === "string" && req.query.endDate.trim() !== ""
      ? { endDate: req.query.endDate.trim() }
      : {}),
    ...(typeof req.query.status === "string" && req.query.status.trim() !== ""
      ? { status: req.query.status.trim().toUpperCase() }
      : {}),
    ...(typeof req.query.paymentMethod === "string" && req.query.paymentMethod.trim() !== ""
      ? { paymentMethod: req.query.paymentMethod.trim().toUpperCase() }
      : {}),
    ...(req.query.page !== undefined && req.query.page !== "" ? { page: req.query.page } : {}),
    ...(req.query.limit !== undefined && req.query.limit !== "" ? { limit: req.query.limit } : {})
  };

  const parsed = salesReportQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const result = await getSalesReport(parsed.data);
    return res.status(200).json({
      success: true,
      count: result.rows.length,
      summary: result.summary,
      pagination: result.pagination,
      data: result.rows
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Returns a paginated inventory valuation & stock health report
 * (GET /api/dashboard/reports/inventory, ADMIN only).
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export async function getInventoryReportHandler(req, res, next) {
  const raw = {
    ...(typeof req.query.status === "string" && req.query.status.trim() !== ""
      ? { status: req.query.status.trim().toUpperCase() }
      : {}),
    ...(req.query.categoryId !== undefined && req.query.categoryId !== ""
      ? { categoryId: req.query.categoryId }
      : {}),
    ...(typeof req.query.search === "string" ? { search: req.query.search } : {}),
    ...(req.query.page !== undefined && req.query.page !== "" ? { page: req.query.page } : {}),
    ...(req.query.limit !== undefined && req.query.limit !== "" ? { limit: req.query.limit } : {})
  };

  const parsed = inventoryReportQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const result = await getInventoryReport(parsed.data);
    return res.status(200).json({
      success: true,
      count: result.rows.length,
      summary: result.summary,
      pagination: result.pagination,
      data: result.rows
    });
  } catch (error) {
    return next(error);
  }
}
