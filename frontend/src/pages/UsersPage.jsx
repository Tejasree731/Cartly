import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, UserCheck, UserX } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Badge, Button, Card, EmptyState, PageHeader, Spinner } from "../components/ui";
import { formatDate } from "../lib/format";

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listUsers();
      setUsers(res.data || []);
    } catch (err) {
      toast.error(err.message || "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleRole(target) {
    const nextRole = target.role === "ADMIN" ? "CASHIER" : "ADMIN";
    setBusyId(target.id);
    try {
      await api.updateUserRole(target.id, nextRole);
      toast.success(`${target.name} is now ${nextRole}`);
      load();
    } catch (err) {
      toast.error(err.message || "Failed to update role");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleStatus(target) {
    const nextActive = !target.isActive;
    setBusyId(target.id);
    try {
      await api.updateUserStatus(target.id, nextActive);
      toast.success(`${target.name} ${nextActive ? "activated" : "deactivated"}`);
      load();
    } catch (err) {
      toast.error(err.message || "Failed to update status");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Staff & Roles"
        subtitle="Manage admin and cashier permissions across your store team."
      />

      <Card className="overflow-hidden">
        {loading ? (
          <Spinner label="Loading team members..." />
        ) : users.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="No users found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">User</th>
                  <th className="text-left px-4 py-3 font-semibold">Email</th>
                  <th className="text-left px-4 py-3 font-semibold">Role</th>
                  <th className="text-left px-4 py-3 font-semibold">Status</th>
                  <th className="text-left px-4 py-3 font-semibold">Joined</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {u.name}{" "}
                        {isSelf && (
                          <span className="ml-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                            You
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <Badge tone={u.role === "ADMIN" ? "indigo" : "slate"}>{u.role}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={u.isActive ? "emerald" : "rose"}>
                          {u.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatDate(u.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isSelf ? (
                          <span className="text-xs text-slate-400">Protected</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={busyId === u.id}
                              onClick={() => toggleRole(u)}
                            >
                              Make {u.role === "ADMIN" ? "Cashier" : "Admin"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={busyId === u.id}
                              className={u.isActive ? "text-rose-600 hover:bg-rose-50" : "text-emerald-700 hover:bg-emerald-50"}
                              onClick={() => toggleStatus(u)}
                            >
                              {u.isActive ? (
                                <>
                                  <UserX className="h-3.5 w-3.5" /> Disable
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" /> Enable
                                </>
                              )}
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

