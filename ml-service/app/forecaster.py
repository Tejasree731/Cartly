"""CatBoost demand forecasting.

One *global* model is trained across all products (product id / category are categorical
features), on daily units sold. Multi-day forecasts are produced recursively: day t's
prediction is fed back as a lag for day t+1. The exact same feature code is used for
training and prediction so there is no train/serve skew.

Inputs  : sales history, season, festival, holiday, weather, trend (+ lags, price, category)
Outputs : daily demand per product for the next `horizon` days
"""
from __future__ import annotations

import logging
import warnings
from dataclasses import dataclass, field
from datetime import date, datetime, timezone

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor

from .calendar_features import build_calendar
from .weather import get_weather

log = logging.getLogger("cartly.forecaster")

MIN_TRAIN_DAY = 14          # need two weeks of context before a row is usable
MIN_PRODUCT_AGE = 7         # product must have >= 7 days of sales history
MIN_HISTORY_DAYS = 28       # whole dataset span needed to train at all
MIN_TRAIN_ROWS = 200
HOLDOUT_DAYS = 14
VALIDATION_MIN_SPAN = 90    # below this we skip the honest holdout evaluation
BASELINE_DAYS = 30          # matches the old moving-average method

CAT_FEATURES = ["season", "product_id", "category_id"]


class InsufficientData(Exception):
    pass


# --------------------------------------------------------------------------- context
@dataclass
class Context:
    dates: pd.DatetimeIndex          # observed days + horizon
    n_obs: int                       # number of observed days (T)
    product_ids: np.ndarray
    category_ids: np.ndarray
    prices: np.ndarray
    qty: np.ndarray                  # P x (T+H); NaN before a product's first sale / in the future
    first_idx: np.ndarray            # first sale index per product
    cal: pd.DataFrame
    weather: pd.DataFrame

    @property
    def horizon(self) -> int:
        return len(self.dates) - self.n_obs


def build_context(
    products: list[dict],
    history: list[dict],
    as_of: date,
    horizon: int,
    store: dict,
    extra_festivals: list[date] | None = None,
    weather_fn=get_weather,
) -> Context:
    if not history:
        raise InsufficientData("No sales history supplied")

    df = pd.DataFrame(history)
    df["date"] = pd.to_datetime(df["date"])
    df = df[df["date"] <= pd.Timestamp(as_of)]
    if df.empty:
        raise InsufficientData("No sales history on or before as_of")

    start = df["date"].min()
    obs_dates = pd.date_range(start, pd.Timestamp(as_of), freq="D")
    if len(obs_dates) < MIN_HISTORY_DAYS:
        raise InsufficientData(f"Need at least {MIN_HISTORY_DAYS} days of history, have {len(obs_dates)}")
    all_dates = pd.date_range(start, pd.Timestamp(as_of) + pd.Timedelta(days=horizon), freq="D")

    meta = {p["productId"]: p for p in products}
    pids = np.array(sorted(df["productId"].unique()), dtype=int)
    pivot = (
        df.groupby(["productId", "date"])["quantity"].sum().unstack("date")
        .reindex(index=pids, columns=obs_dates).fillna(0.0)
    )
    T = len(obs_dates)
    qty = np.full((len(pids), len(all_dates)), np.nan)
    qty[:, :T] = pivot.to_numpy(dtype=float)

    # Product is considered "live" from its first sale; before that stays NaN (not stocked yet)
    sold = qty[:, :T] > 0
    first_idx = np.where(sold.any(1), sold.argmax(1), T)
    cols = np.arange(T)[None, :]
    qty[:, :T] = np.where(cols < first_idx[:, None], np.nan, qty[:, :T])

    cal = build_calendar(
        all_dates, store.get("country", "IN"), store.get("subdivision"), extra_festivals
    )
    weather = weather_fn(all_dates, store.get("latitude", 17.385), store.get("longitude", 78.4867),
                         store.get("timezone", "Asia/Kolkata"))

    return Context(
        dates=all_dates,
        n_obs=T,
        product_ids=pids,
        category_ids=np.array([int(meta.get(int(p), {}).get("categoryId") or -1) for p in pids]),
        prices=np.array([float(meta.get(int(p), {}).get("sellPrice") or np.nan) for p in pids]),
        qty=qty,
        first_idx=first_idx,
        cal=cal,
        weather=weather,
    )


# --------------------------------------------------------------------------- features
def _nanmean(x: np.ndarray) -> np.ndarray:
    if x.shape[1] == 0:
        return np.full(x.shape[0], np.nan)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return np.nanmean(x, axis=1)


