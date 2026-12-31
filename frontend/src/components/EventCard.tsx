import { Link } from "react-router-dom";
import { Bookmark, Calendar, ChevronRight, MapPin } from "lucide-react";
import type { EventItem, Show } from "../lib/api";
import { formatDateRange, formatMonthDay, getEventImage } from "../lib/format";

export function FeaturedEventCard({
  event,
  nextShow,
  bookmarked,
  onToggleBookmark,
}: {
  event: EventItem;
  nextShow?: Show | undefined;
  bookmarked?: boolean;
  onToggleBookmark?: () => void;
}) {
  const image = getEventImage(event);
  const location = nextShow ? `${nextShow.venueName}, ${nextShow.cityName}` : event.language ?? "Live Event";

  return (
    <article className="group relative flex items-stretch gap-3.5 rounded-2xl border border-[#292929] bg-[#191919] p-3 transition-colors hover:border-[#3d3d3d] md:gap-6 md:p-4">
      <Link
        to={`/events/${event.id}`}
        className="relative h-28 w-[42%] max-w-[200px] shrink-0 overflow-hidden rounded-xl bg-[#242424] sm:h-36 md:h-44 md:max-w-[260px]"
      >
        <img
          src={image}
          alt={event.title}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          loading="lazy"
        />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <Link to={`/events/${event.id}`} className="min-w-0">
              <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-white transition-colors group-hover:text-[#FF171F] md:text-lg">
                {event.title}
              </h3>
            </Link>
            {onToggleBookmark && (
              <button
                type="button"
                aria-label={bookmarked ? "Remove bookmark" : "Bookmark event"}
                onClick={onToggleBookmark}
                className={`shrink-0 rounded-full p-1.5 transition-colors ${
                  bookmarked ? "bg-[#FF171F]/15 text-[#FF171F]" : "text-[#A0A0A0] hover:bg-[#242424] hover:text-white"
                }`}
              >
                <Bookmark className="h-4 w-4" fill={bookmarked ? "currentColor" : "none"} />
              </button>
            )}
          </div>

          <div className="mt-2 flex flex-col gap-1 text-xs text-[#A0A0A0] md:text-sm">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[#FF171F]" />
              <span className="truncate">{formatDateRange(nextShow)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 truncate">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF171F]" />
              <span className="truncate">{location}</span>
            </span>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between">
          <span className="rounded-full bg-[#242424] px-2.5 py-0.5 text-[11px] font-medium text-[#A0A0A0]">
            {event.categoryName ?? event.eventType ?? "Live"}
          </span>
          <Link
            to={`/events/${event.id}`}
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#FF171F] hover:text-[#ff4b52] md:text-sm"
          >
            More
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function UpcomingEventCard({
  event,
  nextShow,
  bookmarked,
  onToggleBookmark,
}: {
  event: EventItem;
  nextShow?: Show | undefined;
  bookmarked?: boolean;
  onToggleBookmark?: () => void;
}) {
  const image = getEventImage(event);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#292929] bg-[#191919] transition-colors hover:border-[#3d3d3d]">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#242424]">
        <Link to={`/events/${event.id}`} className="block h-full w-full">
          <img
            src={image}
            alt={event.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        </Link>
        {onToggleBookmark && (
          <button
            type="button"
            aria-label={bookmarked ? "Remove bookmark" : "Bookmark event"}
            onClick={onToggleBookmark}
            className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
              bookmarked
                ? "border-[#FF171F]/50 bg-[#080808]/85 text-[#FF171F]"
                : "border-[#292929] bg-[#080808]/75 text-white hover:text-[#FF171F]"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" fill={bookmarked ? "currentColor" : "none"} />
          </button>
        )}
      </div>

      <Link to={`/events/${event.id}`} className="flex flex-1 flex-col justify-between p-3">
        <div>
          <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-white transition-colors group-hover:text-[#FF171F] md:text-[15px]">
            {event.title}
          </h3>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#A0A0A0] md:text-xs">
          <span className="truncate">
            {nextShow ? formatMonthDay(nextShow.startsAt) : event.categoryName ?? event.eventType ?? "Live"}
          </span>
          <span className="shrink-0 truncate text-[#A0A0A0]/80">
            {nextShow ? nextShow.cityName : event.language ?? ""}
          </span>
        </div>
      </Link>
    </article>
  );
}
