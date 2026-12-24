/**
 * Global Express error-handling middleware.
 * Normalizes known HTTP, Prisma, Zod, and malformed JSON errors to JSON responses.
 * @param {Error & { statusCode?: number, status?: number, code?: string, issues?: unknown[], type?: string }} err
 * @param {import("express").Request} _req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} _next
 */
export function errorHandler(err, _req, res, _next) {
  if (res.headersSent) {
    return _next(err);
  }

  if (err?.type === "entity.parse.failed" || (err instanceof SyntaxError && err.status === 400)) {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON payload"
    });
  }

  if (err?.statusCode) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message || "Request failed"
    });
  }

  if (err?.code === "P2002") {
    return res.status(409).json({
      success: false,
      message: "A record with this unique value already exists"
    });
  }

  if (err?.code === "P2025") {
    return res.status(404).json({
      success: false,
      message: "Requested record was not found"
    });
  }

  if (err?.code === "P2003") {
    return res.status(400).json({
      success: false,
      message: "Referenced record does not exist or cannot be modified"
    });
  }

  console.error("Unhandled API error:", err);

  return res.status(500).json({
    success: false,
    message: "Internal server error"
  });
}

