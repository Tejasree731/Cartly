import { useCallback, useEffect, useState } from "react";
import { Search, ReceiptText, ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Badge, Button, Card, EmptyState, PageHeader, Spinner } from "../components/ui";
import ReceiptModal from "../components/ReceiptModal";
import { formatCurrency, formatDateTime, formatNumber } from "../lib/format";

export default function SalesPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [sales, setSales] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [summary, setSummary] = useState({ completedCount: 0, completedRevenue: 0 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [page, setPage] = useState(1);

  const [selectedSale, setSelectedSale] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const fetchSales = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSales({
        search: search.trim(),
        status,
        paymentMethod,
        page,
        limit: 15
      });
      setSales(res.data || []);
      setPagination(res.pagination || { page: 1, totalPages: 1, total: 0 });
      setSummary(res.summary || { completedCount: 0, completedRevenue: 0 });
    } catch (err) {
      toast.error(err.message || "Failed to load sales history");
    } finally {
      setLoading(false);
    }
  }, [search, status, paymentMethod, page, toast]);

  useEffect(() => {
    const timer = setTimeout(fetchSales, 220);
    return () => clearTimeout(timer);
  }, [fetchSales]);

  async function handleStatusChange(saleId, nextStatus) {
    setUpdatingStatus(true);
    try {
      const res = await api.updateSaleStatus(saleId, nextStatus);
      toast.success(res.message || `Sale marked ${nextStatus}`);
      setSelectedSale(res.data);
      fetchSales();
    } catch (err) {
      toast.error(err.message || "Could not update sale status");
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales History"
        subtitle="Inspect invoices, filter by payment method, and manage refunds."
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Card className="px-4 py-3.5">
          <div className="text-xs text-slate-500">Matching Invoices</div>
          <div className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
            {formatNumber(pagination.total)}
          </div>
        </Card>
        <Card className="px-4 py-3.5">
          <div className="text-xs text-slate-500">Completed Sales</div>
          <div className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
            {formatNumber(summary.completedCount)}
          </div>
        </Card>
        <Card className="px-4 py-3.5">
          <div className="text-xs text-slate-500">Completed Revenue</div>
          <div className="text-xl font-bold text-emerald-700 mt-0.5 tabular-nums">
            {formatCurrency(summary.completedRevenue)}
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search invoice #, customer, or cashier..."
            className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
          />
        </div>
        <select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="REFUNDED">Refunded</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <select
          value={paymentMethod}
          onChange={(e) => {
            setPage(1);
            setPaymentMethod(e.target.value);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Payments</option>
          <option value="UPI">UPI</option>
          <option value="CARD">Card</option>
          <option value="CASH">Cash</option>
        </select>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <Spinner label="Loading sales..." />
        ) : sales.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="No sales found"
            description="Complete a checkout on the POS screen or adjust your filters."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Invoice</th>
                    <th className="text-left px-4 py-3 font-semibold">Date</th>
                    <th className="text-left px-4 py-3 font-semibold">Customer</th>
                    <th className="text-left px-4 py-3 font-semibold">Cashier</th>
                    <th className="text-left px-4 py-3 font-semibold">Payment</th>
                    <th className="text-left px-4 py-3 font-semibold">Status</th>
                    <th className="text-right px-4 py-3 font-semibold">Total</th>
                    <th className="text-right px-4 py-3 font-semibold">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {sale.invoiceNumber}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(sale.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {sale.customer?.name || <span className="text-slate-400">Walk-in</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {sale.user?.name || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="slate">{sale.paymentMethod}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            sale.status === "COMPLETED"
                              ? "emerald"
                              : sale.status === "REFUNDED"
                                ? "amber"
                                : "rose"
                          }
                        >
                          {sale.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(sale.total)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => setSelectedSale(sale)}>
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} invoices)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <ReceiptModal
        sale={selectedSale}
        open={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
        canManage={isAdmin}
        updating={updatingStatus}
        onStatusChange={handleStatusChange}
      />
    </div>
  );
}

