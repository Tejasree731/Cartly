import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  TrendingUp,
  Search,
  PackagePlus
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area
} from "recharts";
import { api } from "../lib/api";
import { useToast } from "../context/ToastContext";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Spinner,
  StatCard
} from "../components/ui";
import { formatDate, formatNumber } from "../lib/format";

export default function ForecastPage() {
  const toast = useToast();
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedRow, setSelectedRow] = useState(null);
  const [restockingId, setRestockingId] = useState(null);

  const loadForecast = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getForecast(true);
      setForecast(res);
    } catch (err) {
      toast.error(err.message || "Failed to load demand forecast");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadForecast();
  }, [loadForecast]);

  const rows = forecast?.data || [];
  const meta = forecast?.meta || {};

  const counts = useMemo(() => {
    return {
      ALL: rows.length,
      REORDER: rows.filter((r) => r.stockStatus === "REORDER").length,
      SUFFICIENT: rows.filter((r) => r.stockStatus === "SUFFICIENT").length,
      INSUFFICIENT_HISTORY: rows.filter((r) => r.stockStatus === "INSUFFICIENT_HISTORY").length
    };
  }, [rows]);

  const totalSuggestedUnits = useMemo(
    () => rows.reduce((sum, r) => sum + (Number(r.suggestedOrderQuantity) || 0), 0),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "ALL" && r.stockStatus !== filter) return false;
      if (!q) return true;
      return r.productName.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q);
    });
  }, [rows, filter, search]);

  async function handleQuickRestock(row) {
    const qty = row.suggestedOrderQuantity;
    if (!qty || qty <= 0) return;
    setRestockingId(row.productId);
    try {
      await api.adjustStock(row.productId, { mode: "ADD", quantity: qty });
      toast.success(`Added ${qty} units to ${row.productName}`);
      setSelectedRow(null);
      loadForecast();
    } catch (err) {
      toast.error(err.message || "Failed to restock product");
    } finally {
      setRestockingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Demand Forecast"
        subtitle="14-day demand predictions powered by CatBoost ML (with automatic 30-day moving-average fallback)."
        actions={
          <Button variant="indigo" onClick={loadForecast} loading={loading}>
            <RefreshCw className="h-4 w-4" />
            Refresh Forecast
          </Button>
        }
      />

      {loading && !forecast ? (
        <Spinner label="Running CatBoost demand forecast..." />
      ) : (
        <>
          {/* Engine Status & Warning */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Sparkles className="h-5 w-5" />
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-indigo-950">
                    Active Engine: {meta.method || "MOVING_AVERAGE"}
                  </span>
                  <Badge tone={meta.method === "CATBOOST" ? "indigo" : "amber"}>
                    {meta.method === "CATBOOST" ? "ML Active" : "Fallback"}
                  </Badge>
                </div>
                <p className="text-xs text-indigo-800/80 mt-0.5">
                  Forecast horizon: {meta.horizonDays || 14} days starting {formatDate(meta.forecastFrom)}
                  {meta.model?.trainedAt ? ` · Trained ${formatDate(meta.model.trainedAt)}` : ""}
                </p>
              </div>
            </div>
            {meta.model?.metrics && (
              <div className="flex items-center gap-4 text-xs">
                <div>
                  <span className="text-indigo-700/70 block">CatBoost MAE</span>
                  <strong className="text-indigo-950 tabular-nums">
                    {Number(meta.model.metrics.catboostMAE).toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span className="text-indigo-700/70 block">Baseline MAE</span>
                  <strong className="text-slate-700 tabular-nums">
                    {Number(meta.model.metrics.baselineMAE).toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span className="text-indigo-700/70 block">WAPE</span>
                  <strong className="text-indigo-950 tabular-nums">
                    {(Number(meta.model.metrics.catboostWAPE) * 100).toFixed(1)}%
                  </strong>
                </div>
              </div>
            )}
          </div>

          {meta.warning && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{meta.warning}</span>
            </div>
          )}

          {/* KPI Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="SKUs to Reorder"
              value={formatNumber(counts.REORDER)}
              hint="At or below reorder point"
              icon={AlertTriangle}
              tone={counts.REORDER > 0 ? "amber" : "emerald"}
            />
            <StatCard
              label="Healthy Stock SKUs"
              value={formatNumber(counts.SUFFICIENT)}
              hint="Covered past lead time"
              icon={CheckCircle2}
              tone="emerald"
            />
            <StatCard
              label="Suggested Order Units"
              value={formatNumber(totalSuggestedUnits)}
              hint="Across all reorder alerts"
              icon={PackagePlus}
              tone="indigo"
            />
            <StatCard
              label="Insufficient History"
              value={formatNumber(counts.INSUFFICIENT_HISTORY)}
              hint="No completed sales in 30d"
              icon={Clock}
              tone="slate"
            />
          </div>

          {/* Feature Importance Chart (when CatBoost metrics exist) */}
          {(meta.model?.topFeatures || []).length > 0 && (
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-slate-900">Top CatBoost Feature Importances</h2>
              <p className="text-xs text-slate-500 mb-3">
                What drives demand predictions (lags, seasonality, holidays, weather, trend)
              </p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={meta.model.topFeatures}
                    layout="vertical"
                    margin={{ top: 0, right: 20, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="feature"
                      width={130}
                      tick={{ fontSize: 11, fill: "#334155" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip formatter={(val) => [`${val}%`, "Importance"]} />
                    <Bar dataKey="importance" fill="#4F46E5" radius={[0, 6, 6, 0]} barSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          {/* Filter Bar */}
          <Card className="p-3.5 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: "ALL", label: `All (${counts.ALL})` },
                { id: "REORDER", label: `Reorder (${counts.REORDER})` },
                { id: "SUFFICIENT", label: `Sufficient (${counts.SUFFICIENT})` },
                { id: "INSUFFICIENT_HISTORY", label: `No History (${counts.INSUFFICIENT_HISTORY})` }
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setFilter(t.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    filter === t.id
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative sm:w-64">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU or product..."
                className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              />
            </div>
          </Card>

          {/* Forecast Table */}
          <Card className="overflow-hidden">
            {filtered.length === 0 ? (
              <EmptyState
                icon={TrendingUp}
                title="No matching forecast rows"
                description="Try switching filter tabs or clearing your search."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Product</th>
                      <th className="text-right px-3 py-3 font-semibold">Stock</th>
                      <th className="text-right px-3 py-3 font-semibold">30d Sold</th>
                      <th className="text-right px-3 py-3 font-semibold">Avg/Day</th>
                      <th className="text-right px-3 py-3 font-semibold">Next 7d</th>
                      <th className="text-right px-3 py-3 font-semibold">Reorder Pt</th>
                      <th className="text-right px-3 py-3 font-semibold">Order Qty</th>
                      <th className="text-left px-3 py-3 font-semibold">Reorder By</th>
                      <th className="text-left px-4 py-3 font-semibold">Status</th>
                      <th className="text-right px-4 py-3 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((row) => (
                      <tr
                        key={row.productId}
                        onClick={() => setSelectedRow(row)}
                        className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{row.productName}</div>
                          <div className="text-[11px] text-slate-400">
                            {row.sku} {row.forecastMethod ? `· ${row.forecastMethod}` : ""}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums font-medium">
                          {row.currentStock}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                          {row.totalSoldLast30Days}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                          {row.averageDailyDemand}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums font-semibold text-indigo-700">
                          {row.forecastNext7Days}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                          {row.reorderPoint}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums font-bold text-slate-900">
                          {row.suggestedOrderQuantity ?? "—"}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {row.reorderDate ? formatDate(row.reorderDate) : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            tone={
                              row.stockStatus === "REORDER"
                                ? "amber"
                                : row.stockStatus === "SUFFICIENT"
                                  ? "emerald"
                                  : "slate"
                            }
                          >
                            {row.stockStatus === "INSUFFICIENT_HISTORY" ? "NO HISTORY" : row.stockStatus}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          {row.stockStatus === "REORDER" && row.suggestedOrderQuantity > 0 ? (
                            <Button
                              size="sm"
                              loading={restockingId === row.productId}
                              onClick={() => handleQuickRestock(row)}
                            >
                              +{row.suggestedOrderQuantity}
                            </Button>
                          ) : (
                            <Button variant="ghost" size="sm" onClick={() => setSelectedRow(row)}>
                              Chart
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {/* Product Daily Forecast Modal */}
      <Modal
        open={Boolean(selectedRow)}
        onClose={() => setSelectedRow(null)}
        title={selectedRow?.productName || "Daily Forecast"}
        subtitle={
          selectedRow
            ? `${selectedRow.sku} · Stock: ${selectedRow.currentStock} · Reorder point: ${selectedRow.reorderPoint}`
            : ""
        }
        size="lg"
      >
        {selectedRow && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200/70">
                <div className="text-slate-500">Avg Daily</div>
                <div className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                  {selectedRow.averageDailyDemand}
                </div>
              </div>
              <div className="rounded-xl bg-indigo-50 p-3 border border-indigo-200/70">
                <div className="text-indigo-700">Next 7 Days</div>
                <div className="text-lg font-bold text-indigo-950 mt-0.5 tabular-nums">
                  {selectedRow.forecastNext7Days}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 p-3 border border-amber-200/70">
                <div className="text-amber-700">Days to Safety</div>
                <div className="text-lg font-bold text-amber-950 mt-0.5 tabular-nums">
                  {selectedRow.daysUntilStockout !== null ? `${selectedRow.daysUntilStockout}d` : ">90d"}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3 border border-emerald-200/70">
                <div className="text-emerald-700">Order Qty</div>
                <div className="text-lg font-bold text-emerald-950 mt-0.5 tabular-nums">
                  {selectedRow.suggestedOrderQuantity ?? "—"}
                </div>
              </div>
            </div>

            {(selectedRow.dailyForecast || []).length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Not enough sales history to plot daily predictions yet.
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={selectedRow.dailyForecast.map((d) => ({
                      ...d,
                      label: formatDate(d.date, { year: false })
                    }))}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="fcGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#4F46E5" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} width={36} />
                    <Tooltip formatter={(val) => [`${val} units`, "Predicted demand"]} />
                    <Area
                      type="monotone"
                      dataKey="quantity"
                      stroke="#4F46E5"
                      strokeWidth={2.2}
                      fill="url(#fcGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              {selectedRow.stockStatus === "REORDER" && selectedRow.suggestedOrderQuantity > 0 && (
                <Button
                  loading={restockingId === selectedRow.productId}
                  onClick={() => handleQuickRestock(selectedRow)}
                >
                  <PackagePlus className="h-4 w-4" />
                  Restock +{selectedRow.suggestedOrderQuantity} units
                </Button>
              )}
              <Button variant="secondary" onClick={() => setSelectedRow(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

