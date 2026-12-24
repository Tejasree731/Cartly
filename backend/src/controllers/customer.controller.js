import { z } from "zod";
import * as customerService from "../services/customer.service.js";

const createCustomerSchema = z.object({
  name: z
    .string({ message: "Customer name is required" })
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(100, "Customer name must not exceed 100 characters"),
  phone: z
    .string()
    .trim()
    .max(20, "Phone must not exceed 20 characters")
    .nullable()
    .optional(),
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
  address: z
    .string()
    .trim()
    .max(1000, "Address must not exceed 1000 characters")
    .nullable()
    .optional()
});

const updateCustomerSchema = createCustomerSchema.partial();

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
      message: "A customer with this phone or email already exists"
    });
  }

  if (error.code === "P2025") {
    return res.status(404).json({
      success: false,
      message: "Customer not found"
    });
  }

  console.error("Customer controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error"
  });
}

/**
 * Creates a new customer (POST /api/customers, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function createCustomer(req, res) {
  const parsed = createCustomerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const customer = await customerService.createCustomer(parsed.data);

    return res.status(201).json({
      success: true,
      message: "Customer created successfully",
      data: customer
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Lists active customers with optional search (GET /api/customers, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getCustomers(req, res) {
  const search =
    typeof req.query.search === "string"
      ? req.query.search.trim()
      : "";

  try {
    const customers = await customerService.getCustomers(search);

    return res.status(200).json({
      success: true,
      count: customers.length,
      data: customers
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Retrieves a single active customer by ID (GET /api/customers/:id, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getCustomerById(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid customer ID"
    });
  }

  try {
    const customer = await customerService.getCustomerById(id);

    return res.status(200).json({
      success: true,
      data: customer
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Updates an active customer by ID (PATCH /api/customers/:id, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function updateCustomer(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid customer ID"
    });
  }

  const parsed = updateCustomerSchema.safeParse(req.body);

  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return res.status(400).json({
      success: false,
      message: "Provide valid customer fields",
      errors: parsed.success ? undefined : parsed.error.issues
    });
  }

  try {
    const customer = await customerService.updateCustomer(id, parsed.data);

    return res.status(200).json({
      success: true,
      message: "Customer updated successfully",
      data: customer
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Soft-deletes (deactivates) a customer by ID (DELETE /api/customers/:id, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function deactivateCustomer(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid customer ID"
    });
  }

  try {
    const customer = await customerService.deactivateCustomer(id);

    return res.status(200).json({
      success: true,
      message: "Customer deactivated successfully",
      data: customer
    });
  } catch (error) {
    return handleError(res, error);
  }
}
