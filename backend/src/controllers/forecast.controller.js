import { getDemandForecast } from "../services/forecast.service.js";

export async function getForecast(req, res, next) {
  try {
    const includeDaily = req.query.includeDaily === "true";
    const { meta, data } = await getDemandForecast({ includeDaily });

    res.status(200).json({
      success: true,
      count: data.length,
      meta,
      data,
    });
  } catch (error) {
    next(error);
  }
}
