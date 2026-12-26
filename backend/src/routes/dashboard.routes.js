import { Router } from "express";
import {
  getInventoryReportHandler,
  getSalesReportHandler,
  getSummary
} from "../controllers/dashboard.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

router.use(authenticate);

// Summary is visible to both ADMIN and CASHIER
router.get("/summary", authorizeRoles("ADMIN", "CASHIER"), getSummary);

// Financial & inventory valuation reports are restricted to ADMIN
router.get("/reports/sales", authorizeRoles("ADMIN"), getSalesReportHandler);
router.get("/reports/inventory", authorizeRoles("ADMIN"), getInventoryReportHandler);

export default router;
