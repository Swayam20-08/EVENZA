import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";
import { Layout } from "../components/Layout";
import { FeaturedEventCard } from "../components/EventCard";
import { Button, EmptyState, LoadingState } from "../components/ui";
import { useApp } from "../context/AppContext";
import { api, type EventItem } from "../lib/api";

const QUICK_TAGS = ["Music", "Concert", "Movie", "Sports", "Comedy", "Theatre", "Festival"];

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories, cities, selectedCityId, setSelectedCityId, showsByEventId, isBookmarked, toggleBookmark, notifyError } =
    useApp();

  const initialQuery = searchParams.get("q") ?? "";
  const categoryId = searchParams.get("categoryId") ?? "";

  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ page: "1", pageSize: "30", sort: "newest" });
    if (initialQuery.trim()) params.set("search", initialQuery.trim());
    if (categoryId) params.set("categoryId", categoryId);

    api<{ data: { items: EventItem[] } }>(`/events?${params}`)
      .then((res) => {
        if (!cancelled) setResults(res.data.items ?? []);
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
  }, [initialQuery, categoryId, notifyError]);

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (query.trim()) next.set("q", query.trim());
    else next.delete("q");
    setSearchParams(next, { replace: true });
  }

  function applyQuickQuery(value: string) {
    setQuery(value);
    const next = new URLSearchParams(searchParams);
    next.set("q", value);
    setSearchParams(next, { replace: true });
  }

  function selectCategory(id: string) {
    const next = new URLSearchParams(searchParams);
    if (categoryId === id) next.delete("categoryId");
    else next.set("categoryId", id);
    setSearchParams(next, { replace: true });
  }

  function resetAll() {
    setQuery("");
    setSearchParams({}, { replace: true });
    setSelectedCityId("");
  }

  const filtered = selectedCityId
    ? (() => {
        const city = cities.find((c) => c.id === selectedCityId);
        if (!city) return results;
        return results.filter((event) =>
          (showsByEventId[event.id] ?? []).some((s) => s.cityName.toLowerCase() === city.name.toLowerCase()),
        );
      })()
    : results;

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">Search &amp; Filter</h1>
          <p className="mt-0.5 text-sm text-[#A0A0A0]">Find events by title, category, or city.</p>
        </div>

        <form onSubmit={submitSearch} className="space-y-3">
          <div className="flex items-center gap-2.5 rounded-full border border-[#292929] bg-[#191919] px-4 py-3 focus-within:border-[#FF171F]/70">
            <Search className="h-[18px] w-[18px] shrink-0 text-[#A0A0A0]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search events near you"
              aria-label="Search events"
              className="w-full min-w-0 bg-transparent text-sm text-white placeholder-[#A0A0A0] outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  const next = new URLSearchParams(searchParams);
                  next.delete("q");
                  setSearchParams(next, { replace: true });
                }}
                className="rounded-full p-1 text-[#A0A0A0] hover:bg-[#242424] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <Button type="submit" size="sm">
              Search
            </Button>
          </div>
        </form>

        {/* Category chips + city select */}
        <div className="space-y-3">
          <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {categories.length > 0
              ? categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => selectCategory(category.id)}
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      categoryId === category.id
                        ? "border-[#FF171F] bg-[#FF171F] text-white"
                        : "border-[#292929] bg-[#191919] text-[#A0A0A0] hover:text-white"
                    }`}
                  >
                    {category.name}
                  </button>
                ))
              : QUICK_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => applyQuickQuery(tag)}
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      initialQuery.toLowerCase() === tag.toLowerCase()
                        ? "border-[#FF171F] bg-[#FF171F] text-white"
                        : "border-[#292929] bg-[#191919] text-[#A0A0A0] hover:text-white"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
          </div>

          {cities.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <select
                aria-label="Filter by city"
                value={selectedCityId}
                onChange={(e) => setSelectedCityId(e.target.value)}
                className="rounded-xl border border-[#292929] bg-[#191919] px-3 py-2 text-xs text-white outline-none focus:border-[#FF171F]"
              >
                <option value="">All cities</option>
                {cities.map((city) => (
                  <option key={city.id} value={city.id}>
                    {city.name}, {city.state}
                  </option>
                ))}
              </select>
              {(initialQuery || categoryId || selectedCityId) && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="text-xs font-semibold text-[#FF171F] hover:text-[#ff4b52]"
                >
                  Reset all
                </button>
              )}
            </div>
          )}
        </div>

        {/* Results */}
        {loading ? (
          <LoadingState text="Searching events…" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title="No events found"
            text="Try a different keyword, category, or city."
            action={
              (initialQuery || categoryId || selectedCityId) ? (
                <Button variant="secondary" size="sm" onClick={resetAll}>
                  Clear search
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-[#A0A0A0]">
              {filtered.length} result{filtered.length === 1 ? "" : "s"}
            </p>
            {filtered.map((event) => (
              <FeaturedEventCard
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
