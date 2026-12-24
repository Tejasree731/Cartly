import { Printer, CheckCircle2, RotateCcw, Ban } from "lucide-react";
import { Badge, Button, Modal } from "./ui";
import { formatCurrency, formatDateTime } from "../lib/format";

export default function ReceiptModal({ sale, open, onClose, onStatusChange, canManage = false, updating = false }) {
  if (!sale) return null;

  const statusTone =
    sale.status === "COMPLETED" ? "emerald" : sale.status === "REFUNDED" ? "amber" : "rose";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Invoice ${sale.invoiceNumber}`}
      subtitle={`Issued ${formatDateTime(sale.createdAt)}`}
      size="md"
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200/70 px-4 py-3">
          <div className="space-y-0.5 text-xs">
            <div className="text-slate-500">Customer</div>
            <div className="font-semibold text-slate-900">
              {sale.customer ? sale.customer.name : "Walk-in Customer"}
            </div>
            {sale.customer?.phone && <div className="text-slate-500">{sale.customer.phone}</div>}
          </div>
          <div className="text-right space-y-1">
            <Badge tone={statusTone}>
              <CheckCircle2 className="h-3 w-3" />
              {sale.status}
            </Badge>
            <div className="text-xs font-medium text-slate-600">{sale.paymentMethod}</div>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="text-left px-3.5 py-2 font-semibold">Item</th>
                <th className="text-right px-3 py-2 font-semibold">Qty</th>
                <th className="text-right px-3 py-2 font-semibold">Price</th>
                <th className="text-right px-3.5 py-2 font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(sale.items || []).map((item) => (
                <tr key={item.id}>
                  <td className="px-3.5 py-2.5">
                    <div className="font-medium text-slate-900">{item.product?.name || `Product #${item.productId}`}</div>
                    <div className="text-[11px] text-slate-400">{item.product?.sku}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{item.quantity}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                    {formatCurrency(item.unitPrice)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums font-medium text-slate-900">
                    {formatCurrency(Number(item.unitPrice) * item.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-1.5 text-sm border-t border-slate-100 pt-3">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatCurrency(sale.subtotal)}</span>
          </div>
          {Number(sale.discount) > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Discount</span>
              <span className="tabular-nums">−{formatCurrency(sale.discount)}</span>
            </div>
          )}
          <div className="flex justify-between text-slate-600">
            <span>Tax</span>
            <span className="tabular-nums">{formatCurrency(sale.tax)}</span>
          </div>
          <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
            <span>Total Paid</span>
            <span className="tabular-nums">{formatCurrency(sale.total)}</span>
          </div>
        </div>

        <div className="text-[11px] text-slate-400">
          Served by {sale.user?.name || "Staff"}
        </div>

        <div className="no-print flex items-center justify-between gap-2 pt-2 border-t border-slate-100 flex-wrap">
          <div className="flex items-center gap-2">
            {canManage && sale.status === "COMPLETED" && onStatusChange && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={updating}
                  onClick={() => onStatusChange(sale.id, "REFUNDED")}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Refund
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  loading={updating}
                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  onClick={() => onStatusChange(sale.id, "CANCELLED")}
                >
                  <Ban className="h-3.5 w-3.5" />
                  Cancel
                </Button>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print Receipt
            </Button>
            <Button size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

