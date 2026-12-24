import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  ShoppingCart,
  ReceiptText,
  Package,
  Tags,
  Truck,
  Users,
  Sparkles,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Store
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import { cn } from "../lib/format";

const NAV_GROUPS = [
  {
    label: "Operations",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
      { to: "/pos", label: "POS Checkout", icon: ShoppingCart },
      { to: "/sales", label: "Sales History", icon: ReceiptText },
      { to: "/customers", label: "Customers", icon: Users }
    ]
  },
  {
    label: "Inventory",
    items: [
      { to: "/products", label: "Products & Stock", icon: Package },
      { to: "/categories", label: "Categories", icon: Tags, adminOnly: true },
      { to: "/suppliers", label: "Suppliers", icon: Truck, adminOnly: true }
    ]
  },
  {
    label: "Intelligence & Admin",
    adminOnly: true,
    items: [
      { to: "/forecast", label: "Demand Forecast", icon: Sparkles, adminOnly: true, badge: "AI" },
      { to: "/users", label: "Staff & Roles", icon: ShieldCheck, adminOnly: true }
    ]
  }
];

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [health, setHealth] = useState(null);
  const location = useLocation();

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    api
      .health()
      .then((res) => {
        if (active) setHealth(res);
      })
      .catch(() => {
        if (active) setHealth({ database: "disconnected", mlService: "unavailable" });
      });
    return () => {
      active = false;
    };
  }, []);

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-300 w-64">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-emerald-500 flex items-center justify-center text-white shadow-sm">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-white tracking-tight leading-none">Cartly</div>
            <div className="text-[11px] text-slate-400 mt-1 leading-none">Smart Retail Suite</div>
          </div>
        </div>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white p-1"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.filter((g) => !g.adminOnly || isAdmin).map((group) => {
          const items = group.items.filter((i) => !i.adminOnly || isAdmin);
          if (!items.length) return null;
          return (
            <div key={group.label}>
              <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        cn(
                          "flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                          isActive
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                          {item.badge}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* System Status */}
      <div className="px-4 py-3 mx-3 mb-2 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="text-slate-400">Database</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                health?.database === "connected" ? "bg-emerald-400" : "bg-amber-400"
              )}
            />
            {health ? (health.database === "connected" ? "Online" : "Offline") : "Checking"}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400">CatBoost ML</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                health?.mlService === "connected" ? "bg-indigo-400" : "bg-slate-500"
              )}
            />
            {health ? (health.mlService === "connected" ? "Ready" : "Fallback MA") : "Checking"}
          </span>
        </div>
      </div>

      {/* User Footer */}
      <div className="p-3 border-t border-slate-800/80">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <div className="h-8 w-8 rounded-full bg-slate-700 text-white text-xs font-semibold flex items-center justify-center shrink-0 overflow-hidden">
            {user?.profilePic ? (
              <img src={user.profilePic} alt={user.name} className="h-full w-full object-cover" />
            ) : (
              (user?.name || "U").slice(0, 2).toUpperCase()
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white truncate">{user?.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user?.role}</div>
          </div>
          <button
            onClick={logout}
            title="Sign out"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-rose-400 transition-colors"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F7F9]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-50 flex">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="no-print lg:hidden sticky top-0 z-20 flex items-center justify-between h-14 px-4 bg-white border-b border-slate-200">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-1.5 -ml-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <span className="h-7 w-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <Store className="h-4 w-4" />
            </span>
            Cartly
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
            {user?.role}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

