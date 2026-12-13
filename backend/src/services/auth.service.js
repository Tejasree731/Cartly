import prisma from "../config/prisma.js";
import { hashPassword, comparePassword } from "../utils/hash.js";
import { generateToken } from "../utils/jwt.js";

const USER_PUBLIC_SELECT = {
  id: true,
  name: true,
  email: true,
  profilePic: true,
  role: true,
  isActive: true,
  isVerified: true,
  createdAt: true,
  updatedAt: true
};

/**
 * Creates an Error instance with an HTTP status code for service-layer failures.
 * @param {string} message - Human-readable error message.
 * @param {number} statusCode - HTTP status code to return.
 * @returns {Error} Error object annotated with statusCode.
 */
function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

/**
 * Strips sensitive fields before returning a user record to callers.
 * @param {object} user - Full Prisma user record.
 * @returns {object} Sanitized public user object.
 */
function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    profilePic: user.profilePic,
    role: user.role,
    isActive: user.isActive,
    isVerified: user.isVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

/**
 * Registers a new user account with the CASHIER role and issues a JWT.
 * Public registration never allows assigning ADMIN or custom roles.
 * @param {{ name: string, email: string, password: string }} input - Validated registration payload.
 * @returns {Promise<{ user: object, token: string }>} Created user profile and JWT.
 */
export async function registerUser({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true }
  });

  if (existingUser) {
    throw createHttpError("An account with this email already exists", 409);
  }

  const hashedPassword = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "CASHIER"
    },
    select: USER_PUBLIC_SELECT
  });

  const token = generateToken({
    userId: user.id,
    role: user.role
  });

  return { user, token };
}

/**
 * Authenticates an active user using email and password and issues a JWT.
 * @param {{ email: string, password: string }} input - Validated login credentials.
 * @returns {Promise<{ user: object, token: string }>} Authenticated user profile and JWT.
 */
export async function loginUser({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail }
  });

  if (!user) {
    throw createHttpError("Invalid email or password", 401);
  }

  if (!user.isActive) {
    throw createHttpError(
      "Account is deactivated. Please contact an administrator",
      403
    );
  }

  if (!user.password) {
    throw createHttpError(
      "Password login is not enabled for this account",
      401
    );
  }

  const isPasswordValid = await comparePassword(password, user.password);

  if (!isPasswordValid) {
    throw createHttpError("Invalid email or password", 401);
  }

  const token = generateToken({
    userId: user.id,
    role: user.role
  });

  return {
    user: toPublicUser(user),
    token
  };
}

/**
 * Fetches an active user's public profile by ID.
 * @param {number} userId - Authenticated user's ID.
 * @returns {Promise<object>} Public user profile.
 */
export async function getUserById(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_PUBLIC_SELECT
  });

  if (!user) {
    throw createHttpError("User not found", 404);
  }

  if (!user.isActive) {
    throw createHttpError("Account is deactivated", 403);
  }

  return user;
}

/**
 * Lists all registered users (admin-only).
 * @returns {Promise<object[]>} Array of public user records without sensitive fields.
 */
export function getAllUsers() {
  return prisma.user.findMany({
    select: USER_PUBLIC_SELECT,
    orderBy: { createdAt: "desc" }
  });
}

/**
 * Updates a target user's role (admin-only).
 * Prevents an admin from modifying their own role.
 * @param {number} targetUserId - ID of the user whose role is being changed.
 * @param {"ADMIN" | "CASHIER"} role - New role to assign.
 * @param {number} actingAdminId - ID of the currently authenticated admin.
 * @returns {Promise<object>} Updated public user profile.
 */
export async function updateUserRole(targetUserId, role, actingAdminId) {
  if (targetUserId === actingAdminId) {
    throw createHttpError("You cannot change your own role", 400);
  }

  const existingUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true }
  });

  if (!existingUser) {
    throw createHttpError("User not found", 404);
  }

  return prisma.user.update({
    where: { id: targetUserId },
    data: { role },
    select: USER_PUBLIC_SELECT
  });
}

/**
 * Activates or deactivates a target user account (admin-only).
 * Prevents an admin from deactivating their own account.
 * @param {number} targetUserId - ID of the user to update.
 * @param {boolean} isActive - Desired active status.
 * @param {number} actingAdminId - ID of the currently authenticated admin.
 * @returns {Promise<object>} Updated public user profile.
 */
export async function updateUserStatus(targetUserId, isActive, actingAdminId) {
  if (targetUserId === actingAdminId && !isActive) {
    throw createHttpError("You cannot deactivate your own account", 400);
  }

  const existingUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true }
  });

  if (!existingUser) {
    throw createHttpError("User not found", 404);
  }

  return prisma.user.update({
    where: { id: targetUserId },
    data: { isActive },
    select: USER_PUBLIC_SELECT
  });
}

/**
 * Authenticates or registers a user from a Passport Google OAuth profile.
 * Links Google credentials if an account with the same email already exists,
 * otherwise creates a new CASHIER user without a password.
 * @param {object} profile - Passport Google OAuth profile object.
 * @returns {Promise<{ user: object, token: string }>} Public user profile and JWT.
 */
export async function authenticateWithGoogle(profile) {
  const googleId = profile?.id ? String(profile.id).trim() : "";

  if (!googleId) {
    throw createHttpError("Invalid Google profile: missing account ID", 400);
  }

  const primaryEmail = profile.emails?.[0];
  const rawEmail = primaryEmail?.value || profile._json?.email;

  if (!rawEmail) {
    throw createHttpError(
      "Google account did not provide an email address",
      400
    );
  }

  const emailVerified =
    primaryEmail?.verified ?? profile._json?.email_verified;

  if (emailVerified === false) {
    throw createHttpError("Google email address is not verified", 401);
  }

  const normalizedEmail = rawEmail.trim().toLowerCase();
  const profilePic =
    profile.photos?.[0]?.value || profile._json?.picture || null;
  const rawName = profile.displayName?.trim() || normalizedEmail.split("@")[0];
  const name = rawName.slice(0, 100);

  let user = await prisma.user.findUnique({
    where: { googleId }
  });

  if (!user) {
    user = await prisma.user.findUnique({
      where: { email: normalizedEmail }
    });
  }

  if (user) {
    if (!user.isActive) {
      throw createHttpError(
        "Account is deactivated. Please contact an administrator",
        403
      );
    }

    if (user.googleId && user.googleId !== googleId) {
      throw createHttpError(
        "This email is already linked to a different Google account",
        409
      );
    }

    const updateData = {
      ...(user.googleId ? {} : { googleId }),
      ...(!user.profilePic && profilePic ? { profilePic } : {}),
      ...(user.isVerified ? {} : { isVerified: true })
    };

    if (Object.keys(updateData).length > 0) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: updateData
      });
    }
  } else {
    user = await prisma.user.create({
      data: {
        name,
        email: normalizedEmail,
        googleId,
        profilePic,
        password: null,
        role: "CASHIER",
        isVerified: true
      }
    });
  }

  const token = generateToken({
    userId: user.id,
    role: user.role
  });

  return {
    user: toPublicUser(user),
    token
  };
}
