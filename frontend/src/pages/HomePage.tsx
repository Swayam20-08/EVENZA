import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CalendarDays, MapPin, Search } from "lucide-react";
import { Layout } from "../components/Layout";
import { CategoryRail, type CategoryDisplayItem } from "../components/CategoryRail";
import { FeaturedEventCard, UpcomingEventCard } from "../components/EventCard";
import { Button, EmptyState, LoadingState, SectionHeader } from "../components/ui";
import { useApp } from "../context/AppContext";
import { getInitials } from "../lib/format";

export function HomePage() {
  const {
    user,
    categories,
    cities,
    selectedCityId,
    selectedCityName,
    setSelectedCityId,
    events,
    showsByEventId,
    eventsLoading,
    bookmarks,
    isBookmarked,
    toggleBookmark,
  } = useApp();

  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [bellOpen, setBellOpen] = useState(false);

  const visibleEvents = useMemo(() => {
    if (!selectedCityId) return events;
    const cityName = cities.find((c) => c.id === selectedCityId)?.name?.toLowerCase();
    if (!cityName) return events;
    const matching = events.filter((event) =>
      (showsByEventId[event.id] ?? []).some((show) => show.cityName.toLowerCase() === cityName),
    );
    return matching.length > 0 ? matching : events;
  }, [events, selectedCityId, cities, showsByEventId]);

  const featuredEvent = visibleEvents[0];
  const upcomingEvents = visibleEvents.slice(1, 9);

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
  }

  function handleCategorySelect(item: CategoryDisplayItem) {
    if (item.paramKey === "categoryId") {
      navigate(`/events?categoryId=${encodeURIComponent(item.paramValue)}`);
    } else {
      navigate(`/search?q=${encodeURIComponent(item.paramValue)}`);
    }
  }

  return (
    <Layout>
      <div className="space-y-6 md:space-y-8">
        {/* 1. Header — Mobile matches reference strictly; Desktop shows heading cleanly below TopBar */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <Link
              to={user ? "/profile" : "/login"}
              aria-label={user ? "Profile" : "Sign in"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#292929] bg-[#242424] text-xs font-bold text-white"
            >
              {user ? getInitials(user.fullName) : "EV"}
            </Link>

            <label className="relative flex max-w-[62%] items-center gap-1.5 rounded-full border border-[#292929] bg-[#191919] px-3.5 py-2 text-xs text-white">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF171F]" />
              {cities.length > 0 ? (
                <select
                  aria-label="Select location"
                  value={selectedCityId}
                  onChange={(e) => setSelectedCityId(e.target.value)}
                  className="max-w-full cursor-pointer truncate bg-transparent text-xs font-medium text-white outline-none"
                >
                  <option value="" className="bg-[#191919] text-white">
                    All Cities
                  </option>
                  {cities.map((city) => (
                    <option key={city.id} value={city.id} className="bg-[#191919] text-white">
                      {city.name}, {city.state}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="truncate font-medium">{selectedCityName}</span>
              )}
            </label>

            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setBellOpen((open) => !open)}
                className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#292929] bg-[#191919] text-white"
              >
                <Bell className="h-[18px] w-[18px]" />
                {events.length > 0 && <span className="absolute right-2.5 top-2.5 h-1.5 w-1.5 rounded-full bg-[#FF171F]" />}
              </button>
              {bellOpen && (
                <div className="absolute right-0 top-12 z-30 w-64 rounded-2xl border border-[#292929] bg-[#191919] p-3.5 shadow-2xl shadow-black/70">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">Notifications</span>
                    <button
                      type="button"
                      onClick={() => setBellOpen(false)}
                      className="text-[11px] text-[#A0A0A0]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="space-y-2 text-xs text-[#A0A0A0]">
                    <p className="rounded-xl bg-[#242424] p-2.5 text-white">
                      {events.length} event{events.length === 1 ? "" : "s"} currently live.
                    </p>
                    <p className="rounded-xl bg-[#242424] p-2.5">
                      {bookmarks.length} bookmarked event{bookmarks.length === 1 ? "" : "s"}.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <h1 className="text-[22px] font-bold tracking-tight text-white md:text-3xl">
            Discover Amazing Events
          </h1>
        </section>

        {/* 2. Search bar */}
        <form onSubmit={handleSearch} className="w-full">
          <div className="flex items-center gap-2.5 rounded-full border border-[#292929] bg-[#191919] px-4 py-3 transition-colors focus-within:border-[#FF171F]/70 md:max-w-2xl md:py-3.5">
            <Search className="h-[18px] w-[18px] shrink-0 text-[#A0A0A0]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search events near you"
              aria-label="Search events near you"
              className="w-full min-w-0 bg-transparent text-sm text-white placeholder-[#A0A0A0] outline-none"
            />
            {searchQuery && (
              <button
                type="submit"
                className="shrink-0 rounded-full bg-[#FF171F] px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#e01219]"
              >
                Go
              </button>
            )}
          </div>
        </form>

        {/* 3. Categories */}
        <section>
          <SectionHeader title="Categories" />
          <CategoryRail categories={categories} onSelect={handleCategorySelect} />
        </section>

        {eventsLoading ? (
          <LoadingState text="Loading live events…" />
        ) : visibleEvents.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title="No published events yet"
            text="When events are published in EVENZA, they will appear here ready for booking."
            action={
              <Link to="/events">
                <Button variant="secondary" size="sm">
                  Browse Events
                </Button>
              </Link>
            }
          />
        ) : (
          <>
            {/* 4. Popular Events */}
            {featuredEvent && (
              <section>
                <SectionHeader title="Popular Events" actionLabel="View All" actionTo="/events" />
                <FeaturedEventCard
                  event={featuredEvent}
                  nextShow={showsByEventId[featuredEvent.id]?.[0]}
                  bookmarked={isBookmarked(featuredEvent.id)}
                  onToggleBookmark={() => toggleBookmark(featuredEvent.id, featuredEvent.title)}
                />
              </section>
            )}

            {/* 5. Upcoming Events */}
            {upcomingEvents.length > 0 && (
              <section>
                <SectionHeader title="Upcoming Events" actionLabel="View All" actionTo="/events" />
                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                  {upcomingEvents.map((event) => (
                    <UpcomingEventCard
                      key={event.id}
                      event={event}
                      nextShow={showsByEventId[event.id]?.[0]}
                      bookmarked={isBookmarked(event.id)}
                      onToggleBookmark={() => toggleBookmark(event.id, event.title)}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
