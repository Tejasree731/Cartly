"""End-to-end test on synthetic retail data (no network: weather is injected)."""
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from app import forecaster as fc
from app.calendar_features import build_calendar

AS_OF = date(2026, 12, 14)
STORE = {"country": "IN", "subdivision": "TG"}


def fake_weather(dates, lat, lon, tz):
    doy = dates.dayofyear.values
    temp = 28 + 7 * np.sin((doy - 90) / 365 * 2 * np.pi)
    return pd.DataFrame({"temp_max": temp, "temp_min": temp - 8, "precip": np.zeros(len(dates))}, index=dates)


def synth(n_days=300, n_products=25, seed=0):
    rng = np.random.default_rng(seed)
    start = AS_OF - timedelta(days=n_days - 1)
    dates = pd.date_range(start, AS_OF)
    cal = build_calendar(dates, "IN", "TG")
    wx = fake_weather(dates, 0, 0, "")
    rows, products = [], []
    for p in range(1, n_products + 1):
        base = rng.uniform(2, 20)
        products.append({"productId": p, "categoryId": p % 5, "sellPrice": float(rng.uniform(10, 200))})
        lam = (base
               * np.where(cal["is_weekend"].values == 1, 1.5, 1.0)
               * np.where(cal["is_festival"].values == 1, 2.0, 1.0)
               * (1 + 0.04 * (wx["temp_max"].values - 28) * (p % 2)))   # half the SKUs are weather-sensitive
        q = rng.poisson(lam)
        rows += [{"productId": p, "date": d.date().isoformat(), "quantity": float(v)}
                 for d, v in zip(dates, q) if v > 0]
    return products, rows


def ctx_for(products, history, horizon=14):
    return fc.build_context(products, history, AS_OF, horizon, STORE, weather_fn=fake_weather)


def test_calendar_flags_diwali_and_season():
    cal = build_calendar(pd.date_range("2026-11-01", "2026-11-14"), "IN", "TG")
    assert cal.loc["2026-11-08", "is_festival"] == 1
    assert cal.loc["2026-11-08", "days_to_festival"] == 0
    assert cal.loc["2026-11-05", "days_to_festival"] == 3
    assert (cal["season"] == "post_monsoon").all()


def test_train_and_predict_beats_moving_average():
    products, history = synth()
    ctx = ctx_for(products, history)
    trained = fc.train(ctx)
    assert trained.metrics is not None
    # recursive 14-day holdout: CatBoost should beat a flat 30-day average on seasonal data
    assert trained.metrics["catboostMAE"] < trained.metrics["baselineMAE"]
    out = fc.predict(ctx, trained)
    assert len(out) == 25
    first = next(iter(out.values()))
    assert len(first) == 14
    assert first[0]["date"] == (AS_OF + timedelta(days=1)).isoformat()
    assert all(d["quantity"] >= 0 for v in out.values() for d in v)


def test_cold_start_products_are_skipped():
    products, history = synth(n_products=10)
    # product 99 starts selling only 3 days ago
    products.append({"productId": 99, "categoryId": 1, "sellPrice": 50.0})
    history += [{"productId": 99, "date": (AS_OF - timedelta(days=i)).isoformat(), "quantity": 3.0} for i in range(3)]
    ctx = ctx_for(products, history)
    out = fc.predict(ctx, fc.train(ctx))
    assert 99 not in out and len(out) == 10


def test_insufficient_history_raises():
    products, history = synth(n_days=15, n_products=3)
    with pytest.raises(fc.InsufficientData):
        ctx_for(products, history)


def test_api_roundtrip(monkeypatch):
    from fastapi.testclient import TestClient
    from app import main
    monkeypatch.setenv("WEATHER_ENABLED", "false")   # weather -> NaN, CatBoost copes
    products, history = synth(n_days=200, n_products=8)
    client = TestClient(main.app)
    r = client.post("/forecast", json={"asOf": AS_OF.isoformat(), "horizon": 7, "products": products, "history": history})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["method"] == "CATBOOST" and len(body["forecasts"]) == 8
    r = client.post("/forecast", json={"asOf": AS_OF.isoformat(), "products": products, "history": history[:5]})
    assert r.status_code == 422
