import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { Layout } from "../components/Layout";
import { Button, LoadingState } from "../components/ui";
import { useApp } from "../context/AppContext";
import { api } from "../lib/api";
import { formatMoney, statusBadgeClass, statusLabel } from "../lib/format";

const CATALOG_PATHS: Record<string, string> = {
  category: "/categories",
  event: "/events",
  city: "/cities",
  venue: "/venues",
  seatCategory: "/seat-categories",
  hall: "/halls/venues/{venueId}/halls",
  row: "/halls/{hallId}/rows",
  seats: "/halls/{hallId}/seats",
  show: "/shows",
};

const CATALOG_PAYLOADS: Record<string, string> = {
  category: '{\n  "name": "Live Music",\n  "description": ""\n}',
  event: '{\n  "categoryId": "",\n  "title": "",\n  "description": "",\n  "language": "English",\n  "eventType": "CONCERT"\n}',
  city: '{\n  "name": "Pune",\n  "state": "Maharashtra",\n  "countryCode": "IN",\n  "timezone": "Asia/Kolkata"\n}',
  venue: '{\n  "cityId": "",\n  "name": "",\n  "addressLine1": "",\n  "postalCode": ""\n}',
  seatCategory: '{\n  "code": "GOLD",\n  "name": "Gold",\n  "displayOrder": 0\n}',
  hall: '{\n  "name": "Main Hall",\n  "hallType": "AUDITORIUM"\n}',
  row: '{\n  "label": "A",\n  "displayOrder": 1\n}',
  seats: '{\n  "seats": [{ "hallRowId": "", "seatCategoryId": "", "seatNumber": 1, "seatLabel": "A1", "columnOrder": 1 }]\n}',
  show: '{\n  "eventId": "",\n  "hallId": "",\n  "startsAt": "2027-08-01T18:00:00Z",\n  "endsAt": "2027-08-01T20:00:00Z",\n  "prices": [{ "seatCategoryId": "", "price": "25.00" }]\n}',
};

