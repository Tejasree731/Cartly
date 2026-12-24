import { Router } from "express";
import { getForecast } from "../controllers/forecast.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";

const router = Router();

// Forecasts are an ADMIN-only feature (per RBAC spec)
router.use(authenticate);
router.get("/", authorizeRoles("ADMIN"), getForecast);

export default router;