def _nanstd(x: np.ndarray) -> np.ndarray:
    if x.shape[1] == 0:
        return np.full(x.shape[0], np.nan)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return np.nanstd(x, axis=1)


def features_at(ctx: Context, qty: np.ndarray, t: int) -> pd.DataFrame:
    """Feature matrix (one row per product) for day index `t`, using only qty[:, :t]."""
    P = qty.shape[0]

    def win(k):  # last k days ending at t-1
        return qty[:, max(0, t - k):t]

    def lag(k):
        return qty[:, t - k] if t - k >= 0 else np.full(P, np.nan)

    w7, w14, w28, w60 = win(7), win(14), win(28), win(60)
    m7, m14, m28 = _nanmean(w7), _nanmean(w14), _nanmean(w28)

    # trend: 7-day level vs 28-day level, and recent-half vs earlier-half slope
    trend_ratio = m7 / (m28 + 1e-6)
    prev14 = qty[:, max(0, t - 28):max(0, t - 14)]
    trend_slope = (m14 - _nanmean(prev14)) / 14.0

    sold = np.nan_to_num(w60) > 0
    rev = sold[:, ::-1]
    days_since_sale = np.where(rev.any(1), rev.argmax(1), 60) if w60.shape[1] else np.full(P, 60)
    zeros = np.where(np.isnan(w28), np.nan, (w28 == 0).astype(float))

    same_dow = _nanmean(np.stack([lag(7), lag(14), lag(21), lag(28)], axis=1))
    c = ctx.cal.iloc[t]
    wx = ctx.weather.iloc[t]

    feats = {
        "lag_1": lag(1), "lag_7": lag(7), "lag_14": lag(14), "lag_28": lag(28),
        "mean_7": m7, "mean_14": m14, "mean_28": m28,
        "std_7": _nanstd(w7), "std_28": _nanstd(w28),
        "same_dow_mean": same_dow,
        "trend_ratio": trend_ratio, "trend_slope": trend_slope,
        "days_since_sale": days_since_sale, "zero_frac_28": _nanmean(zeros),
        "age_days": t - ctx.first_idx,
        "sell_price": ctx.prices,
        "product_id": ctx.product_ids, "category_id": ctx.category_ids,
        "season": np.full(P, c["season"], dtype=object),
    }
    for name in ("dow", "dom", "month", "woy", "is_weekend", "payday_week", "is_holiday",
                 "is_festival", "pre_holiday", "days_to_festival", "days_since_festival"):
        feats[name] = np.full(P, c[name])
    for name in ("temp_max", "temp_min", "precip"):
        feats[name] = np.full(P, wx[name])
    return pd.DataFrame(feats)


FEATURE_ORDER = None  # set on first build for stable column order


def _ordered(df: pd.DataFrame) -> pd.DataFrame:
    global FEATURE_ORDER
    if FEATURE_ORDER is None:
        FEATURE_ORDER = list(df.columns)
    return df[FEATURE_ORDER]


def training_frame(ctx: Context, t_start: int, t_end: int) -> tuple[pd.DataFrame, np.ndarray]:
    """Rows for days [t_start, t_end) where the product has enough history."""
    frames, ys = [], []
    for t in range(max(t_start, MIN_TRAIN_DAY), t_end):
        keep = (t - ctx.first_idx >= MIN_PRODUCT_AGE) & ~np.isnan(ctx.qty[:, t])
        if not keep.any():
            continue
        f = features_at(ctx, ctx.qty, t)[keep]
        frames.append(f)
        ys.append(ctx.qty[keep, t])
    if not frames:
        return pd.DataFrame(), np.array([])
    return _ordered(pd.concat(frames, ignore_index=True)), np.concatenate(ys)


def recursive_forecast(ctx: Context, model: CatBoostRegressor, t0: int, horizon: int) -> np.ndarray:
    """Forecast days [t0, t0+horizon) recursively. Returns P x horizon."""
    qty = ctx.qty.copy()
    qty[:, t0:] = np.nan
    out = np.zeros((qty.shape[0], horizon))
    for h in range(horizon):
        t = t0 + h
        pred = np.clip(model.predict(_ordered(features_at(ctx, qty, t))), 0, None)
        # products that haven't started selling yet must not be forecast
        out[:, h] = pred
        qty[:, t] = pred
    return out


# --------------------------------------------------------------------------- training
@dataclass
class TrainedModel:
    model: CatBoostRegressor
    trained_at: str
    as_of: date
    metrics: dict | None
    top_features: list[dict]
    use_catboost: bool = True
    notes: list[str] = field(default_factory=list)


