import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  IndianRupee,
  ShoppingBag,
  AlertTriangle,
  TrendingUp,
  Users,
  Sparkles,
  ArrowUpRight,
  ShoppingCart,
  PackageX
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar
} from "recharts";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Badge, Button, Card, PageHeader, Spinner, StatCard } from "../components/ui";
import { formatCurrency, formatDate, formatDateTime, formatNumber } from "../lib/format";

const PIE_COLORS = ["#059669", "#4F46E5", "#0EA5E9", "#F59E0B"];

export default function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const [days, setDays] = useState(14);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getDashboardSummary(days)
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch((err) => {
        if (active) toast.error(err.message || "Failed to load dashboard");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [days, toast]);

  if (loading && !data) {
    return <Spinner label="Loading store analytics..." />;
  }

  const kpis = data?.kpis || {};
  const trendData = (data?.dailyTrend || []).map((d) => ({
    ...d,
    label: formatDate(d.date, { year: false })
  }));
  const lowStockProducts = data?.lowStockProducts || [];
  const outOfStockProducts = data?.outOfStockProducts || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Good day, ${user?.name?.split(" ")[0] || "Team"}`}
        subtitle="Real-time overview of revenue, gross profit, stock health, and store activity."
        actions={
          <>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium">
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  onClick={() => setDays(d)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    days === d ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
            <Link to="/pos">
              <Button>
                <ShoppingCart className="h-4 w-4" />
                Open POS
              </Button>
            </Link>
          </>
        }
      />

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Today's Revenue"
          value={formatCurrency(kpis.todayRevenue, true)}
          hint={`${formatNumber(kpis.todaySales)} orders · Profit ${formatCurrency(kpis.todayProfit, true)} (${kpis.todayMarginPercent ?? 0}%)`}
          icon={IndianRupee}
          tone="emerald"
        />
        <StatCard
          label="Total Revenue"
          value={formatCurrency(kpis.totalRevenue, true)}
          hint={`Avg order ${formatCurrency(kpis.averageOrderValue, true)} · ${formatNumber(kpis.totalSales)} orders`}
          icon={ShoppingBag}
          tone="indigo"
        />
        <StatCard
          label="Gross Profit"
          value={formatCurrency(kpis.grossProfit, true)}
          hint={`${kpis.profitMarginPercent ?? 0}% net margin · Cost ${formatCurrency(kpis.totalCost, true)}`}
          icon={TrendingUp}
          tone="sky"
        />
        <StatCard
          label="Low Stock Alerts"
          value={formatNumber(kpis.lowStockCount)}
          hint={`${formatNumber(kpis.outOfStockCount)} out of stock · Stock value ${formatCurrency(kpis.inventoryRetailValue, true)}`}
          icon={AlertTriangle}
          tone={kpis.lowStockCount > 0 ? "amber" : "emerald"}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Revenue & Profit Trend</h2>
              <p className="text-xs text-slate-500">
                Completed sales vs gross profit over the last {days} days ({data?.storeTimezone || "Asia/Kolkata"})
              </p>
            </div>
            {isAdmin && (
              <Link
                to="/forecast"
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                <Sparkles className="h-3.5 w-3.5" />
                View AI Forecast
              </Link>
            )}
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#4F46E5" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  width={48}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E2E8F0",
                    boxShadow: "0 10px 25px rgba(15,23,42,0.08)",
                    fontSize: "12px"
                  }}
                  formatter={(value, name) => [
                    formatCurrency(value),
                    name === "profit" ? "Gross Profit" : "Revenue"
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#059669"
                  strokeWidth={2.2}
                  fill="url(#revGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  stroke="#4F46E5"
                  strokeWidth={2}
                  fill="url(#profGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Payment Methods</h2>
            <p className="text-xs text-slate-500">Share of completed revenue</p>
          </div>
          {(data?.paymentBreakdown || []).length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              No sales yet
            </div>
          ) : (
            <>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.paymentBreakdown}
                      dataKey="revenue"
                      nameKey="method"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={3}
                    >
                      {data.paymentBreakdown.map((entry, idx) => (
                        <Cell key={entry.method} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => formatCurrency(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 mt-2">
                {data.paymentBreakdown.map((p, idx) => (
                  <div key={p.method} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-700 font-medium">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      {p.method} ({p.count})
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(p.revenue, true)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* Stock Alerts Row: Out of Stock + Low Stock */}
      {(outOfStockProducts.length > 0 || lowStockProducts.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <PackageX className="h-4 w-4 text-rose-600" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Out of Stock ({kpis.outOfStockCount ?? outOfStockProducts.length})
                  </h2>
                  <p className="text-xs text-slate-500">Products with 0 units available</p>
                </div>
              </div>
              <Link to="/products" className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-0.5">
                Restock <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {outOfStockProducts.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No out-of-stock products.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {outOfStockProducts.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {p.sku}{p.supplier ? ` · ${p.supplier}` : ""}
                      </div>
                    </div>
                    <Badge tone="rose">0 / min {p.minStock}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Low Stock Watchlist ({Math.max(0, (kpis.lowStockCount ?? 0) - (kpis.outOfStockCount ?? 0))})
                  </h2>
                  <p className="text-xs text-slate-500">Active stock at or below safety threshold</p>
                </div>
              </div>
              <Link to="/products" className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-0.5">
                Manage <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {lowStockProducts.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No low-stock items right now.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {lowStockProducts.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {p.sku}{p.category ? ` · ${p.category}` : ""}{p.supplier ? ` · ${p.supplier}` : ""}
                      </div>
                    </div>
                    <Badge tone="amber">{p.stock} / min {p.minStock}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Bottom Row: Top Products + Recent Sales */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Top Selling Products</h2>
              <p className="text-xs text-slate-500">Revenue and gross profit contribution</p>
            </div>
            <Link to="/products" className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-0.5">
              Inventory <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {(data?.topProducts || []).length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">No product sales recorded yet.</div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.topProducts.map((p) => ({
                    ...p,
                    shortName: p.name.length > 20 ? `${p.name.slice(0, 18)}…` : p.name
                  }))}
                  layout="vertical"
                  margin={{ top: 0, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: "#64748B" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={126}
                    tick={{ fontSize: 11, fill: "#334155" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      formatCurrency(value),
                      name === "profit" ? "Gross Profit" : "Revenue"
                    ]}
                  />
                  <Bar dataKey="revenue" fill="#4F46E5" radius={[0, 6, 6, 0]} barSize={14} />
                  <Bar dataKey="profit" fill="#059669" radius={[0, 6, 6, 0]} barSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Transactions</h2>
              <p className="text-xs text-slate-500">Latest invoices from the POS counter</p>
            </div>
            <Link to="/sales" className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-0.5">
              All sales <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {(data?.recentSales || []).length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">No recent transactions yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentSales.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900 tabular-nums">
                        {s.invoiceNumber}
                      </span>
                      <Badge
                        tone={
                          s.status === "COMPLETED"
                            ? "emerald"
                            : s.status === "REFUNDED"
                              ? "amber"
                              : "rose"
                        }
                      >
                        {s.status}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {s.customer?.name || "Walk-in"} · {s._count?.items || 0} items · {formatDateTime(s.createdAt)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(s.total)}
                    </div>
                    <div className="text-[10px] font-medium text-slate-400">{s.paymentMethod}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Category & Quick Links */}
      {(data?.categorySales || []).length > 0 && (
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Revenue & Margin by Category</h2>
              <p className="text-xs text-slate-500">Contribution across your catalog</p>
            </div>
            <Users className="h-4 w-4 text-slate-300" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.categorySales.map((cat) => (
              <div
                key={cat.category}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 truncate">{cat.category}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {formatNumber(cat.unitsSold)} units · Profit {formatCurrency(cat.profit, true)} ({cat.marginPercent ?? 0}%)
                  </div>
                </div>
                <div className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                  {formatCurrency(cat.revenue, true)}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
