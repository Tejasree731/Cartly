import { z } from "zod";
import passport, {
  configureGoogleStrategy,
  isGoogleOAuthConfigured
} from "../config/passport.js";
import * as authService from "../services/auth.service.js";

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must not exceed 100 characters"),
  email: z
    .string()
    .trim()
    .email("Please provide a valid email address")
    .max(255, "Email must not exceed 255 characters"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(128, "Password must not exceed 128 characters")
});

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Please provide a valid email address")
    .max(255, "Email must not exceed 255 characters"),
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password must not exceed 128 characters")
});

const updateUserRoleSchema = z.object({
  role: z.enum(["ADMIN", "CASHIER"], {
    message: "Role must be either ADMIN or CASHIER"
  })
});

const updateUserStatusSchema = z.object({
  isActive: z.boolean({
    message: "isActive must be a boolean"
  })
});

/**
 * Parses and validates a positive integer route parameter.
 * @param {string} value - Raw parameter value.
 * @returns {number | null} Valid positive integer ID or null.
 */
function parseId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Maps known service/Prisma errors to consistent JSON error responses.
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
      message: "An account with this email already exists"
    });
  }

  console.error("Auth controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error"
  });
}

/**
 * Handles public user registration (POST /api/auth/register).
 * Always assigns the CASHIER role inside the service layer.
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function register(req, res) {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const result = await authService.registerUser(parsed.data);

    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: result
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Handles email/password login (POST /api/auth/login).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function login(req, res) {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const result = await authService.loginUser(parsed.data);

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: result
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Returns the currently authenticated user's profile (GET /api/auth/me).
 * @param {import("express").Request} req - Express request object populated by authenticate middleware.
 * @param {import("express").Response} res - Express response object.
 */
export async function getMe(req, res) {
  return res.status(200).json({
    success: true,
    data: req.user
  });
}

/**
 * Lists all users for administrators (GET /api/auth/users).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function listUsers(req, res) {
  try {
    const users = await authService.getAllUsers();

    return res.status(200).json({
      success: true,
      count: users.length,
      data: users
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Updates a user's role (PATCH /api/auth/users/:id/role).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function updateUserRole(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid user ID"
    });
  }

  const parsed = updateUserRoleSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const user = await authService.updateUserRole(
      id,
      parsed.data.role,
      req.user.id
    );

    return res.status(200).json({
      success: true,
      message: "User role updated successfully",
      data: user
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Updates a user's active status (PATCH /api/auth/users/:id/status).
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 */
export async function updateUserStatus(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "Invalid user ID"
    });
  }

  const parsed = updateUserStatusSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.issues
    });
  }

  try {
    const user = await authService.updateUserStatus(
      id,
      parsed.data.isActive,
      req.user.id
    );

    return res.status(200).json({
      success: true,
      message: `User ${parsed.data.isActive ? "activated" : "deactivated"} successfully`,
      data: user
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Ensures Passport's Google strategy is configured before executing Google OAuth routes.
 * @param {import("express").Response} res - Express response object.
 * @returns {boolean} True if Google OAuth is ready to process requests.
 */
function ensureGoogleOAuthReady(res) {
  if (!isGoogleOAuthConfigured()) {
    res.status(503).json({
      success: false,
      message:
        "Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env"
    });
    return false;
  }

  configureGoogleStrategy();
  return true;
}

/**
 * Initiates Google OAuth 2.0 authentication (GET /api/auth/google).
 * Redirects the user to Google's consent screen.
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 * @param {import("express").NextFunction} next - Express next callback.
 */
export function googleAuth(req, res, next) {
  if (!ensureGoogleOAuthReady(res)) {
    return;
  }

  return passport.authenticate("google", {
    scope: ["profile", "email"],
    session: false
  })(req, res, next);
}

/**
 * Handles Google OAuth 2.0 callback (GET /api/auth/google/callback).
 * Returns a signed JWT and sanitized user object on success.
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 * @param {import("express").NextFunction} next - Express next callback.
 */
export function googleCallback(req, res, next) {
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const wantsJson = req.query.format === "json" || req.headers.accept?.includes("application/json");

  if (!ensureGoogleOAuthReady(res)) {
    return;
  }

  if (req.query.error) {
    if (wantsJson) {
      return res.status(401).json({
        success: false,
        message: "Google sign-in was cancelled or denied"
      });
    }
    return res.redirect(`${clientUrl}/login?error=${encodeURIComponent("Google sign-in was cancelled or denied")}`);
  }

  return passport.authenticate(
    "google",
    { session: false },
    (error, authResult, info) => {
      if (error) {
        const message =
          error.statusCode
            ? error.message
            : error.name === "TokenError" || error.name === "InternalOAuthError"
              ? "Google OAuth verification failed"
              : "Google authentication failed";

        if (wantsJson) {
          if (error.statusCode) return handleError(res, error);
          if (error.name === "TokenError" || error.name === "InternalOAuthError") {
            return res.status(401).json({ success: false, message });
          }
          return handleError(res, error);
        }
        return res.redirect(`${clientUrl}/login?error=${encodeURIComponent(message)}`);
      }

      if (!authResult) {
        const message = info?.message || "Google authentication failed";
        if (wantsJson) {
          return res.status(401).json({ success: false, message });
        }
        return res.redirect(`${clientUrl}/login?error=${encodeURIComponent(message)}`);
      }

      if (wantsJson) {
        return res.status(200).json({
          success: true,
          message: "Google login successful",
          data: authResult
        });
      }

      return res.redirect(`${clientUrl}/auth/callback?token=${encodeURIComponent(authResult.token)}`);
    }
  )(req, res, next);
}