def _new_model(iterations: int, early_stopping: bool) -> CatBoostRegressor:
    return CatBoostRegressor(
        # Tweedie suits non-negative, zero-heavy retail unit sales
        loss_function="Tweedie:variance_power=1.5",
        iterations=iterations,
        learning_rate=0.05,
        depth=6,
        l2_leaf_reg=3,
        early_stopping_rounds=50 if early_stopping else None,
        random_seed=42,
        verbose=0,
        allow_writing_files=False,
    )


def _wape(actual: np.ndarray, pred: np.ndarray) -> float:
    denom = np.nansum(np.abs(actual))
    return float(np.nansum(np.abs(actual - pred)) / denom) if denom > 0 else float("nan")


def _evaluate(ctx: Context, model: CatBoostRegressor, cutoff: int) -> dict:
    """Recursive HOLDOUT_DAYS forecast from `cutoff`, vs. 30-day moving-average baseline."""
    H = min(HOLDOUT_DAYS, ctx.n_obs - cutoff)
    pred = recursive_forecast(ctx, model, cutoff, H)
    actual = ctx.qty[:, cutoff:cutoff + H]
    live = (cutoff - ctx.first_idx >= MIN_PRODUCT_AGE)[:, None] & ~np.isnan(actual)
    base = np.repeat(_nanmean(ctx.qty[:, max(0, cutoff - BASELINE_DAYS):cutoff])[:, None], H, axis=1)
    a, p, b = (np.where(live, x, np.nan) for x in (actual, pred, base))
    return {
        "holdoutDays": int(H),
        "catboostMAE": float(np.nanmean(np.abs(a - p))),
        "baselineMAE": float(np.nanmean(np.abs(a - b))),
        "catboostWAPE": _wape(a, p),
        "baselineWAPE": _wape(a, b),
    }


def train(ctx: Context, require_beats_baseline: bool = False) -> TrainedModel:
    T = ctx.n_obs
    metrics, notes = None, []
    iterations = 400

    if T >= VALIDATION_MIN_SPAN:
        cutoff = T - HOLDOUT_DAYS
        es_start = cutoff - HOLDOUT_DAYS
        X_tr, y_tr = training_frame(ctx, 0, es_start)
        X_es, y_es = training_frame(ctx, es_start, cutoff)
        if len(y_tr) >= MIN_TRAIN_ROWS and len(y_es) > 0:
            m = _new_model(1000, early_stopping=True)
            m.fit(X_tr, y_tr, cat_features=CAT_FEATURES, eval_set=(X_es, y_es), use_best_model=True)
            iterations = max(100, int(m.get_best_iteration() * 1.15))
            metrics = _evaluate(ctx, m, cutoff)
            metrics["iterations"] = iterations
            log.info("Holdout metrics: %s", metrics)

    X, y = training_frame(ctx, 0, T)
    if len(y) < MIN_TRAIN_ROWS:
        raise InsufficientData(f"Only {len(y)} usable training rows (need {MIN_TRAIN_ROWS})")
    final = _new_model(iterations, early_stopping=False)
    final.fit(X, y, cat_features=CAT_FEATURES)

    use = True
    if metrics and require_beats_baseline and metrics["catboostMAE"] >= metrics["baselineMAE"]:
        use = False
        notes.append("CatBoost did not beat the moving-average baseline on holdout; falling back.")
    if metrics is None:
        notes.append(f"History shorter than {VALIDATION_MIN_SPAN} days: holdout validation skipped.")

    imp = sorted(zip(X.columns, final.get_feature_importance()), key=lambda kv: -kv[1])[:10]
    return TrainedModel(
        model=final,
        trained_at=datetime.now(timezone.utc).isoformat(),
        as_of=ctx.dates[ctx.n_obs - 1].date(),
        metrics=metrics,
        top_features=[{"feature": k, "importance": round(float(v), 2)} for k, v in imp],
        use_catboost=use,
        notes=notes,
    )


def predict(ctx: Context, trained: TrainedModel) -> dict[int, list[dict]]:
    """Per-product daily forecast for the horizon (only products with enough history)."""
    T, H = ctx.n_obs, ctx.horizon
    pred = recursive_forecast(ctx, trained.model, T, H)
    eligible = (T - ctx.first_idx) >= MIN_PRODUCT_AGE
    days = ctx.dates[T:T + H]
    return {
        int(pid): [{"date": d.date().isoformat(), "quantity": round(float(q), 3)}
                   for d, q in zip(days, pred[i])]
        for i, pid in enumerate(ctx.product_ids) if eligible[i]
    }
