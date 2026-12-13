import bcrypt from "bcryptjs";

const SALT_ROUNDS = 10;

/**
 * Hashes a plain-text password using bcryptjs.
 * @param {string} plainPassword - Raw password provided by the user.
 * @returns {Promise<string>} Salted bcrypt password hash.
 */
export async function hashPassword(plainPassword) {
  if (typeof plainPassword !== "string" || plainPassword.length === 0) {
    throw new Error("Password must be a non-empty string");
  }

  const salt = await bcrypt.genSalt(SALT_ROUNDS);
  return bcrypt.hash(plainPassword, salt);
}

/**
 * Compares a plain-text password against a stored bcrypt hash.
 * @param {string} plainPassword - Raw password to verify.
 * @param {string | null | undefined} hashedPassword - Stored password hash.
 * @returns {Promise<boolean>} True if the password matches the hash.
 */
export async function comparePassword(plainPassword, hashedPassword) {
  if (
    typeof plainPassword !== "string" ||
    plainPassword.length === 0 ||
    typeof hashedPassword !== "string" ||
    hashedPassword.length === 0
  ) {
    return false;
  }

  return bcrypt.compare(plainPassword, hashedPassword);
}
