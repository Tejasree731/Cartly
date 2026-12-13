import { Router } from "express";
import {
  register,
  login,
  getMe,
  listUsers,
  updateUserRole,
  updateUserStatus,
  googleAuth,
  googleCallback
} from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

// Public authentication routes
router.post("/register", register);
router.post("/login", login);
router.get("/google", googleAuth);
router.get("/google/callback", googleCallback);

// Authenticated routes (ADMIN & CASHIER)
router.get("/me", authenticate, getMe);

// Admin-only routes
router.get("/users", authenticate, authorizeRoles("ADMIN"), listUsers);
router.patch(
  "/users/:id/role",
  authenticate,
  authorizeRoles("ADMIN"),
  updateUserRole
);
router.patch(
  "/users/:id/status",
  authenticate,
  authorizeRoles("ADMIN"),
  updateUserStatus
);

export default router;
