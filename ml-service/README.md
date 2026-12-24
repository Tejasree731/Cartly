# Cartly Forecast Service (CatBoost)

Python microservice that predicts daily demand per product. The Node backend sends sales history,
gets back 14 days of forecasts, and does the inventory math (reorder point, reorder date, order qty).
If this service is down or history is too short, the backend falls back to the 30-day moving average.

## Run
```bash
cd ml-service
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                # set ML_API_KEY (same value in backend/.env)
uvicorn app.main:app --port 8000                    # or: docker build -t cartly-ml . && docker run -p 8000:8000 --env-file .env cartly-ml
pytest -q tests                                     # synthetic-data tests, no network needed
```
Then start the backend and call `GET /api/forecast` (ADMIN token). Add `?includeDaily=true` for per-day numbers.

## Model
* One global CatBoost regressor, `Tweedie` loss (non-negative, zero-heavy unit sales), product & category as categorical features.
* Features: lags (1/7/14/28), rolling mean/std, same-weekday mean, trend ratio & slope, days since last sale,
  weekday/month/payday, Indian season, public holiday, festival (+ days to/since), temperature & rainfall (Open-Meteo), price.
* Multi-day forecast is recursive; the same feature code is used for training and prediction.
* Trained at most once per day (cached); needs >= 28 days of history. Products with < 7 days of sales use the moving average.
* Each training run reports a recursive 14-day holdout MAE/WAPE vs the moving-average baseline in `meta.model.metrics`.
* Weather failures are non-fatal (NaN, which CatBoost handles). Set `WEATHER_ENABLED=false` to turn it off.
