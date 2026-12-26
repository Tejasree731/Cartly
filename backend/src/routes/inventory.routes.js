import { Router } from "express";
import { getStockMovements } from "../controllers/inventory.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

router.use(authenticate);

// Inventory ledger audit history is restricted to ADMIN
router.get("/movements", authorizeRoles("ADMIN"), getStockMovements);

export default router;
