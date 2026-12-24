"""Daily weather from Open-Meteo (free, no API key).

History comes from the archive API, the last few days + forecast from the forecast API.
Any failure degrades to NaN columns – CatBoost handles missing values natively, so
forecasting keeps working without weather.
"""
from __future__ import annotations

import logging
import os
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import requests

log = logging.getLogger("cartly.weather")

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
DAILY = "temperature_2m_max,temperature_2m_min,precipitation_sum"
COLUMNS = ["temp_max", "temp_min", "precip"]
ARCHIVE_LAG_DAYS = 6          # archive data trails real time by ~5 days
FORECAST_MAX_DAYS = 16
_CACHE: dict[tuple, tuple[float, pd.DataFrame]] = {}
_TTL = 6 * 3600


def _frame(payload: dict) -> pd.DataFrame:
    d = payload["daily"]
    df = pd.DataFrame(
        {
            "temp_max": d["temperature_2m_max"],
            "temp_min": d["temperature_2m_min"],
            "precip": d["precipitation_sum"],
        },
        index=pd.to_datetime(d["time"]),
    )
    return df.astype(float)


def _get(url: str, params: dict) -> pd.DataFrame | None:
    try:
        r = requests.get(url, params=params, timeout=10)
        r.raise_for_status()
        return _frame(r.json())
    except Exception as exc:  # network, quota, bad payload...
        log.warning("Weather request failed (%s): %s", url, exc)
        return None


def get_weather(dates: pd.DatetimeIndex, lat: float, lon: float, tz: str) -> pd.DataFrame:
    """Return a frame indexed by `dates` with temp_max, temp_min, precip (NaN if unknown)."""
    empty = pd.DataFrame(np.nan, index=dates, columns=COLUMNS)
    if os.getenv("WEATHER_ENABLED", "true").lower() != "true":
        return empty

    start, end = dates.min().date(), dates.max().date()
    key = (round(lat, 2), round(lon, 2), start, end)
    hit = _CACHE.get(key)
    if hit and time.time() - hit[0] < _TTL:
        return hit[1].reindex(dates)

    try:
        today = datetime.now(ZoneInfo(tz)).date()
    except Exception:
        today = datetime.now().date()
    parts: list[pd.DataFrame] = []

    archive_end = min(end, today - timedelta(days=ARCHIVE_LAG_DAYS))
    if start <= archive_end:
        df = _get(ARCHIVE_URL, dict(latitude=lat, longitude=lon, start_date=start.isoformat(),
                                    end_date=archive_end.isoformat(), daily=DAILY, timezone=tz))
        if df is not None:
            parts.append(df)

    recent_start = max(start, today - timedelta(days=ARCHIVE_LAG_DAYS + 1))
    if end >= recent_start:
        past_days = min(max((today - recent_start).days, 0), 92)
        forecast_days = min(max((end - today).days + 1, 1), FORECAST_MAX_DAYS)
        df = _get(FORECAST_URL, dict(latitude=lat, longitude=lon, daily=DAILY, timezone=tz,
                                     past_days=past_days, forecast_days=forecast_days))
        if df is not None:
            parts.append(df)

    if not parts:
        return empty
    out = pd.concat(parts)
    out = out[~out.index.duplicated(keep="first")].reindex(dates)
    _CACHE[key] = (time.time(), out)
    return out
