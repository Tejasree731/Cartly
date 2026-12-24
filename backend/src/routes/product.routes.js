import { Router } from "express";
import {
  createProduct,
  getProducts,
  getLowStockProducts,
  getProductById,
  updateProduct,
  adjustProductStock,
  deactivateProduct
} from "../controllers/product.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

// All product routes require an authenticated user
router.use(authenticate);

// Read access for ADMIN and CASHIER
router.get("/", authorizeRoles("ADMIN", "CASHIER"), getProducts);
router.get("/low-stock", authorizeRoles("ADMIN", "CASHIER"), getLowStockProducts);
router.get("/:id", authorizeRoles("ADMIN", "CASHIER"), getProductById);

// Write access for ADMIN only
router.post("/", authorizeRoles("ADMIN"), createProduct);
router.patch("/:id/stock", authorizeRoles("ADMIN"), adjustProductStock);
router.patch("/:id", authorizeRoles("ADMIN"), updateProduct);
router.delete("/:id", authorizeRoles("ADMIN"), deactivateProduct);

export default router;