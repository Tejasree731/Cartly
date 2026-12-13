/**
 * Express middleware factory for Role-Based Access Control (RBAC).
 * Must run after the `authenticate` middleware so `req.user` is populated.
 * @param {...("ADMIN" | "CASHIER")} allowedRoles - Roles permitted to access the route.
 * @returns {import("express").RequestHandler} Express middleware handler.
 */
export function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Insufficient permissions"
      });
    }

    return next();
  };
}
