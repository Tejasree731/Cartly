import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  CreditCard,
  Banknote,
  Smartphone,
  UserRound,
  CheckCircle2
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Badge, Button, Card, EmptyState, PageHeader, Spinner } from "../components/ui";
import ReceiptModal from "../components/ReceiptModal";
import { cn, formatCurrency } from "../lib/format";

const PAYMENT_OPTIONS = [
  { id: "UPI", label: "UPI", icon: Smartphone },
  { id: "CARD", label: "Card", icon: CreditCard },
  { id: "CASH", label: "Cash", icon: Banknote }
];

export default function POSPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [salesConfig, setSalesConfig] = useState({
    taxRatePercent: 5,
    cashierMaxDiscountPercent: 10
  });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [discount, setDiscount] = useState("0");
  const [checkingOut, setCheckingOut] = useState(false);
  const [receiptSale, setReceiptSale] = useState(null);

  async function loadCatalog() {
    try {
      const [prodRes, catRes, custRes, configRes] = await Promise.all([
        api.getProducts(),
        api.getCategories(),
        api.getCustomers(),
        api.getSalesConfig().catch(() => null)
      ]);
      setProducts(prodRes.data || []);
      setCategories(catRes.data || []);
      setCustomers(custRes.data || []);
      if (configRes?.data) {
        setSalesConfig({
          taxRatePercent: Number(configRes.data.taxRatePercent ?? 5),
          cashierMaxDiscountPercent: Number(configRes.data.cashierMaxDiscountPercent ?? 10)
        });
      }
    } catch (err) {
      toast.error(err.message || "Failed to load POS catalog");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat = activeCategory === "ALL" || String(p.categoryId) === String(activeCategory);
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, search, activeCategory]);

  const cartMap = useMemo(() => {
    const m = new Map();
    cart.forEach((c) => m.set(c.product.id, c.quantity));
    return m;
  }, [cart]);

  function addToCart(product) {
    if (product.stock <= 0) {
      toast.error(`${product.name} is out of stock`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) {
          toast.info(`Only ${product.stock} in stock for ${product.name}`);
          return prev;
        }
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  }

  function updateQty(productId, delta) {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== productId) return i;
          const next = i.quantity + delta;
          if (next > i.product.stock) {
            toast.info(`Max available stock is ${i.product.stock}`);
            return i;
          }
          return { ...i, quantity: next };
        })
        .filter((i) => i.quantity > 0)
    );
  }

  function removeItem(productId) {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  }

  function clearCart() {
    setCart([]);
    setDiscount("0");
    setCustomerId("");
  }

  const subtotal = useMemo(
    () => cart.reduce((sum, i) => sum + Number(i.product.sellPrice) * i.quantity, 0),
    [cart]
  );
  const rawDiscount = Math.max(0, Number(discount) || 0);
  const maxCashierDiscount =
    Math.round(((subtotal * salesConfig.cashierMaxDiscountPercent) / 100 + Number.EPSILON) * 100) / 100;
  const maxAllowedDiscount = isAdmin ? subtotal : Math.min(subtotal, maxCashierDiscount);
  const discountVal = Math.min(rawDiscount, maxAllowedDiscount);
  const discountExceedsCashierCap = !isAdmin && subtotal > 0 && rawDiscount > maxCashierDiscount;

  const taxable = Math.max(0, subtotal - discountVal);
  const taxRateVal = salesConfig.taxRatePercent;
  const taxVal = Math.round(((taxable * taxRateVal) / 100 + Number.EPSILON) * 100) / 100;
  const grandTotal = Math.round((taxable + taxVal + Number.EPSILON) * 100) / 100;

  async function handleCheckout() {
    if (cart.length === 0) return;
    if (discountExceedsCashierCap) {
      toast.error(
        `Cashiers can apply at most ${salesConfig.cashierMaxDiscountPercent}% discount (${formatCurrency(maxCashierDiscount)})`
      );
      return;
    }

    setCheckingOut(true);
    try {
      const res = await api.createSale({
        paymentMethod,
        customerId: customerId ? Number(customerId) : null,
        discount: discountVal,
        items: cart.map((i) => ({ productId: i.product.id, quantity: i.quantity }))
      });
      toast.success(`Sale ${res.data.invoiceNumber} completed!`);
      setReceiptSale(res.data);
      clearCart();
      await loadCatalog();
    } catch (err) {
      toast.error(err.message || "Checkout failed");
    } finally {
      setCheckingOut(false);
    }
  }

  if (loading) {
    return <Spinner label="Loading POS terminal..." />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="POS Checkout"
        subtitle="Click products or scan barcode to add items to the cart."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Product Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <Card className="p-3.5 space-y-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by product name, SKU, or barcode..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-3 py-2.5 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setActiveCategory("ALL")}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors",
                  activeCategory === "ALL"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                )}
              >
                All ({products.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(String(cat.id))}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors",
                    String(activeCategory) === String(cat.id)
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </Card>

          {filteredProducts.length === 0 ? (
            <Card>
              <EmptyState
                icon={ShoppingCart}
                title="No matching products"
                description="Try clearing your search filter or choosing another category."
              />
            </Card>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredProducts.map((product) => {
                const inCartQty = cartMap.get(product.id) || 0;
                const outOfStock = product.stock <= 0;
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => addToCart(product)}
                    className={cn(
                      "text-left rounded-2xl border p-3.5 bg-white transition-all flex flex-col justify-between min-h-[126px]",
                      outOfStock
                        ? "opacity-55 border-slate-200 bg-slate-50"
                        : inCartQty > 0
                          ? "border-emerald-500 ring-2 ring-emerald-500/15 shadow-sm"
                          : "border-slate-200/90 hover:border-emerald-300 hover:shadow-sm"
                    )}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-[10px] font-medium text-slate-400 truncate">
                          {product.sku}
                        </span>
                        {inCartQty > 0 && (
                          <span className="h-5 min-w-5 px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">
                            {inCartQty}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 mt-1 line-clamp-2 leading-snug">
                        {product.name}
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-2 mt-3 pt-2 border-t border-slate-100">
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatCurrency(product.sellPrice)}
                      </span>
                      <Badge tone={outOfStock ? "rose" : product.isLowStock ? "amber" : "slate"}>
                        {outOfStock ? "Out" : `${product.stock} left`}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Cart & Checkout Panel */}
        <Card className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-6 overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Current Bill ({cart.reduce((s, i) => s + i.quantity, 0)})
              </h2>
            </div>
            {cart.length > 0 && (
              <button
                onClick={clearCart}
                className="text-xs font-medium text-slate-400 hover:text-rose-600"
              >
                Clear
              </button>
            )}
          </div>

          {/* Customer Selector */}
          <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1.5">
              <UserRound className="h-3.5 w-3.5" />
              Customer (optional)
            </label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
            >
              <option value="">Walk-in Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Cart Lines */}
          <div className="flex-1 max-h-[300px] overflow-y-auto divide-y divide-slate-100 px-4">
            {cart.length === 0 ? (
              <div className="py-12 text-center">
                <ShoppingCart className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-500">Cart is empty</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Select products on the left to start billing.</p>
              </div>
            ) : (
              cart.map(({ product, quantity }) => (
                <div key={product.id} className="py-3 flex items-center gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {product.name}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {formatCurrency(product.sellPrice)} each
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 p-0.5">
                    <button
                      onClick={() => updateQty(product.id, -1)}
                      className="h-6 w-6 rounded flex items-center justify-center hover:bg-slate-100 text-slate-600"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center text-xs font-semibold tabular-nums">
                      {quantity}
                    </span>
                    <button
                      onClick={() => updateQty(product.id, 1)}
                      className="h-6 w-6 rounded flex items-center justify-center hover:bg-slate-100 text-slate-600"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="text-right w-16 text-xs font-bold text-slate-900 tabular-nums">
                    {formatCurrency(Number(product.sellPrice) * quantity)}
                  </div>
                  <button
                    onClick={() => removeItem(product.id)}
                    className="text-slate-300 hover:text-rose-500 p-0.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Totals & Payment */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/50 space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-slate-500">
                  Discount (₹)
                </label>
                {!isAdmin && subtotal > 0 && (
                  <span className="text-[10px] text-slate-400">
                    Max {salesConfig.cashierMaxDiscountPercent}% ({formatCurrency(maxCashierDiscount)})
                  </span>
                )}
              </div>
              <input
                type="number"
                min="0"
                step="1"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className={cn(
                  "w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs tabular-nums focus:outline-none focus:ring-2",
                  discountExceedsCashierCap
                    ? "border-rose-400 focus:ring-rose-500/25"
                    : "border-slate-200 focus:ring-emerald-500/25"
                )}
              />
              {discountExceedsCashierCap && (
                <p className="text-[11px] text-rose-600 mt-1">
                  Exceeds cashier discount limit ({salesConfig.cashierMaxDiscountPercent}% max).
                </p>
              )}
            </div>

            <div>
              <div className="text-[11px] font-medium text-slate-500 mb-1.5">Payment Method</div>
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={cn(
                        "flex flex-col items-center gap-1 py-2 rounded-xl border text-xs font-medium transition-colors",
                        active
                          ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1 text-xs pt-2 border-t border-slate-200/80">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatCurrency(subtotal)}</span>
              </div>
              {discountVal > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="tabular-nums">−{formatCurrency(discountVal)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-500">
                <span>GST / Tax ({taxRateVal}%)</span>
                <span className="tabular-nums">{formatCurrency(taxVal)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 pt-1.5">
                <span>Total</span>
                <span className="tabular-nums">{formatCurrency(grandTotal)}</span>
              </div>
            </div>

            <Button
              size="lg"
              className="w-full"
              disabled={cart.length === 0 || discountExceedsCashierCap}
              loading={checkingOut}
              onClick={handleCheckout}
            >
              <CheckCircle2 className="h-4 w-4" />
              Complete Sale · {formatCurrency(grandTotal)}
            </Button>
          </div>
        </Card>
      </div>

      <ReceiptModal
        sale={receiptSale}
        open={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
      />
    </div>
  );
}
