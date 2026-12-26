import { useCallback, useEffect, useState } from "react";
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Package,
  AlertTriangle,
  SlidersHorizontal
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea
} from "../components/ui";
import { formatCurrency } from "../lib/format";

const EMPTY_FORM = {
  name: "",
  sku: "",
  barcode: "",
  description: "",
  buyPrice: "",
  sellPrice: "",
  stock: "0",
  minStock: "10",
  leadTimeDays: "3",
  categoryId: "",
  supplierId: ""
};

export default function ProductsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [stockTarget, setStockTarget] = useState(null);
  const [stockMode, setStockMode] = useState("ADD");
  const [stockType, setStockType] = useState("ADJUSTMENT");
  const [stockQty, setStockQty] = useState("10");
  const [stockNote, setStockNote] = useState("");
  const [adjusting, setAdjusting] = useState(false);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getProducts({ search: search.trim(), lowStock: lowStockOnly });
      setProducts(res.data || []);
    } catch (err) {
      toast.error(err.message || "Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [search, lowStockOnly, toast]);

  useEffect(() => {
    const timer = setTimeout(fetchProducts, 200);
    return () => clearTimeout(timer);
  }, [fetchProducts]);

  useEffect(() => {
    Promise.all([api.getCategories(), api.getSuppliers()])
      .then(([catRes, supRes]) => {
        setCategories(catRes.data || []);
        setSuppliers(supRes.data || []);
      })
      .catch(() => {});
  }, []);

  function openCreate() {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      categoryId: categories[0]?.id ? String(categories[0].id) : ""
    });
    setModalOpen(true);
  }

  function openEdit(product) {
    setEditing(product);
    setForm({
      name: product.name,
      sku: product.sku,
      barcode: product.barcode || "",
      description: product.description || "",
      buyPrice: String(product.buyPrice),
      sellPrice: String(product.sellPrice),
      stock: String(product.stock),
      minStock: String(product.minStock),
      leadTimeDays: String(product.leadTimeDays),
      categoryId: product.categoryId ? String(product.categoryId) : "",
      supplierId: product.supplierId ? String(product.supplierId) : ""
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        sku: form.sku,
        barcode: form.barcode || null,
        description: form.description || null,
        buyPrice: Number(form.buyPrice),
        sellPrice: Number(form.sellPrice),
        minStock: Number(form.minStock),
        leadTimeDays: Number(form.leadTimeDays),
        categoryId: Number(form.categoryId),
        supplierId: form.supplierId ? Number(form.supplierId) : null,
        ...(editing ? {} : { stock: Number(form.stock) })
      };

      if (editing) {
        await api.updateProduct(editing.id, payload);
        toast.success("Product updated");
      } else {
        await api.createProduct(payload);
        toast.success("Product created");
      }
      setModalOpen(false);
      fetchProducts();
    } catch (err) {
      toast.error(err.message || "Failed to save product");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate(product) {
    if (!window.confirm(`Deactivate "${product.name}"? Historical sales remain intact.`)) return;
    try {
      await api.deleteProduct(product.id);
      toast.success("Product deactivated");
      fetchProducts();
    } catch (err) {
      toast.error(err.message || "Failed to deactivate product");
    }
  }

  function openAdjustStock(product) {
    setStockTarget(product);
    setStockMode("ADD");
    setStockType("ADJUSTMENT");
    setStockQty("10");
    setStockNote("");
  }

  async function handleAdjustStock(e) {
    e.preventDefault();
    if (!stockTarget) return;
    if (stockNote.trim().length < 3) {
      toast.error("Please enter a reason (at least 3 characters)");
      return;
    }
    setAdjusting(true);
    try {
      await api.adjustStock(stockTarget.id, {
        mode: stockMode,
        quantity: Number(stockQty),
        type: stockMode === "ADD" ? stockType : "ADJUSTMENT",
        note: stockNote.trim()
      });
      toast.success(`Stock updated for ${stockTarget.name}`);
      setStockTarget(null);
      fetchProducts();
    } catch (err) {
      toast.error(err.message || "Failed to update stock");
    } finally {
      setAdjusting(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Products & Stock"
        subtitle="Manage catalog pricing, lead times, reorder thresholds, and live inventory."
        actions={
          isAdmin && (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add Product
            </Button>
          )
        }
      />

      <Card className="p-3.5 flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, SKU, or barcode..."
            className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
          />
        </div>
        <button
          type="button"
          onClick={() => setLowStockOnly((v) => !v)}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors ${
            lowStockOnly
              ? "bg-amber-50 border-amber-300 text-amber-800"
              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          Low Stock Only
        </button>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <Spinner label="Loading inventory..." />
        ) : products.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No products found"
            description={
              lowStockOnly
                ? "Great news! All products are currently above their minimum stock threshold."
                : "Add your first product to start tracking inventory and making POS sales."
            }
            action={
              isAdmin &&
              !lowStockOnly && (
                <Button onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Add Product
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Product</th>
                  <th className="text-left px-4 py-3 font-semibold">Category</th>
                  <th className="text-right px-4 py-3 font-semibold">Buy</th>
                  <th className="text-right px-4 py-3 font-semibold">Sell</th>
                  <th className="text-right px-4 py-3 font-semibold">Margin</th>
                  <th className="text-center px-4 py-3 font-semibold">Stock</th>
                  <th className="text-center px-4 py-3 font-semibold">Lead Time</th>
                  {isAdmin && <th className="text-right px-4 py-3 font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => {
                  const buy = Number(p.buyPrice);
                  const sell = Number(p.sellPrice);
                  const margin = sell > 0 ? (((sell - buy) / sell) * 100).toFixed(0) : 0;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {p.sku}
                          {p.supplier?.name ? ` · ${p.supplier.name}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="slate">{p.category?.name || "—"}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-500">
                        {formatCurrency(buy)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900">
                        {formatCurrency(sell)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs font-medium text-emerald-700">
                        {margin}%
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex flex-col items-center">
                          <Badge tone={p.stock === 0 ? "rose" : p.isLowStock ? "amber" : "emerald"}>
                            {p.stock} units
                          </Badge>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            min {p.minStock}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-slate-600 tabular-nums">
                        {p.leadTimeDays}d
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openAdjustStock(p)}
                              title="Adjust stock"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              Stock
                            </Button>
                            <button
                              onClick={() => openEdit(p)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              title="Edit"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => handleDeactivate(p)}
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Deactivate"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create/Edit Product Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Product" : "Add New Product"}
        subtitle="Configure pricing, safety stock threshold, and supplier lead time."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Product Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              className="sm:col-span-2"
            />
            <Input
              label="SKU *"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              required
            />
            <Input
              label="Barcode"
              value={form.barcode}
              onChange={(e) => setForm({ ...form, barcode: e.target.value })}
            />
            <Select
              label="Category *"
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
              required
            >
              <option value="" disabled>Select category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Select
              label="Supplier"
              value={form.supplierId}
              onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
            >
              <option value="">None</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
            <Input
              label="Buy Price (₹) *"
              type="number"
              step="0.01"
              min="0.01"
              value={form.buyPrice}
              onChange={(e) => setForm({ ...form, buyPrice: e.target.value })}
              required
            />
            <Input
              label="Sell Price (₹) *"
              type="number"
              step="0.01"
              min="0.01"
              value={form.sellPrice}
              onChange={(e) => setForm({ ...form, sellPrice: e.target.value })}
              required
            />
            {!editing && (
              <Input
                label="Opening Stock"
                type="number"
                min="0"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                required
              />
            )}
            <Input
              label="Safety Stock (minStock)"
              type="number"
              min="0"
              value={form.minStock}
              onChange={(e) => setForm({ ...form, minStock: e.target.value })}
              required
            />
            <Input
              label="Lead Time (days)"
              type="number"
              min="0"
              value={form.leadTimeDays}
              onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })}
              required
            />
          </div>
          <Textarea
            label="Description"
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>
              {editing ? "Save Changes" : "Create Product"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title="Adjust Stock"
        subtitle={stockTarget ? `${stockTarget.name} · Current stock: ${stockTarget.stock} units` : ""}
        size="sm"
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "ADD", label: "Add (+)" },
              { id: "SUBTRACT", label: "Remove (−)" },
              { id: "SET", label: "Set Exact" }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setStockMode(m.id);
                  if (m.id !== "ADD") setStockType("ADJUSTMENT");
                }}
                className={`py-2 rounded-lg border text-xs font-semibold transition-colors ${
                  stockMode === m.id
                    ? "bg-emerald-50 border-emerald-500 text-emerald-800"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {stockMode === "ADD" && (
            <Select
              label="Movement Type"
              value={stockType}
              onChange={(e) => setStockType(e.target.value)}
            >
              <option value="ADJUSTMENT">Manual Adjustment</option>
              <option value="PURCHASE">Supplier Purchase / Restock</option>
            </Select>
          )}
          <Input
            label="Quantity"
            type="number"
            min="0"
            value={stockQty}
            onChange={(e) => setStockQty(e.target.value)}
            required
          />
          <Input
            label="Reason / Note *"
            placeholder="e.g. Supplier delivery #104, damaged items, cycle count"
            value={stockNote}
            onChange={(e) => setStockNote(e.target.value)}
            minLength={3}
            maxLength={255}
            required
          />
          <div className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
            Resulting stock:{" "}
            <strong className="text-slate-900 tabular-nums">
              {stockTarget
                ? stockMode === "ADD"
                  ? stockTarget.stock + (Number(stockQty) || 0)
                  : stockMode === "SUBTRACT"
                    ? stockTarget.stock - (Number(stockQty) || 0)
                    : Number(stockQty) || 0
                : 0}{" "}
              units
            </strong>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setStockTarget(null)}>Cancel</Button>
            <Button type="submit" loading={adjusting}>Update Stock</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

