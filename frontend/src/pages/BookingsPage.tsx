import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bookmark, Calendar, QrCode, Ticket as TicketIcon } from "lucide-react";
import { Layout } from "../components/Layout";
import { UpcomingEventCard } from "../components/EventCard";
import { QrCodeImage } from "../components/QrModal";
import { Button, EmptyState, LoadingState } from "../components/ui";
import { useApp } from "../context/AppContext";
import { api, type Booking, type Ticket } from "../lib/api";
import { formatDateTime, formatMoney, statusBadgeClass, statusLabel } from "../lib/format";

export function BookingsPage({ defaultTab = "bookings" }: { defaultTab?: "bookings" | "tickets" | "saved" }) {
  const [searchParams] = useSearchParams();
  const { user, authReady, events, showsByEventId, bookmarks, isBookmarked, toggleBookmark, notify, notifyError } =
    useApp();

  const tabParam = searchParams.get("tab");
  const resolvedDefault: "bookings" | "tickets" | "saved" =
    tabParam === "saved" || tabParam === "tickets" || tabParam === "bookings" ? tabParam : defaultTab;

  const [tab, setTab] = useState<"bookings" | "tickets" | "saved">(resolvedDefault);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setTab(resolvedDefault);
  }, [resolvedDefault]);

  useEffect(() => {
    if (!user || tab === "saved") return;
    let cancelled = false;
    setLoading(true);
    if (tab === "bookings") {
      api<{ data: { bookings: Booking[] } }>("/bookings?page=1&pageSize=50")
        .then((res) => {
          if (!cancelled) setBookings(res.data.bookings ?? []);
        })
        .catch((error) => {
          if (!cancelled) notifyError(error);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      api<{ data: { tickets: Ticket[] } }>("/tickets")
        .then((res) => {
          if (!cancelled) setTickets(res.data.tickets ?? []);
        })
        .catch((error) => {
          if (!cancelled) notifyError(error);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [user, tab, notifyError]);

  async function cancelBooking(id: string) {
    try {
      await api(`/bookings/${id}/cancel`, { body: {} });
      setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status: "CANCELLED" } : b)));
      notify("success", "Booking cancelled and seats released.");
    } catch (error) {
      notifyError(error);
    }
  }

  async function revealQr(id: string) {
    try {
      const res = await api<{ data: { qrPayload: string } }>(`/tickets/${id}/qr`);
      setQrMap((prev) => ({ ...prev, [id]: res.data.qrPayload }));
    } catch (error) {
      notifyError(error);
    }
  }

  const savedEvents = events.filter((e) => bookmarks.includes(e.id));

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">My Bookings</h1>
          <p className="mt-0.5 text-sm text-[#A0A0A0]">Track your bookings, signed QR tickets, and saved events.</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-[#292929] pb-3">
          {(
            [
              { id: "bookings", label: "Bookings", icon: Calendar },
              { id: "tickets", label: "Tickets", icon: TicketIcon },
              { id: "saved", label: `Saved (${savedEvents.length})`, icon: Bookmark },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                  active ? "bg-[#FF171F] text-white" : "bg-[#191919] text-[#A0A0A0] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {tab === "saved" ? (
          savedEvents.length === 0 ? (
            <EmptyState
              icon={<Bookmark className="h-5 w-5" />}
              title="No saved events yet"
              text="Bookmark events you want to revisit quickly."
              action={
                <Link to="/events">
                  <Button size="sm">Explore Events</Button>
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
              {savedEvents.map((event) => (
                <UpcomingEventCard
                  key={event.id}
                  event={event}
                  nextShow={showsByEventId[event.id]?.[0]}
                  bookmarked={isBookmarked(event.id)}
                  onToggleBookmark={() => toggleBookmark(event.id, event.title)}
                />
              ))}
            </div>
          )
        ) : !authReady ? (
          <LoadingState />
        ) : !user ? (
          <EmptyState
            icon={<TicketIcon className="h-5 w-5" />}
            title="Sign in to view your bookings"
            text="Your confirmed reservations and QR tickets are tied to your EVENZA account."
            action={
              <Link to="/login">
                <Button size="sm">Sign in</Button>
              </Link>
            }
          />
        ) : loading ? (
          <LoadingState text={`Loading ${tab}…`} />
        ) : tab === "bookings" ? (
          bookings.length === 0 ? (
            <EmptyState
              icon={<Calendar className="h-5 w-5" />}
              title="No bookings yet"
              text="Pick an event and reserve seats to see your bookings here."
              action={
                <Link to="/events">
                  <Button size="sm">Browse Events</Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {bookings.map((booking) => (
                <article
                  key={booking.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#292929] bg-[#191919] p-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusBadgeClass(
                        booking.status,
                      )}`}
                    >
                      {statusLabel(booking.status)}
                    </span>
                    <h3 className="truncate text-base font-semibold text-white">{booking.eventTitle}</h3>
                    <p className="text-xs text-[#A0A0A0]">
                      {formatDateTime(booking.startsAt)} · {booking.items?.length ?? booking.seatCount ?? "—"} seat
                      {(booking.items?.length ?? booking.seatCount) === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <span className="block text-[10px] text-[#A0A0A0]">Total</span>
                      <b className="text-base font-bold text-white">{formatMoney(booking.totalAmount)}</b>
                    </div>
                    {["PENDING_PAYMENT", "CONFIRMED"].includes(booking.status) && (
                      <Button variant="secondary" size="sm" onClick={() => void cancelBooking(booking.id)}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )
        ) : tickets.length === 0 ? (
          <EmptyState
            icon={<TicketIcon className="h-5 w-5" />}
            title="No tickets yet"
            text="Confirmed bookings will issue signed QR tickets here."
            action={
              <Link to="/events">
                <Button size="sm">Browse Events</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {tickets.map((ticket) => (
              <article
                key={ticket.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#292929] bg-[#191919] p-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${statusBadgeClass(
                        ticket.status,
                      )}`}
                    >
                      {statusLabel(ticket.status)}
                    </span>
                    <span className="text-xs font-bold tracking-widest text-[#FF171F]">EVZ</span>
                  </div>
                  <h3 className="text-base font-semibold text-white">{ticket.eventTitle}</h3>
                  <div className="space-y-0.5 text-xs text-[#A0A0A0]">
                    <p>{formatDateTime(ticket.startsAt)}</p>
                    <p>
                      {ticket.venueName} · {ticket.hallName}
                    </p>
                  </div>
                  <p className="inline-block rounded-lg bg-[#242424] px-3 py-1.5 text-xs font-semibold text-white">
                    Row {ticket.rowLabel} · Seat {ticket.seatLabel}
                  </p>
                </div>

                {qrMap[ticket.id] ? (
                  <div className="flex flex-col items-center gap-2 rounded-xl bg-[#080808] p-4">
                    <QrCodeImage payload={qrMap[ticket.id]!} size={160} />
                    <span className="text-[11px] text-[#A0A0A0]">Show at venue entry. Keep private.</span>
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={ticket.status !== "VALID"}
                    onClick={() => void revealQr(ticket.id)}
                  >
                    <QrCode className="h-4 w-4" />
                    Show Ticket QR
                  </Button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
