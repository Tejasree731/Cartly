import { Router } from "express";
import {
  getSalesConfig,
  createSale,
  getSales,
  getSaleById,
  updateSaleStatus
} from "../controllers/sale.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

router.use(authenticate);

// Both ADMIN and CASHIER can read POS settings, process sales, and view receipts
router.get("/config", authorizeRoles("ADMIN", "CASHIER"), getSalesConfig);
router.get("/", authorizeRoles("ADMIN", "CASHIER"), getSales);
router.get("/:id", authorizeRoles("ADMIN", "CASHIER"), getSaleById);
router.post("/", authorizeRoles("ADMIN", "CASHIER"), createSale);

// Only ADMIN can cancel or refund sales (restoring inventory)
router.patch("/:id/status", authorizeRoles("ADMIN"), updateSaleStatus);

export default router;

