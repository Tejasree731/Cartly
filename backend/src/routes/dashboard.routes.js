import { Router } from "express";
import { getSummary } from "../controllers/dashboard.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

router.use(authenticate);
router.get("/summary", authorizeRoles("ADMIN", "CASHIER"), getSummary);

export default router;

