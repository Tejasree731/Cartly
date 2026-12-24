import prisma from "../config/prisma.js";

const CUSTOMER_INCLUDE = {
  _count: {
    select: {
      sales: true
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
 * Normalizes customer fields before database persistence.
 * Converts empty optional fields to null and lowercases email.
 * @param {{ name?: string, phone?: string | null, email?: string | null, address?: string | null }} data - Customer payload.
 * @returns {object} Normalized Prisma input data.
 */
function normalizeCustomerData(data) {
  return {
    ...(data.name !== undefined ? { name: data.name.trim() } : {}),
    ...(data.phone !== undefined
      ? { phone: data.phone ? data.phone.trim() : null }
      : {}),
    ...(data.email !== undefined
      ? { email: data.email ? data.email.trim().toLowerCase() : null }
      : {}),
    ...(data.address !== undefined
      ? { address: data.address ? data.address.trim() : null }
      : {})
  };
}

/**
 * Enforces uniqueness on phone and email (case-insensitive for email).
 * @param {{ phone?: string | null, email?: string | null }} normalized - Normalized customer fields.
 * @param {number} [excludeId] - Optional customer ID to exclude during updates.
 */
async function ensureUniqueCustomer(normalized, excludeId) {
  if (normalized.phone) {
    const duplicatePhone = await prisma.customer.findFirst({
      where: {
        ...(excludeId ? { id: { not: excludeId } } : {}),
        phone: normalized.phone
      },
      select: { id: true }
    });

    if (duplicatePhone) {
      throw createHttpError(
        "A customer with this phone number already exists",
        409
      );
    }
  }

  if (normalized.email) {
    const duplicateEmail = await prisma.customer.findFirst({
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
      throw createHttpError(
        "A customer with this email already exists",
        409
      );
    }
  }
}

/**
 * Creates a new customer after normalizing fields and validating phone/email uniqueness.
 * @param {{ name: string, phone?: string | null, email?: string | null, address?: string | null }} data - Customer fields.
 * @returns {Promise<object>} Newly created customer record.
 */
export async function createCustomer(data) {
  const normalized = normalizeCustomerData(data);
  await ensureUniqueCustomer(normalized);

  return prisma.customer.create({
    data: normalized,
    include: CUSTOMER_INCLUDE
  });
}

/**
 * Lists all active customers, optionally filtered by name, phone, or email.
 * @param {string} search - Optional case-insensitive search query.
 * @returns {Promise<object[]>} Matching active customers ordered by newest first.
 */
export function getCustomers(search) {
  return prisma.customer.findMany({
    where: {
      isActive: true,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { phone: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } }
            ]
          }
        : {})
    },
    include: CUSTOMER_INCLUDE,
    orderBy: { createdAt: "desc" }
  });
}

/**
 * Fetches a single active customer by ID, throwing 404 if not found.
 * @param {number} id - Customer ID.
 * @returns {Promise<object>} Active customer record with sales count.
 */
export async function getCustomerById(id) {
  const customer = await prisma.customer.findFirst({
    where: {
      id,
      isActive: true
    },
    include: CUSTOMER_INCLUDE
  });

  if (!customer) {
    throw createHttpError("Customer not found", 404);
  }

  return customer;
}

/**
 * Updates an active customer after checking existence and phone/email uniqueness.
 * @param {number} id - Customer ID.
 * @param {{ name?: string, phone?: string | null, email?: string | null, address?: string | null }} data - Fields to update.
 * @returns {Promise<object>} Updated customer record.
 */
export async function updateCustomer(id, data) {
  const existing = await prisma.customer.findFirst({
    where: { id, isActive: true },
    select: { id: true }
  });

  if (!existing) {
    throw createHttpError("Customer not found", 404);
  }

  const normalized = normalizeCustomerData(data);
  await ensureUniqueCustomer(normalized, id);

  return prisma.customer.update({
    where: { id },
    data: normalized,
    include: CUSTOMER_INCLUDE
  });
}

/**
 * Soft-deletes (deactivates) an active customer without breaking historical sale links.
 * @param {number} id - Customer ID.
 * @returns {Promise<object>} Deactivated customer record.
 */
export async function deactivateCustomer(id) {
  const existing = await prisma.customer.findFirst({
    where: { id, isActive: true },
    select: { id: true }
  });

  if (!existing) {
    throw createHttpError("Customer not found", 404);
  }

  return prisma.customer.update({
    where: { id },
    data: { isActive: false },
    include: CUSTOMER_INCLUDE
  });
}
