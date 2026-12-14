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
 * Normalizes supplier fields before persistence.
 * Converts blank optional fields into null and lowercases email.
 * @param {{ name?: string, email?: string | null, phone?: string | null, address?: string | null }} data - Supplier payload.
 * @returns {object} Normalized Prisma input data.
 */
function normalizeSupplierData(data) {
  return {
    ...(data.name !== undefined ? { name: data.name.trim() } : {}),
    ...(data.email !== undefined
      ? { email: data.email ? data.email.trim().toLowerCase() : null }
      : {}),
    ...(data.phone !== undefined
      ? { phone: data.phone ? data.phone.trim() : null }
      : {}),
    ...(data.address !== undefined
      ? { address: data.address ? data.address.trim() : null }
      : {})
  };
}

/**
 * Ensures no duplicate supplier exists by active name or unique email.
 * @param {{ name?: string, email?: string | null }} normalized - Normalized supplier data.
 * @param {number} [excludeId] - Optional supplier ID to exclude during updates.
 */
async function ensureUniqueSupplier(normalized, excludeId) {
  if (normalized.name !== undefined) {
    const duplicateName = await prisma.supplier.findFirst({
      where: {
        isActive: true,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        name: {
          equals: normalized.name,
          mode: "insensitive"
        }
      },
      select: { id: true }
    });

    if (duplicateName) {
      throw createHttpError("A supplier with this name already exists", 409);
    }
  }

  if (normalized.email) {
    const duplicateEmail = await prisma.supplier.findFirst({
      where: {
        ...(excludeId ? { id: { not: excludeId } } : {}),
        email: {
          equals: normalized.email,
          mode: "insensitive"
        }
      },
      select: { id: true }
    });

    if (duplicateEmail) {
      throw createHttpError("A supplier with this email already exists", 409);
    }
  }
}

/**
 * Creates a new supplier after normalizing fields and checking for duplicates.
 * @param {{ name: string, email?: string | null, phone?: string | null, address?: string | null }} data - Supplier fields.
 * @returns {Promise<object>} Newly created supplier record.
 */
export async function createSupplier(data) {
  const normalized = normalizeSupplierData(data);
  await ensureUniqueSupplier(normalized);

  return prisma.supplier.create({
    data: normalized
  });
}

/**
 * Lists all active suppliers, optionally filtered by name, email, or phone.
 * @param {string} search - Optional case-insensitive search query.
 * @returns {Promise<object[]>} Matching active suppliers ordered by newest first.
 */
export function getSuppliers(search) {
  return prisma.supplier.findMany({
    where: {
      isActive: true,
      ...(search
        ? {
            OR: [
              {
                name: {
                  contains: search,
                  mode: "insensitive"
                }
              },
              {
                email: {
                  contains: search,
                  mode: "insensitive"
                }
              },
              {
                phone: {
                  contains: search,
                  mode: "insensitive"
                }
              }
            ]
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
    orderBy: { createdAt: "desc" }
  });
}

/**
 * Fetches a single active supplier by ID, throwing 404 if not found.
 * @param {number} id - Supplier ID.
 * @returns {Promise<object>} Active supplier record with product count.
 */
export async function getSupplierById(id) {
  const supplier = await prisma.supplier.findFirst({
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

  if (!supplier) {
    throw createHttpError("Supplier not found", 404);
  }

  return supplier;
}

/**
 * Updates an active supplier's fields after checking existence and uniqueness.
 * @param {number} id - Supplier ID.
 * @param {{ name?: string, email?: string | null, phone?: string | null, address?: string | null }} data - Fields to update.
 * @returns {Promise<object>} Updated supplier record.
 */
export async function updateSupplier(id, data) {
  const existing = await prisma.supplier.findFirst({
    where: { id, isActive: true },
    select: { id: true }
  });

  if (!existing) {
    throw createHttpError("Supplier not found", 404);
  }

  const normalized = normalizeSupplierData(data);
  await ensureUniqueSupplier(normalized, id);

  return prisma.supplier.update({
    where: { id },
    data: normalized
  });
}

/**
 * Soft-deletes (deactivates) an active supplier.
 * @param {number} id - Supplier ID.
 * @returns {Promise<object>} Deactivated supplier record.
 */
export async function deactivateSupplier(id) {
  const existing = await prisma.supplier.findFirst({
    where: { id, isActive: true },
    select: { id: true }
  });

  if (!existing) {
    throw createHttpError("Supplier not found", 404);
  }

  return prisma.supplier.update({
    where: { id },
    data: { isActive: false }
  });
}