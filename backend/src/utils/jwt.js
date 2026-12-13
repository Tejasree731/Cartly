import jwt from "jsonwebtoken";

const DEFAULT_JWT_EXPIRES_IN = "7d";

/**
 * Reads and validates the JWT signing secret from environment variables.
 * @returns {string} Configured JWT secret key.
 */
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.trim().length === 0) {
    throw new Error("JWT_SECRET environment variable is not configured");
  }

  return secret;
}

/**
 * Generates a signed JWT access token for an authenticated user.
 * @param {{ userId: number, role: string }} payload - Claims to embed in the token.
 * @returns {string} Signed JWT token string.
 */
export function generateToken(payload) {
  const secret = getJwtSecret();
  const expiresIn = process.env.JWT_EXPIRES_IN || DEFAULT_JWT_EXPIRES_IN;

  return jwt.sign(payload, secret, { expiresIn });
}

/**
 * Verifies a JWT access token and returns its decoded payload.
 * @param {string} token - Raw JWT token string.
 * @returns {jwt.JwtPayload | string} Decoded JWT payload.
 */
export function verifyToken(token) {
  const secret = getJwtSecret();
  return jwt.verify(token, secret);
}
