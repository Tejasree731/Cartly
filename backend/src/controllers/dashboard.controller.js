import { getDashboardSummary } from "../services/dashboard.service.js";

export async function getSummary(req, res, next) {
  try {
    const rawDays = Number(req.query.days);
    const days = Number.isInteger(rawDays) && rawDays >= 7 && rawDays <= 90 ? rawDays : 14;
    const data = await getDashboardSummary({ days });

    return res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    return next(error);
  }
}

