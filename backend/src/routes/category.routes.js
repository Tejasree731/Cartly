import { Router } from "express";
import {
  createCategory,
  getCategories,
  getCategoryById,
  updateCategory,
  deactivateCategory
} from "../controllers/category.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

// All category routes require an authenticated user
router.use(authenticate);

// Read access for ADMIN and CASHIER
router.get("/", authorizeRoles("ADMIN", "CASHIER"), getCategories);
router.get("/:id", authorizeRoles("ADMIN", "CASHIER"), getCategoryById);

// Write access for ADMIN only
router.post("/", authorizeRoles("ADMIN"), createCategory);
router.patch("/:id", authorizeRoles("ADMIN"), updateCategory);
router.delete("/:id", authorizeRoles("ADMIN"), deactivateCategory);

export default router;