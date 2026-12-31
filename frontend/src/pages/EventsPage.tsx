import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SlidersHorizontal } from "lucide-react";
import { Layout } from "../components/Layout";
import { CategoryRail, type CategoryDisplayItem } from "../components/CategoryRail";
import { UpcomingEventCard } from "../components/EventCard";
import { Button, EmptyState, LoadingState } from "../components/ui";
import { useApp } from "../context/AppContext";
import { api, type EventItem } from "../lib/api";

const EVENT_TYPES = ["MOVIE", "CONCERT", "COMEDY", "SPORTS", "THEATRE", "FESTIVAL", "OTHER"];
const LANGUAGES = ["English", "Hindi", "Gujarati", "Marathi", "Tamil", "Telugu", "Bengali", "Kannada"];

export function EventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories, cities, selectedCityId, setSelectedCityId, showsByEventId, isBookmarked, toggleBookmark, notifyError } =
    useApp();

  const categoryId = searchParams.get("categoryId") ?? "";
  const eventType = searchParams.get("eventType") ?? "";
  const language = searchParams.get("language") ?? "";
  const sort = (searchParams.get("sort") as "newest" | "oldest" | "title") || "newest";

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const query = new URLSearchParams({ page: "1", pageSize: "48", sort });
    if (categoryId) query.set("categoryId", categoryId);
    if (eventType) query.set("eventType", eventType);
    if (language) query.set("language", language);

    api<{ data: { items: EventItem[] } }>(`/events?${query}`)
      .then((res) => {
        if (!cancelled) setEvents(res.data.items ?? []);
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
  }, [categoryId, eventType, language, sort, notifyError]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  }

  function handleCategorySelect(item: CategoryDisplayItem) {
    if (item.paramKey === "categoryId") {
      updateParam("categoryId", categoryId === item.paramValue ? "" : item.paramValue);
    } else {
      updateParam("eventType", item.label.toUpperCase());
    }
  }

  function clearAll() {
    setSearchParams({}, { replace: true });
    setSelectedCityId("");
  }

  const displayedEvents = selectedCityId
    ? (() => {
        const city = cities.find((c) => c.id === selectedCityId);
        if (!city) return events;
        return events.filter((event) =>
          (showsByEventId[event.id] ?? []).some((s) => s.cityName.toLowerCase() === city.name.toLowerCase()),
        );
      })()
    : events;

  const hasFilters = Boolean(categoryId || eventType || language || selectedCityId || sort !== "newest");

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">Events</h1>
            <p className="mt-0.5 text-sm text-[#A0A0A0]">Browse upcoming live experiences across EVENZA.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setFiltersOpen((o) => !o)} className="md:hidden">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </Button>
        </div>

        <CategoryRail categories={categories} activeId={categoryId} onSelect={handleCategorySelect} />

        {/* Filter bar */}
        <div
          className={`${
            filtersOpen ? "grid" : "hidden md:grid"
          } grid-cols-2 gap-3 rounded-2xl border border-[#292929] bg-[#191919] p-3.5 md:grid-cols-4 lg:flex lg:flex-wrap lg:items-center`}
        >
          <select
            aria-label="Filter by event type"
            value={eventType}
            onChange={(e) => updateParam("eventType", e.target.value)}
            className="rounded-xl border border-[#292929] bg-[#242424] px-3 py-2 text-xs text-white outline-none focus:border-[#FF171F]"
          >
            <option value="">All types</option>
            {EVENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by language"
            value={language}
            onChange={(e) => updateParam("language", e.target.value)}
            className="rounded-xl border border-[#292929] bg-[#242424] px-3 py-2 text-xs text-white outline-none focus:border-[#FF171F]"
          >
            <option value="">All languages</option>
            {LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by city"
            value={selectedCityId}
            onChange={(e) => setSelectedCityId(e.target.value)}
            className="rounded-xl border border-[#292929] bg-[#242424] px-3 py-2 text-xs text-white outline-none focus:border-[#FF171F]"
          >
            <option value="">All cities</option>
            {cities.map((city) => (
              <option key={city.id} value={city.id}>
                {city.name}, {city.state}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort events"
            value={sort}
            onChange={(e) => updateParam("sort", e.target.value)}
            className="rounded-xl border border-[#292929] bg-[#242424] px-3 py-2 text-xs text-white outline-none focus:border-[#FF171F]"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="title">Title A–Z</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={clearAll}
              className="col-span-2 text-center text-xs font-semibold text-[#FF171F] hover:text-[#ff4b52] lg:ml-auto lg:col-span-1"
            >
              Clear filters
            </button>
          )}
        </div>

        {loading ? (
          <LoadingState text="Loading events…" />
        ) : displayedEvents.length === 0 ? (
          <EmptyState
            title="No matching events"
            text="Try clearing a filter or exploring a different category."
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {displayedEvents.map((event) => (
              <UpcomingEventCard
                key={event.id}
                event={event}
                nextShow={showsByEventId[event.id]?.[0]}
                bookmarked={isBookmarked(event.id)}
                onToggleBookmark={() => toggleBookmark(event.id, event.title)}
              />
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