export function AdminPage() {
  const { user, authReady, notify, notifyError } = useApp();
  const [tab, setTab] = useState<"overview" | "catalog" | "customers" | "verify">("overview");
  const [dashboard, setDashboard] = useState<{
    summary?: Record<string, string | number>;
    trend?: Array<{ day: string; bookings: number; confirmed: number; simulatedRevenue: string }>;
  } | null>(null);
  const [bookings, setBookings] = useState<
    Array<{ id: string; user: { fullName: string; email: string }; eventTitle: string; status: string; totalAmount: string }>
  >([]);
  const [customers, setCustomers] = useState<Array<{ id: string; fullName: string; email: string; status: string }>>([]);
  const [qrPayload, setQrPayload] = useState("");
  const [scan, setScan] = useState<{ valid: boolean; status: string; eventTitle?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadOverview() {
    setBusy(true);
    try {
      const [dashboardResult, bookingResult] = await Promise.all([
        api<{ data: typeof dashboard }>("/admin/dashboard"),
        api<{ data: { bookings: typeof bookings } }>("/admin/bookings?page=1&pageSize=10"),
      ]);
      setDashboard(dashboardResult.data);
      setBookings(bookingResult.data.bookings ?? []);
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!user || user.role !== "ADMIN") return;
    if (tab === "overview") void loadOverview();
    if (tab === "customers") {
      api<{ data: { customers: typeof customers } }>("/users/admin?page=1&pageSize=50")
        .then((res) => setCustomers(res.data.customers ?? []))
        .catch(notifyError);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user]);

  if (!authReady) {
    return (
      <Layout>
        <LoadingState />
      </Layout>
    );
  }
  if (!user || user.role !== "ADMIN") {
    return <Navigate to="/" replace />;
  }

  async function verifyTicket(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await api<{ data: { valid: boolean; status: string; eventTitle?: string } }>("/tickets/verify", {
        body: { qrPayload, markUsed: true },
      });
      setScan(res.data);
    } catch (error) {
      setScan(null);
      notifyError(error);
    }
  }

  async function flipStatus(customer: (typeof customers)[number]) {
    const status = customer.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    if (status === "DISABLED" && !window.confirm(`Disable ${customer.fullName}'s account and revoke refresh sessions?`)) {
      return;
    }
    try {
      await api(`/users/admin/${customer.id}/status`, { method: "PATCH", body: { status } });
      setCustomers((list) => list.map((item) => (item.id === customer.id ? { ...item, status } : item)));
      notify("success", `Customer account ${status.toLowerCase()}.`);
    } catch (error) {
      notifyError(error);
    }
  }

  async function cancelAdminBooking(id: string) {
    try {
      await api(`/admin/bookings/${id}/cancel`, { body: {} });
      notify("success", "Booking cancelled; eligible simulated payment marked refunded.");
      await loadOverview();
    } catch (error) {
      notifyError(error);
    }
  }

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">Operations</h1>
            <p className="mt-0.5 text-sm text-[#A0A0A0]">Manage catalog, bookings, customers, and ticket verification.</p>
          </div>
          <span className="rounded-full border border-[#FF171F]/40 bg-[#FF171F]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#FF171F]">
            Admin
          </span>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto border-b border-[#292929] pb-3">
          {(["overview", "catalog", "customers", "verify"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold capitalize transition-colors ${
                tab === item ? "bg-[#FF171F] text-white" : "bg-[#191919] text-[#A0A0A0] hover:text-white"
              }`}
            >
              {item === "verify" ? "Ticket Check" : item}
            </button>
          ))}
        </div>

        {tab === "overview" &&
          (busy ? (
            <LoadingState text="Loading dashboard…" />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  ["Bookings", dashboard?.summary?.bookings ?? 0],
                  ["Confirmed", dashboard?.summary?.confirmed_bookings ?? 0],
                  ["Active Customers", dashboard?.summary?.active_customers ?? 0],
                  ["Simulated Net", formatMoney(dashboard?.summary?.simulated_net_revenue ?? 0)],
                ].map(([label, value]) => (
                  <article key={String(label)} className="rounded-2xl border border-[#292929] bg-[#191919] p-4">
                    <span className="text-xs text-[#A0A0A0]">{label}</span>
                    <div className="mt-1.5 text-xl font-bold text-white md:text-2xl">{value}</div>
                  </article>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <section className="rounded-2xl border border-[#292929] bg-[#191919] p-5">
                  <h2 className="mb-4 text-base font-semibold text-white">Booking Pulse</h2>
                  <div className="space-y-2.5">
                    {dashboard?.trend?.length ? (
                      dashboard.trend.slice(-14).map((day) => (
                        <div key={day.day} className="grid grid-cols-[52px_1fr_28px] items-center gap-3 text-xs">
                          <span className="text-[#A0A0A0]">
                            {new Date(`${day.day}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                          </span>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[#242424]">
                            <div
                              className="h-full rounded-full bg-[#FF171F]"
                              style={{ width: `${Math.min(100, Math.max(6, day.bookings * 8))}%` }}
                            />
                          </div>
                          <span className="text-right font-semibold text-white">{day.bookings}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-[#A0A0A0]">No trend data yet.</p>
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border border-[#292929] bg-[#191919] p-5">
                  <h2 className="mb-4 text-base font-semibold text-white">Latest Bookings</h2>
                  {bookings.length ? (
                    <div className="divide-y divide-[#292929]">
                      {bookings.map((row) => (
                        <div key={row.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-white">{row.eventTitle}</p>
                            <p className="truncate text-xs text-[#A0A0A0]">
                              {row.user.fullName} · {statusLabel(row.status)}
                            </p>
                          </div>
                          <span className="text-sm font-semibold text-white">{formatMoney(row.totalAmount)}</span>
                          {["PENDING_PAYMENT", "CONFIRMED"].includes(row.status) && (
                            <Button variant="secondary" size="sm" onClick={() => void cancelAdminBooking(row.id)}>
                              Cancel
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#A0A0A0]">No bookings in this period.</p>
                  )}
                </section>
              </div>
            </div>
          ))}

        {tab === "catalog" && <CatalogPanel />}

        {tab === "customers" && (
          <section className="rounded-2xl border border-[#292929] bg-[#191919] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Customers</h2>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  void api<{ data: { customers: typeof customers } }>("/users/admin?page=1&pageSize=50")
                    .then((res) => setCustomers(res.data.customers ?? []))
                    .catch(notifyError)
                }
              >
                Refresh
              </Button>
            </div>
            {customers.length ? (
              <div className="divide-y divide-[#292929]">
                {customers.map((customer) => (
                  <div key={customer.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{customer.fullName}</p>
                      <p className="truncate text-xs text-[#A0A0A0]">{customer.email}</p>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(customer.status)}`}>
                      {customer.status}
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => void flipStatus(customer)}>
                      {customer.status === "ACTIVE" ? "Disable" : "Activate"}
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#A0A0A0]">No customers loaded.</p>
            )}
          </section>
        )}

        {tab === "verify" && (
          <section className="max-w-xl space-y-4 rounded-2xl border border-[#292929] bg-[#191919] p-5">
            <div>
              <h2 className="text-base font-semibold text-white">Verify Ticket QR</h2>
              <p className="mt-0.5 text-xs text-[#A0A0A0]">
                Paste a customer&apos;s QR payload. Valid tickets are marked used on verification.
              </p>
            </div>
            <form onSubmit={(e) => void verifyTicket(e)} className="space-y-3">
              <textarea
                required
                rows={3}
                value={qrPayload}
                onChange={(e) => setQrPayload(e.target.value)}
                placeholder="EVZ1.ticket-id.signature"
                className="w-full rounded-xl border border-[#292929] bg-[#242424] p-3 text-sm text-white placeholder-[#A0A0A0] outline-none focus:border-[#FF171F]"
              />
              <Button type="submit">Verify &amp; Mark Used</Button>
            </form>
            {scan && (
              <div
                className={`rounded-xl border p-3.5 text-sm ${
                  scan.valid
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                    : "border-[#FF171F]/30 bg-[#FF171F]/10 text-[#FF6B70]"
                }`}
              >
                <p className="font-semibold">{scan.valid ? "Ticket Verified" : `Ticket ${scan.status.toLowerCase()}`}</p>
                {scan.eventTitle && <p className="mt-0.5 text-xs text-[#A0A0A0]">{scan.eventTitle}</p>}
              </div>
            )}
          </section>
        )}
      </div>
    </Layout>
  );
}

function CatalogPanel() {
  const { notify, notifyError, refreshCatalog } = useApp();
  const [operation, setOperation] = useState("category");
  const [method, setMethod] = useState("POST");
  const [endpoint, setEndpoint] = useState("/categories");
  const [json, setJson] = useState(CATALOG_PAYLOADS.category!);
  const [target, setTarget] = useState("");
  const [result, setResult] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (method === "DELETE" && !window.confirm(`Delete the resource at ${endpoint}?`)) return;
    try {
      const body: unknown = method === "GET" || method === "DELETE" ? undefined : JSON.parse(json);
      const response = await api<unknown>(endpoint, { method, ...(body === undefined ? {} : { body }) });
      setResult(JSON.stringify(response, null, 2));
      notify("success", "Catalog request completed.");
      void refreshCatalog();
    } catch (error) {
      if (error instanceof SyntaxError) notifyError(new Error("Check the JSON body for a formatting error."));
      else notifyError(error);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-[#292929] bg-[#242424] px-3 py-2 text-xs text-white outline-none focus:border-[#FF171F]";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="space-y-4 rounded-2xl border border-[#292929] bg-[#191919] p-5">
        <h2 className="text-base font-semibold text-white">Catalog Tools</h2>
        <form onSubmit={(e) => void submit(e)} className="space-y-3">
          <label className="block space-y-1 text-xs text-[#A0A0A0]">
            <span>Resource</span>
            <select
              value={operation}
              onChange={(e) => {
                const next = e.target.value;
                setOperation(next);
                setJson(CATALOG_PAYLOADS[next] ?? "{}");
                setEndpoint(CATALOG_PATHS[next]!.replace("{venueId}", target).replace("{hallId}", target));
                setMethod("POST");
              }}
              className={inputClass}
            >
              {Object.entries({
                category: "Event category",
                event: "Event",
                city: "City",
                venue: "Venue",
                seatCategory: "Seat category",
                hall: "Hall",
                row: "Hall row",
                seats: "Seats",
                show: "Show",
              }).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {["hall", "row", "seats"].includes(operation) && (
            <label className="block space-y-1 text-xs text-[#A0A0A0]">
              <span>{operation === "hall" ? "Venue ID" : "Hall ID"}</span>
              <input
                required
                value={target}
                onChange={(e) => {
                  setTarget(e.target.value);
                  setEndpoint(CATALOG_PATHS[operation]!.replace("{venueId}", e.target.value).replace("{hallId}", e.target.value));
                }}
                className={inputClass}
              />
            </label>
          )}
          <div className="grid grid-cols-[100px_1fr] gap-2">
            <select value={method} onChange={(e) => setMethod(e.target.value)} className={inputClass}>
              {["GET", "POST", "PATCH", "DELETE"].map((verb) => (
                <option key={verb}>{verb}</option>
              ))}
            </select>
            <input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} required className={inputClass} />
          </div>
          <textarea
            rows={10}
            spellCheck={false}
            value={json}
            onChange={(e) => setJson(e.target.value)}
            className="w-full rounded-xl border border-[#292929] bg-[#080808] p-3 font-mono text-xs text-white outline-none focus:border-[#FF171F]"
          />
          <Button type="submit">
            {method === "POST" ? "Create" : method === "PATCH" ? "Save Changes" : method === "DELETE" ? "Delete" : "Load"} Record
          </Button>
        </form>
      </section>

      <section className="space-y-3 rounded-2xl border border-[#292929] bg-[#191919] p-5">
        <h2 className="text-base font-semibold text-white">Response</h2>
        <pre className="max-h-[420px] min-h-[260px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[#292929] bg-[#080808] p-3.5 text-xs text-[#A0A0A0]">
          {result || "API response details will appear here."}
        </pre>
      </section>
    </div>
  );
}
