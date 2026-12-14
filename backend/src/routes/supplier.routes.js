import { Router } from "express";
import {
  createSupplier,
  getSuppliers,
  getSupplierById,
  updateSupplier,
  deactivateSupplier
} from "../controllers/supplier.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

// All supplier routes require an authenticated user
router.use(authenticate);

// Read access for ADMIN and CASHIER
router.get("/", authorizeRoles("ADMIN", "CASHIER"), getSuppliers);
router.get("/:id", authorizeRoles("ADMIN", "CASHIER"), getSupplierById);

// Write access for ADMIN only
router.post("/", authorizeRoles("ADMIN"), createSupplier);
router.patch("/:id", authorizeRoles("ADMIN"), updateSupplier);
router.delete("/:id", authorizeRoles("ADMIN"), deactivateSupplier);

export default router;