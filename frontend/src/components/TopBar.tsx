import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Bell, MapPin, ShieldCheck, Ticket } from "lucide-react";
import { useApp } from "../context/AppContext";
import { getInitials } from "../lib/format";

export function TopBar() {
  const { user, cities, selectedCityId, setSelectedCityId, events, bookmarks } = useApp();
  const [bellOpen, setBellOpen] = useState(false);

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
      isActive ? "bg-[#FF171F]/15 text-[#FF171F]" : "text-[#A0A0A0] hover:bg-[#191919] hover:text-white"
    }`;

  return (
    <header className="sticky top-0 z-40 hidden border-b border-[#292929] bg-[#080808]/95 backdrop-blur-md lg:block">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
        <div className="flex items-center gap-8">
          <Link to="/" className="flex items-center gap-2.5 text-base font-extrabold tracking-wide text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF171F] text-white">
              <Ticket className="h-4 w-4" />
            </span>
            <span>
              EVENZA<span className="text-[#FF171F]">.</span>
            </span>
          </Link>

          <nav aria-label="Main navigation" className="flex items-center gap-1">
            <NavLink to="/" end className={navClass}>
              Home
            </NavLink>
            <NavLink to="/events" className={navClass}>
              Events
            </NavLink>
            <NavLink to="/search" className={navClass}>
              Search
            </NavLink>
            {user && (
              <NavLink to="/bookings" className={navClass}>
                My Bookings
              </NavLink>
            )}
            {user?.role === "ADMIN" && (
              <NavLink to="/admin" className={navClass}>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin
                </span>
              </NavLink>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {cities.length > 0 && (
            <label className="relative flex items-center gap-1.5 rounded-full border border-[#292929] bg-[#191919] px-3 py-1.5 text-xs text-white">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF171F]" />
              <select
                aria-label="Filter by city"
                value={selectedCityId}
                onChange={(e) => setSelectedCityId(e.target.value)}
                className="max-w-[140px] cursor-pointer bg-transparent pr-1 text-xs font-medium text-white outline-none"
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
            </label>
          )}

          <div className="relative">
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setBellOpen((open) => !open)}
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#292929] bg-[#191919] text-white transition-colors hover:border-[#3d3d3d]"
            >
              <Bell className="h-4 w-4" />
              {events.length > 0 && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#FF171F]" />}
            </button>
            {bellOpen && (
              <div className="absolute right-0 top-11 w-72 rounded-2xl border border-[#292929] bg-[#191919] p-4 shadow-2xl shadow-black/60">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Updates</span>
                  <button
                    type="button"
                    onClick={() => setBellOpen(false)}
                    className="text-[11px] text-[#A0A0A0] hover:text-white"
                  >
                    Close
                  </button>
                </div>
                <div className="space-y-2 text-xs text-[#A0A0A0]">
                  <p className="rounded-xl bg-[#242424] p-2.5 text-white">
                    {events.length} published event{events.length === 1 ? "" : "s"} available to explore.
                  </p>
                  <p className="rounded-xl bg-[#242424] p-2.5">
                    {bookmarks.length} saved event{bookmarks.length === 1 ? "" : "s"} in your bookmarks.
                  </p>
                </div>
              </div>
            )}
          </div>

          <Link
            to={user ? "/profile" : "/login"}
            aria-label={user ? "Profile" : "Sign in"}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#292929] bg-[#242424] text-xs font-semibold text-white transition-colors hover:border-[#FF171F]"
          >
            {user ? getInitials(user.fullName) : "IN"}
          </Link>
        </div>
      </div>
    </header>
  );
}
