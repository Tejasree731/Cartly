"""FastAPI wrapper. Node calls POST /forecast with sales history; we return daily demand."""
from __future__ import annotations

import hashlib
import logging
import os
import threading
from datetime import date

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import forecaster as fc

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
app = FastAPI(title="Cartly Forecast Service", version="1.0.0")


class Store(BaseModel):
    latitude: float = 17.385
    longitude: float = 78.4867
    timezone: str = "Asia/Kolkata"
    country: str = "IN"
    subdivision: str | None = "TG"


class ProductIn(BaseModel):
    productId: int
    categoryId: int | None = None
    sellPrice: float | None = None


class HistoryRow(BaseModel):
    productId: int
    date: date
    quantity: float = Field(ge=0)


class ForecastRequest(BaseModel):
    asOf: date                       # last *complete* day of history
    horizon: int = Field(14, ge=1, le=16)
    store: Store = Store()
    products: list[ProductIn]
    history: list[HistoryRow]
    extraFestivals: list[date] = []


def check_key(x_api_key: str | None = Header(default=None)):
    expected = os.getenv("ML_API_KEY")
    if expected and x_api_key != expected:
        raise HTTPException(401, "Invalid API key")


_lock = threading.Lock()
_cache: dict = {"key": None, "model": None}


def _fingerprint(req: ForecastRequest) -> str:
    h = hashlib.sha1()
    h.update(req.asOf.isoformat().encode())
    h.update(req.store.model_dump_json().encode())
    for p in sorted(req.products, key=lambda x: x.productId):
        h.update(f"|p:{p.productId}:{p.categoryId}:{p.sellPrice}".encode())
    for r in sorted(req.history, key=lambda x: (x.date, x.productId)):
        h.update(f"|h:{r.date}:{r.productId}:{r.quantity}".encode())
    for f in sorted(req.extraFestivals):
        h.update(f"|f:{f.isoformat()}".encode())
    return h.hexdigest()


@app.get("/health")
def health():
    return {"status": "ok", "modelTrained": _cache["model"] is not None}


@app.post("/forecast", dependencies=[Depends(check_key)])
def forecast(req: ForecastRequest):
    ctx_kwargs = dict(
        products=[p.model_dump() for p in req.products],
        history=[{**r.model_dump(), "date": r.date.isoformat()} for r in req.history],
        as_of=req.asOf, horizon=req.horizon, store=req.store.model_dump(),
        extra_festivals=req.extraFestivals,
    )
    try:
        ctx = fc.build_context(**ctx_kwargs)
        key = _fingerprint(req)
        with _lock:  # train once per day / data change, serve many
            if _cache["key"] != key:
                _cache["model"] = fc.train(
                    ctx, require_beats_baseline=os.getenv("REQUIRE_BEATS_BASELINE", "false").lower() == "true")
                _cache["key"] = key
            trained = _cache["model"]
    except fc.InsufficientData as exc:
        raise HTTPException(422, {"code": "INSUFFICIENT_DATA", "message": str(exc)})

    if not trained.use_catboost:
        raise HTTPException(422, {"code": "BASELINE_BETTER", "message": "; ".join(trained.notes)})

    forecasts = fc.predict(ctx, trained)
    return {
        "method": "CATBOOST",
        "asOf": req.asOf.isoformat(),
        "horizon": req.horizon,
        "model": {
            "trainedAt": trained.trained_at,
            "metrics": trained.metrics,
            "topFeatures": trained.top_features,
            "notes": trained.notes,
        },
        "forecasts": [{"productId": pid, "daily": d} for pid, d in forecasts.items()],
    }
