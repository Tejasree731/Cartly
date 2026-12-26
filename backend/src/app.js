import express from "express";
import cors from "cors";
import prisma from "./config/prisma.js";
import passport from "./config/passport.js";
import productRoutes from "./routes/product.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import supplierRoutes from "./routes/supplier.routes.js";
import forecastRoutes from "./routes/forecast.routes.js";
import authRoutes from "./routes/auth.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import saleRoutes from "./routes/sale.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import inventoryRoutes from "./routes/inventory.routes.js";
import { errorHandler } from "./middleware/error.middleware.js";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);

app.use(express.json({ limit: "250kb" }));
app.use(passport.initialize());

app.get("/api/health", async (_req, res) => {
  const mlUrl = process.env.ML_SERVICE_URL || "http://localhost:8000";
  let database = "connected";
  let mlService = "unavailable";

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    console.error("Database health check failed:", error.message);
    return res.status(503).json({
      success: false,
      message: "Database unavailable",
      database: "disconnected"
    });
  }

  try {
    const mlRes = await fetch(`${mlUrl}/health`, {
      signal: AbortSignal.timeout(2000)
    });
    if (mlRes.ok) {
      mlService = "connected";
    }
  } catch {
    mlService = "unavailable";
  }

  return res.json({
    success: true,
    message: "Cartly API is running",
    database,
    mlService
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/sales", saleRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/forecast", forecastRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Endpoint not found"
  });
});

app.use(errorHandler);

export default app;
