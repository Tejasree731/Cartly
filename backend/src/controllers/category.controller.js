import { z } from "zod";
import * as categoryService from "../services/category.service.js";

const createCategorySchema = z.object({
  name: z
    .string({ message: "Category name is required" })
    .trim()
    .min(2, "Category name must be at least 2 characters")
    .max(100, "Category name must not exceed 100 characters"),
  description: z
    .string()
    .trim()
    .max(500, "Description must not exceed 500 characters")
    .nullable()
    .optional()
});

const updateCategorySchema = createCategorySchema.partial();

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
      message: "A category with this name already exists"
    });
  }

  if (error.code === "P2025") {
    return res.status(404).json({
      success: false,
      message: "Category not found"
    });
  }

  console.error("Category controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error"
  });
}

/**
 * Parses and validates a positive safe integer route parameter.
 * @param {string} value - Raw ID string.
 * @returns {number | null} Positive integer ID or null if invalid.
 */
function parseId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Creates a new category (POST /api/categories, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function createCategory(req, res) {
  const parsed = createCategorySchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const category = await categoryService.createCategory(parsed.data);

    return res.status(201).json({
      success: true,
      message: "Category created successfully",
      data: category
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Lists all active categories with optional name search (GET /api/categories, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getCategories(req, res) {
  try {
    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : "";

    const categories = await categoryService.getCategories(search);

    return res.status(200).json({
      success: true,
      count: categories.length,
      data: categories
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Retrieves a single active category by ID (GET /api/categories/:id, ADMIN & CASHIER).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function getCategoryById(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid category ID"
    });
  }

  try {
    const category = await categoryService.getCategoryById(id);

    return res.status(200).json({
      success: true,
      data: category
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Updates an active category by ID (PATCH /api/categories/:id, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function updateCategory(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid category ID"
    });
  }

  const parsed = updateCategorySchema.safeParse(req.body);

  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return res.status(400).json({
      success: false,
      message: "Provide valid category fields",
      errors: parsed.success ? undefined : parsed.error.issues
    });
  }

  try {
    const category = await categoryService.updateCategory(id, parsed.data);

    return res.status(200).json({
      success: true,
      message: "Category updated successfully",
      data: category
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Soft-deletes (deactivates) a category by ID (DELETE /api/categories/:id, ADMIN only).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function deactivateCategory(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid category ID"
    });
  }

  try {
    const category = await categoryService.deactivateCategory(id);

    return res.status(200).json({
      success: true,
      message: "Category deactivated successfully",
      data: category
    });
  } catch (error) {
    return handleError(res, error);
  }
}