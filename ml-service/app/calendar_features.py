"""Calendar features: weekday/month, Indian season, public holidays, festivals."""
from __future__ import annotations

from datetime import date

import holidays
import numpy as np
import pandas as pd

# Holiday names containing any of these are treated as retail-relevant festivals
FESTIVAL_KEYWORDS = (
    "diwali", "deepavali", "holi", "eid", "id-ul", "bakrid", "christmas", "dussehra",
    "ganesh", "navratri", "durga", "onam", "raksha", "pongal", "sankranti", "ugadi",
    "gudi padwa", "janmashtami", "ram navami", "maha shivaratri", "karwa", "chhath",
    "bhai duj", "vishu", "bihu", "baisakhi", "vaisakhi", "guru nanak", "easter",
    "good friday", "muharram", "varalakshmi", "kanuma",
)

FESTIVAL_LOOKAHEAD = 14   # days_to_festival is capped here
FESTIVAL_LOOKBACK = 7     # days_since_festival is capped here


def season_for_month(month: int) -> str:
    """Indian retail seasons."""
    if month in (3, 4, 5):
        return "summer"
    if month in (6, 7, 8, 9):
        return "monsoon"
    if month in (10, 11):
        return "post_monsoon"
    return "winter"


def _load_holidays(years, country: str, subdivision: str | None):
    kwargs = dict(years=years, categories=("public", "optional"))
    try:
        return holidays.country_holidays(country, subdiv=subdivision, **kwargs)
    except Exception:
        try:
            return holidays.country_holidays(country, **kwargs)
        except Exception:
            return {}


def build_calendar(
    dates: pd.DatetimeIndex,
    country: str = "IN",
    subdivision: str | None = None,
    extra_festivals: list[date] | None = None,
) -> pd.DataFrame:
    """One row per date with all calendar-driven features."""
    years = list(range(dates.min().year - 1, dates.max().year + 2))
    hol = _load_holidays(years, country, subdivision)
    try:
        public = set(holidays.country_holidays(country, subdiv=subdivision, years=years).keys())
    except Exception:
        public = set()

    festival_days = set(extra_festivals or [])
    for d, name in hol.items():
        if any(k in name.lower() for k in FESTIVAL_KEYWORDS):
            festival_days.add(d)

    d_py = np.array([d.date() for d in dates])
    is_holiday = np.array([d in public for d in d_py], dtype=int)
    is_festival = np.array([d in festival_days for d in d_py], dtype=int)

    fest_sorted = np.array(sorted(pd.Timestamp(d).value for d in festival_days), dtype="int64")
    day_ns = 86_400_000_000_000
    ts = dates.values.astype("datetime64[ns]").astype("int64")
    if len(fest_sorted):
        nxt = np.searchsorted(fest_sorted, ts, side="left")
        to_next = np.where(
            nxt < len(fest_sorted), (fest_sorted[np.minimum(nxt, len(fest_sorted) - 1)] - ts) // day_ns,
            FESTIVAL_LOOKAHEAD,
        )
        prv = np.searchsorted(fest_sorted, ts, side="right") - 1
        since_prev = np.where(prv >= 0, (ts - fest_sorted[np.maximum(prv, 0)]) // day_ns, FESTIVAL_LOOKBACK)
    else:
        to_next = np.full(len(dates), FESTIVAL_LOOKAHEAD)
        since_prev = np.full(len(dates), FESTIVAL_LOOKBACK)

    holiday_ts = np.array(sorted(pd.Timestamp(d).value for d in public), dtype="int64")
    pre_holiday = np.isin(ts + day_ns, holiday_ts).astype(int) if len(holiday_ts) else np.zeros(len(dates), int)

    return pd.DataFrame(
        {
            "dow": dates.dayofweek,
            "dom": dates.day,
            "month": dates.month,
            "woy": dates.isocalendar().week.astype(int).values,
            "is_weekend": (dates.dayofweek >= 5).astype(int),
            "payday_week": ((dates.day <= 7) | (dates.day >= 28)).astype(int),
            "season": [season_for_month(m) for m in dates.month],
            "is_holiday": is_holiday,
            "is_festival": is_festival,
            "pre_holiday": pre_holiday,
            "days_to_festival": np.clip(to_next, 0, FESTIVAL_LOOKAHEAD),
            "days_since_festival": np.clip(since_prev, 0, FESTIVAL_LOOKBACK),
        },
        index=dates,
    )
