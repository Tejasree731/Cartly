import { z } from "zod";
import * as supplierService from "../services/supplier.service.js";

const createSupplierSchema = z.object({
  name: z
    .string({ message: "Supplier name is required" })
    .trim()
    .min(2, "Supplier name must be at least 2 characters")
    .max(150, "Supplier name must not exceed 150 characters"),
  email: z
    .union([
      z
        .string()
        .trim()
        .email("Please provide a valid email address")
        .max(255, "Email must not exceed 255 characters"),
      z.literal(""),
      z.null()
    ])
    .optional(),
  phone: z
    .string()
    .trim()
    .max(20, "Phone must not exceed 20 characters")
    .nullable()
    .optional(),
  address: z
    .string()
    .trim()
    .max(1000, "Address must not exceed 1000 characters")
    .nullable()
    .optional()
});

const updateSupplierSchema = createSupplierSchema.partial();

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
      message: "A supplier with this email already exists"
    });
  }

  if (error.code === "P2025") {
    return res.status(404).json({
      success: false,
      message: "Supplier not found"
    });
  }

  console.error("Supplier controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error"
  });
}

/**
 * Creates a new supplier (POST /api/suppliers, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function createSupplier(req, res) {
  const parsed = createSupplierSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const supplier = await supplierService.createSupplier(parsed.data);

    return res.status(201).json({
      success: true,
      message: "Supplier created successfully",
      data: supplier
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Lists all active suppliers with optional search (GET /api/suppliers, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getSuppliers(req, res) {
  const search =
    typeof req.query.search === "string"
      ? req.query.search.trim()
      : "";

  try {
    const suppliers = await supplierService.getSuppliers(search);

    return res.status(200).json({
      success: true,
      count: suppliers.length,
      data: suppliers
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Retrieves a single active supplier by ID (GET /api/suppliers/:id, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getSupplierById(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid supplier ID"
    });
  }

  try {
    const supplier = await supplierService.getSupplierById(id);

    return res.status(200).json({
      success: true,
      data: supplier
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Updates an active supplier by ID (PATCH /api/suppliers/:id, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function updateSupplier(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid supplier ID"
    });
  }

  const parsed = updateSupplierSchema.safeParse(req.body);

  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return res.status(400).json({
      success: false,
      message: "Provide valid supplier fields",
      errors: parsed.success ? undefined : parsed.error.issues
    });
  }

  try {
    const supplier = await supplierService.updateSupplier(id, parsed.data);

    return res.status(200).json({
      success: true,
      message: "Supplier updated successfully",
      data: supplier
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Soft-deletes (deactivates) a supplier by ID (DELETE /api/suppliers/:id, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function deactivateSupplier(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid supplier ID"
    });
  }

  try {
    const supplier = await supplierService.deactivateSupplier(id);

    return res.status(200).json({
      success: true,
      message: "Supplier deactivated successfully",
      data: supplier
    });
  } catch (error) {
    return handleError(res, error);
  }
}