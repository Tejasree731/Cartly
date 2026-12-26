const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export function getToken() {
  return localStorage.getItem("cartly_token");
}

export function setToken(token) {
  if (token) {
    localStorage.setItem("cartly_token", token);
  } else {
    localStorage.removeItem("cartly_token");
  }
}

export function getGoogleAuthUrl() {
  return `${API_BASE}/api/auth/google`;
}

export class ApiError extends Error {
  constructor(message, status, errors = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const config = {
    method: options.method || "GET",
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {})
  };

  const response = await fetch(`${API_BASE}${path}`, config);
  let payload = null;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    if (response.status === 401 && !options.skipAuthRedirect && getToken()) {
      setToken(null);
      window.dispatchEvent(new Event("cartly:unauthorized"));
    }
    throw new ApiError(
      payload?.message || `Request failed (${response.status})`,
      response.status,
      payload?.errors || null
    );
  }

  return payload;
}

export const api = {
  // Health
  health: () => apiRequest("/api/health", { skipAuthRedirect: true }),

  // Auth
  login: (body) => apiRequest("/api/auth/login", { method: "POST", body, skipAuthRedirect: true }),
  register: (body) => apiRequest("/api/auth/register", { method: "POST", body, skipAuthRedirect: true }),
  me: () => apiRequest("/api/auth/me"),
  listUsers: () => apiRequest("/api/auth/users"),
  updateUserRole: (id, role) =>
    apiRequest(`/api/auth/users/${id}/role`, { method: "PATCH", body: { role } }),
  updateUserStatus: (id, isActive) =>
    apiRequest(`/api/auth/users/${id}/status`, { method: "PATCH", body: { isActive } }),

  // Dashboard
  getDashboardSummary: (days = 14) => apiRequest(`/api/dashboard/summary?days=${days}`),

  // Products
  getProducts: ({ search = "", lowStock = false } = {}) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (lowStock) params.set("lowStock", "true");
    const qs = params.toString();
    return apiRequest(`/api/products${qs ? `?${qs}` : ""}`);
  },
  getLowStockProducts: () => apiRequest("/api/products/low-stock"),
  createProduct: (body) => apiRequest("/api/products", { method: "POST", body }),
  updateProduct: (id, body) => apiRequest(`/api/products/${id}`, { method: "PATCH", body }),
  adjustStock: (id, body) => apiRequest(`/api/products/${id}/stock`, { method: "PATCH", body }),
  deleteProduct: (id) => apiRequest(`/api/products/${id}`, { method: "DELETE" }),

  // Categories
  getCategories: (search = "") =>
    apiRequest(`/api/categories${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  createCategory: (body) => apiRequest("/api/categories", { method: "POST", body }),
  updateCategory: (id, body) => apiRequest(`/api/categories/${id}`, { method: "PATCH", body }),
  deleteCategory: (id) => apiRequest(`/api/categories/${id}`, { method: "DELETE" }),

  // Suppliers
  getSuppliers: (search = "") =>
    apiRequest(`/api/suppliers${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  createSupplier: (body) => apiRequest("/api/suppliers", { method: "POST", body }),
  updateSupplier: (id, body) => apiRequest(`/api/suppliers/${id}`, { method: "PATCH", body }),
  deleteSupplier: (id) => apiRequest(`/api/suppliers/${id}`, { method: "DELETE" }),

  // Customers
  getCustomers: (search = "") =>
    apiRequest(`/api/customers${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  createCustomer: (body) => apiRequest("/api/customers", { method: "POST", body }),
  updateCustomer: (id, body) => apiRequest(`/api/customers/${id}`, { method: "PATCH", body }),
  deleteCustomer: (id) => apiRequest(`/api/customers/${id}`, { method: "DELETE" }),

  // Sales / POS
  getSalesConfig: () => apiRequest("/api/sales/config"),
  getSales: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    });
    const str = qs.toString();
    return apiRequest(`/api/sales${str ? `?${str}` : ""}`);
  },
  getSaleById: (id) => apiRequest(`/api/sales/${id}`),
  createSale: (body) => apiRequest("/api/sales", { method: "POST", body }),
  updateSaleStatus: (id, status) =>
    apiRequest(`/api/sales/${id}/status`, { method: "PATCH", body: { status } }),

  // Forecast (CatBoost ML)
  getForecast: (includeDaily = true) =>
    apiRequest(`/api/forecast?includeDaily=${includeDaily ? "true" : "false"}`),

  // Inventory Ledger
  getStockMovements: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    });
    const str = qs.toString();
    return apiRequest(`/api/inventory/movements${str ? `?${str}` : ""}`);
  }
};

