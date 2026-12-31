import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Clock, ShieldCheck, X, XCircle } from "lucide-react";
import { api, type Booking, type Seat, type Show } from "../lib/api";
import { formatDateTime, formatMoney, groupSeatRows, makeIdempotencyKey } from "../lib/format";
import { useApp } from "../context/AppContext";
import { Button, LoadingState } from "./ui";

function HoldCountdown({ expiresAt }: { expiresAt?: string | undefined }) {
  const [seconds, setSeconds] = useState(() =>
    expiresAt ? Math.max(0, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000)) : 0,
  );

  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => {
      setSeconds(Math.max(0, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${
        seconds < 60 ? "text-[#FF6B70]" : "text-[#A0A0A0]"
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      Hold expires in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

export function SeatMapModal({
  eventTitle,
  show,
  onClose,
}: {
  eventTitle: string;
  show: Show;
  onClose: () => void;
}) {
  const { user, notify, notifyError } = useApp();
  const navigate = useNavigate();

  const [seats, setSeats] = useState<Seat[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<Booking | null>(null);

  const holdKeyRef = useRef("");
  const bookingKeyRef = useRef("");
  const paymentKeysRef = useRef<Record<string, string>>({});

  async function fetchSeats(showLoader = false) {
    if (showLoader) setLoading(true);
    try {
      const result = await api<{ data: { seats: Seat[] } }>(`/shows/${show.id}/seats`);
      setSeats(result.data.seats ?? []);
    } catch (error) {
      if (showLoader) notifyError(error);
    } finally {
      if (showLoader) setLoading(false);
    }
  }

  useEffect(() => {
    void fetchSeats(true);
    const interval = window.setInterval(() => {
      void fetchSeats(false);
    }, 5000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show.id]);

  const rows = useMemo(() => groupSeatRows(seats), [seats]);
  const total = useMemo(
    () => seats.filter((s) => chosen.includes(s.seatId)).reduce((sum, s) => sum + Number(s.price), 0),
    [seats, chosen],
  );

  function toggleSeat(seat: Seat) {
    const isSelected = chosen.includes(seat.seatId);
    if (!isSelected && chosen.length >= 10) {
      notify("error", "You can select up to 10 seats per booking.");
      return;
    }
    holdKeyRef.current = "";
    bookingKeyRef.current = "";
    setChosen((prev) => (isSelected ? prev.filter((id) => id !== seat.seatId) : [...prev, seat.seatId]));
  }

  async function reserveSeats() {
    if (!user) {
      onClose();
      navigate("/login", { state: { from: `/events/${show.eventId}` } });
      return;
    }
    if (!chosen.length) return;
    setBusy(true);
    try {
      holdKeyRef.current ||= makeIdempotencyKey();
      bookingKeyRef.current ||= makeIdempotencyKey();
      const hold = await api<{ data: { hold: { id: string } } }>(`/shows/${show.id}/holds`, {
        body: { seatIds: chosen },
        idempotencyKey: holdKeyRef.current,
      });
      const booking = await api<{ data: { booking: Booking } }>("/bookings", {
        body: { holdId: hold.data.hold.id },
        idempotencyKey: bookingKeyRef.current,
      });
      setCheckout(booking.data.booking);
      notify("success", "Seats held! Complete simulated payment to confirm.");
    } catch (error) {
      notifyError(error);
      void fetchSeats(false);
    } finally {
      setBusy(false);
    }
  }

  async function pay(outcome: "SUCCESS" | "FAILURE") {
    if (!checkout) return;
    setBusy(true);
    try {
      paymentKeysRef.current[outcome] ||= makeIdempotencyKey();
      const result = await api<{ data: { payment: { status: string }; tickets: Array<{ id: string }> } }>(
        `/bookings/${checkout.id}/payments`,
        {
          body: { outcome },
          idempotencyKey: paymentKeysRef.current[outcome],
        },
      );
      if (result.data.payment.status === "SUCCEEDED") {
        notify(
          "success",
          `Payment simulated successfully. ${result.data.tickets.length} ticket${
            result.data.tickets.length === 1 ? "" : "s"
          } issued.`,
        );
        setCheckout(null);
        onClose();
        navigate("/tickets");
      } else {
        notify("error", "Simulated payment failed. Your seats stay held while pending.");
      }
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  }

  async function cancelCheckoutAndClose() {
    if (checkout) {
      try {
        await api(`/bookings/${checkout.id}/cancel`, { body: {} });
      } catch (error) {
        notifyError(error);
      }
    }
    setCheckout(null);
    holdKeyRef.current = "";
    bookingKeyRef.current = "";
    paymentKeysRef.current = {};
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm md:items-center md:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy && !checkout) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={checkout ? "Simulated payment" : "Select seats"}
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-[#292929] bg-[#191919] md:max-w-2xl md:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#292929] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-white md:text-lg">
              {checkout ? "Confirm Booking" : eventTitle}
            </h2>
            <p className="mt-0.5 truncate text-xs text-[#A0A0A0]">
              {formatDateTime(show.startsAt)} · {show.venueName}, {show.cityName}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            aria-label="Close"
            onClick={() => void (checkout ? cancelCheckoutAndClose() : onClose())}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#242424] text-[#A0A0A0] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!checkout ? (
          <>
            <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
              <div className="mb-4 flex flex-wrap items-center justify-center gap-4 text-xs text-[#A0A0A0]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-[#4a4a4a] bg-[#242424]" />
                  Available
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-[#FF171F]" />
                  Selected
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-[#2e2e2e]" />
                  Unavailable
                </span>
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Live · 5s
                </span>
              </div>

              {loading ? (
                <LoadingState text="Loading seat map…" />
              ) : rows.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#A0A0A0]">
                  No seats are currently configured for this show.
                </div>
              ) : (
                <>
                  <div className="seat-stage-curve mx-auto mb-6 w-4/5 pt-2 text-center text-[10px] font-semibold tracking-[0.2em] text-[#A0A0A0]">
                    STAGE / SCREEN
                  </div>
                  <div className="overflow-x-auto pb-2">
                    <div className="mx-auto flex w-max flex-col gap-2">
                      {rows.map(([rowLabel, rowSeats]) => (
                        <div key={rowLabel} className="flex items-center gap-1.5">
                          <span className="w-5 text-center text-[11px] font-medium text-[#A0A0A0]">{rowLabel}</span>
                          {rowSeats.map((seat) => {
                            const selected = chosen.includes(seat.seatId);
                            const available = seat.status === "AVAILABLE" || selected;
                            return (
                              <button
                                key={seat.seatId}
                                type="button"
                                disabled={!available}
                                title={`${seat.category.name} · ${formatMoney(seat.price)}`}
                                aria-label={`${rowLabel} ${seat.seatLabel}, ${seat.status}, ${formatMoney(seat.price)}`}
                                onClick={() => toggleSeat(seat)}
                                className={`flex h-8 w-9 items-center justify-center rounded-md border text-[10px] font-semibold transition-colors ${
                                  selected
                                    ? "border-[#FF171F] bg-[#FF171F] text-white"
                                    : available
                                      ? "border-[#3a3a3a] bg-[#242424] text-white hover:border-[#FF171F]"
                                      : "border-transparent bg-[#2b2b2b] text-[#5c5c5c] opacity-60"
                                }`}
                              >
                                {seat.seatLabel}
                              </button>
                            );
                          })}
                          <span className="w-5 text-center text-[11px] font-medium text-[#A0A0A0]">{rowLabel}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-[#292929] bg-[#121212] px-5 py-4">
              <div>
                <div className="text-xs text-[#A0A0A0]">
                  {chosen.length} seat{chosen.length === 1 ? "" : "s"} selected
                </div>
                <div className="text-lg font-bold text-white">{formatMoney(total)}</div>
              </div>
              <Button disabled={busy || loading || !chosen.length} onClick={() => void reserveSeats()}>
                {busy ? "Holding…" : user ? "Hold seats & continue" : "Sign in to register"}
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-5 p-6">
            <div className="rounded-2xl border border-[#292929] bg-[#242424] p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-white">{checkout.eventTitle}</span>
                <span className="text-lg font-bold text-[#FF171F]">{formatMoney(checkout.totalAmount)}</span>
              </div>
              <p className="mt-2 text-xs text-[#A0A0A0]">
                Seats: {checkout.items?.map((item) => `${item.rowLabel}-${item.seatLabel}`).join(", ") || "Selected seats"}
              </p>
              <div className="mt-3">
                <HoldCountdown expiresAt={checkout.expiresAt} />
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-[#080808] px-3.5 py-2.5 text-xs text-[#A0A0A0]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#FF171F]" />
              <span>Local payment simulation only. No card number or bank details are collected.</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Button disabled={busy} onClick={() => void pay("SUCCESS")}>
                <CheckCircle2 className="h-4 w-4" />
                {busy ? "Processing…" : "Simulate success"}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => void pay("FAILURE")}>
                <XCircle className="h-4 w-4" />
                Simulate failure
              </Button>
            </div>

            <div className="text-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => void cancelCheckoutAndClose()}
                className="text-xs text-[#A0A0A0] underline-offset-4 hover:text-white hover:underline"
              >
                Cancel booking and release seats
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
