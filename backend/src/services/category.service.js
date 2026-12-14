import prisma from "../config/prisma.js";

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
 * Normalizes optional category text fields before persistence.
 * @param {{ name?: string, description?: string | null }} data - Category payload.
 * @returns {object} Normalized Prisma input data.
 */
function normalizeCategoryData(data) {
  return {
    ...(data.name !== undefined ? { name: data.name.trim() } : {}),
    ...(data.description !== undefined
      ? { description: data.description ? data.description.trim() : null }
      : {})
  };
}

/**
 * Creates a new category after enforcing case-insensitive uniqueness.
 * @param {{ name: string, description?: string | null }} data - Category fields.
 * @returns {Promise<object>} Newly created category record.
 */
export async function createCategory(data) {
  const normalized = normalizeCategoryData(data);

  const existing = await prisma.category.findFirst({
    where: {
      name: {
        equals: normalized.name,
        mode: "insensitive"
      }
    },
    select: { id: true }
  });

  if (existing) {
    throw createHttpError("A category with this name already exists", 409);
  }

  return prisma.category.create({
    data: normalized
  });
}

/**
 * Lists all active categories, optionally filtered by a case-insensitive search term.
 * @param {string} search - Optional search query for category name.
 * @returns {Promise<object[]>} Matching active categories ordered alphabetically.
 */
export function getCategories(search) {
  return prisma.category.findMany({
    where: {
      isActive: true,
      ...(search
        ? {
            name: {
              contains: search,
              mode: "insensitive"
            }
          }
        : {})
    },
    include: {
      _count: {
        select: {
          products: true
        }
      }
    },
    orderBy: {
      name: "asc"
    }
  });
}

/**
 * Fetches a single active category by ID, throwing 404 if not found.
 * @param {number} id - Category ID.
 * @returns {Promise<object>} Active category with product count.
 */
export async function getCategoryById(id) {
  const category = await prisma.category.findFirst({
    where: {
      id,
      isActive: true
    },
    include: {
      _count: {
        select: {
          products: true
        }
      }
    }
  });

  if (!category) {
    throw createHttpError("Category not found", 404);
  }

  return category;
}

/**
 * Updates an active category's fields after checking existence and uniqueness.
 * @param {number} id - Category ID.
 * @param {{ name?: string, description?: string | null }} data - Fields to update.
 * @returns {Promise<object>} Updated category record.
 */
export async function updateCategory(id, data) {
  const existing = await prisma.category.findFirst({
    where: { id, isActive: true },
    select: { id: true }
  });

  if (!existing) {
    throw createHttpError("Category not found", 404);
  }

  const normalized = normalizeCategoryData(data);

  if (normalized.name !== undefined) {
    const duplicate = await prisma.category.findFirst({
      where: {
        id: { not: id },
        name: {
          equals: normalized.name,
          mode: "insensitive"
        }
      },
      select: { id: true }
    });

    if (duplicate) {
      throw createHttpError("A category with this name already exists", 409);
    }
  }

  return prisma.category.update({
    where: { id },
    data: normalized
  });
}

/**
 * Soft-deletes (deactivates) an active category without breaking product relations.
 * @param {number} id - Category ID.
 * @returns {Promise<object>} Deactivated category record.
 */
export async function deactivateCategory(id) {
  const existing = await prisma.category.findFirst({
    where: { id, isActive: true },
    select: { id: true }
  });

  if (!existing) {
    throw createHttpError("Category not found", 404);
  }

  return prisma.category.update({
    where: { id },
    data: {
      isActive: false
    }
  });
}