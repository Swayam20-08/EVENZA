import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Bookmark, Calendar, ChevronRight, Clock, Globe, MapPin, Ticket } from "lucide-react";
import { Layout } from "../components/Layout";
import { SeatMapModal } from "../components/SeatMapModal";
import { Button, EmptyState, LoadingState } from "../components/ui";
import { useApp } from "../context/AppContext";
import { api, type EventItem, type Show } from "../lib/api";
import {
  formatDateRange,
  formatDateTime,
  formatDuration,
  formatMonthDay,
  formatTime,
  getEventBanner,
  getEventImage,
} from "../lib/format";

export function EventDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const showsRef = useRef<HTMLDivElement | null>(null);

  const { events, showsByEventId, isBookmarked, toggleBookmark, selectedCityId, notify, notifyError } = useApp();

  const [event, setEvent] = useState<EventItem | null>(() => events.find((item) => item.id === id) ?? null);
  const [shows, setShows] = useState<Show[]>(() => (id ? showsByEventId[id] ?? [] : []));
  const [loading, setLoading] = useState(!event);
  const [activeShow, setActiveShow] = useState<Show | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setActiveShow(null);

    Promise.all([
      api<{ data: { event: EventItem } }>(`/events/${id}`),
      api<{ data: { shows: Show[] } }>(`/shows?eventId=${id}${selectedCityId ? `&cityId=${selectedCityId}` : ""}&page=1&pageSize=50`),
    ])
      .then(([detailRes, showRes]) => {
        if (cancelled) return;
        setEvent(detailRes.data.event);
        setShows(showRes.data.shows ?? []);
      })
      .catch((error) => {
        if (!cancelled) notifyError(error);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, selectedCityId, notifyError]);

  const nextEvent = useMemo(() => events.find((item) => item.id !== id), [events, id]);
  const primaryShow = shows[0];
  const nextEventShow = nextEvent ? showsByEventId[nextEvent.id]?.[0] : undefined;

  function handleRegisterClick() {
    if (shows.length === 1 && shows[0]) {
      setActiveShow(shows[0]);
      return;
    }
    if (shows.length > 1) {
      showsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      notify("info", "Choose a showtime below to pick your seats.");
      return;
    }
    notify("info", "No scheduled shows are open for this event yet. Check back soon.");
  }

  if (loading && !event) {
    return (
      <Layout hideBottomNav>
        <LoadingState text="Loading event details…" />
      </Layout>
    );
  }

  if (!event) {
    return (
      <Layout>
        <EmptyState
          title="Event not found"
          text="This event may have been unpublished or removed."
          action={
            <Link to="/events">
              <Button size="sm">Back to Events</Button>
            </Link>
          }
        />
      </Layout>
    );
  }

  const saved = isBookmarked(event.id);
  const banner = getEventBanner(event);
  const locationText = primaryShow ? `${primaryShow.venueName}, ${primaryShow.cityName}` : event.language ?? "Live Event";

  return (
    <Layout hideBottomNav>
      <div className="mx-auto max-w-4xl pb-24 lg:pb-6">
        {/* Top navigation matching reference */}
        <header className="mb-5 flex items-center justify-between gap-3">
          <button
            type="button"
            aria-label="Go back"
            onClick={() => navigate(-1)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#292929] bg-[#191919] text-white transition-colors hover:border-[#3d3d3d]"
          >
            <ArrowLeft className="h-[18px] w-[18px]" />
          </button>

          <h1 className="text-base font-semibold tracking-tight text-white md:text-lg">Event Details</h1>

          <button
            type="button"
            aria-label={saved ? "Remove bookmark" : "Bookmark event"}
            onClick={() => toggleBookmark(event.id, event.title)}
            className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
              saved
                ? "border-[#FF171F]/50 bg-[#FF171F]/15 text-[#FF171F]"
                : "border-[#292929] bg-[#191919] text-white hover:border-[#3d3d3d]"
            }`}
          >
            <Bookmark className="h-[18px] w-[18px]" fill={saved ? "currentColor" : "none"} />
          </button>
        </header>

        {/* Event Banner Card */}
        <section className="overflow-hidden rounded-2xl border border-[#292929] bg-[#191919] p-3 md:flex md:items-stretch md:gap-6 md:p-4">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#242424] md:aspect-[16/10] md:w-3/5">
            <img src={banner} alt={event.title} className="h-full w-full object-cover" />
          </div>
          <div className="mt-3.5 flex flex-1 flex-col justify-between gap-3 px-1 pb-1 md:mt-0 md:py-2">
            <div>
              <span className="inline-block rounded-full bg-[#242424] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#FF171F]">
                {event.categoryName ?? event.eventType ?? "Live"}
              </span>
              <h2 className="mt-2.5 text-xl font-bold leading-tight text-white md:text-2xl">{event.title}</h2>
              <div className="mt-3 flex flex-col gap-2 text-xs text-[#A0A0A0] md:text-sm">
                <span className="inline-flex items-center gap-2">
                  <Calendar className="h-4 w-4 shrink-0 text-[#FF171F]" />
                  <span>{formatDateRange(primaryShow)}</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-[#FF171F]" />
                  <span>{locationText}</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-[#FF171F]" />
                  <span>{formatDuration(event.durationMinutes)}</span>
                </span>
                {event.language && (
                  <span className="inline-flex items-center gap-2">
                    <Globe className="h-4 w-4 shrink-0 text-[#FF171F]" />
                    <span>{event.language}</span>
                  </span>
                )}
              </div>
            </div>

            <div className="hidden pt-2 md:block">
              <Button size="lg" className="w-full" onClick={handleRegisterClick}>
                Register
              </Button>
            </div>
          </div>
        </section>

        {/* About */}
        <section className="mt-6 space-y-2.5">
          <h3 className="text-base font-semibold text-white md:text-lg">About</h3>
          <p className="text-sm leading-relaxed text-[#A0A0A0] md:text-[15px]">
            {event.description ||
              "Make room for a moment worth remembering. Select a showtime below to view live seat availability and reserve your spot."}
          </p>
        </section>

        {/* Real backend showtimes */}
        <section ref={showsRef} className="mt-7 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white md:text-lg">Available Shows</h3>
            {shows.length > 0 && (
              <span className="text-xs text-[#A0A0A0]">
                {shows.length} showtime{shows.length === 1 ? "" : "s"}
              </span>
            )}
          </div>

          {loading ? (
            <LoadingState text="Checking showtimes…" />
          ) : shows.length === 0 ? (
            <div className="rounded-2xl border border-[#292929] bg-[#191919] px-4 py-5 text-sm text-[#A0A0A0]">
              No scheduled shows are available for this event yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {shows.map((show) => (
                <div
                  key={show.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#292929] bg-[#191919] p-3.5 transition-colors hover:border-[#3d3d3d]"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-[#242424] text-[#FF171F]">
                      <span className="text-base font-bold leading-none">
                        {new Date(show.startsAt).toLocaleDateString("en-IN", { day: "2-digit" })}
                      </span>
                      <span className="mt-0.5 text-[10px] font-semibold uppercase text-[#A0A0A0]">
                        {new Date(show.startsAt).toLocaleDateString("en-IN", { month: "short" })}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{formatDateTime(show.startsAt)}</p>
                      <p className="truncate text-xs text-[#A0A0A0]">
                        {show.venueName} · {show.hallName} · {show.cityName}
                      </p>
                    </div>
                  </div>
                  <Button size="sm" onClick={() => setActiveShow(show)}>
                    <Ticket className="h-3.5 w-3.5" />
                    Choose seats
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Next Event */}
        {nextEvent && (
          <section className="mt-7 space-y-3">
            <h3 className="text-base font-semibold text-white md:text-lg">Next Event</h3>
            <Link
              to={`/events/${nextEvent.id}`}
              className="group flex items-center gap-3.5 rounded-2xl border border-[#292929] bg-[#191919] p-3 transition-colors hover:border-[#3d3d3d]"
            >
              <img
                src={getEventImage(nextEvent)}
                alt={nextEvent.title}
                className="h-14 w-14 shrink-0 rounded-full object-cover"
              />
              <div className="min-w-0 flex-1">
                <h4 className="truncate text-sm font-semibold text-white group-hover:text-[#FF171F]">
                  {nextEvent.title}
                </h4>
                <p className="mt-0.5 truncate text-xs text-[#A0A0A0]">
                  {nextEventShow
                    ? `${formatMonthDay(nextEventShow.startsAt)} · ${formatTime(nextEventShow.startsAt)}`
                    : nextEvent.categoryName ?? nextEvent.eventType ?? "Upcoming"}
                </p>
                <p className="truncate text-xs text-[#A0A0A0]">
                  {nextEventShow ? `${nextEventShow.venueName}, ${nextEventShow.cityName}` : nextEvent.language ?? ""}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#A0A0A0] group-hover:text-[#FF171F]" />
            </Link>
          </section>
        )}
      </div>

      {/* Mobile sticky bottom Register CTA */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#292929] bg-[#080808]/95 px-4 pt-3 backdrop-blur-md md:hidden">
        <Button size="lg" className="w-full" onClick={handleRegisterClick}>
          Register
        </Button>
      </div>

      {activeShow && (
        <SeatMapModal
          eventTitle={event.title}
          show={activeShow}
          onClose={() => setActiveShow(null)}
        />
      )}
    </Layout>
  );
}
