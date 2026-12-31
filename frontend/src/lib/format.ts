import type { EventItem, Seat, Show } from "./api";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function formatMoney(value: string | number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value));
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatShortDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function formatMonthDay(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

export function formatTime(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));
}

export function formatDateRange(show: Show | undefined): string {
  if (!show) return "Upcoming dates";
  return `${formatMonthDay(show.startsAt)} · ${formatTime(show.startsAt)}`;
}

export function formatDuration(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return "Live event";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (!hrs) return `${mins}m`;
  return mins ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function makeIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function groupSeatRows(seats: Seat[]): Array<[string, Seat[]]> {
  const groups = new Map<string, Seat[]>();
  for (const seat of seats) {
    groups.set(seat.rowLabel, [...(groups.get(seat.rowLabel) ?? []), seat]);
  }
  return [...groups.entries()];
}

export function getInitials(name?: string | null): string {
  if (!name?.trim()) return "EV";
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "EV";
}

/**
 * Selects a real uploaded image when present, otherwise picks a curated
 * local dark-moody photograph stored in /public/images/ by event type/category.
 */
export function getEventImage(event: Pick<EventItem, "posterImageRef" | "bannerImageRef" | "eventType" | "categoryName" | "title">): string {
  if (event.posterImageRef && /^(https?:\/\/|\/)/.test(event.posterImageRef)) {
    return event.posterImageRef;
  }
  const key = `${event.eventType ?? ""} ${event.categoryName ?? ""} ${event.title ?? ""}`.toLowerCase();
  if (/concert|music|garba|indie|band|dj|album|festival|arts|food|fair|celebration|birthday|marriage|wedding/.test(key)) {
    return "/images/concert.jpg";
  }
  if (/movie|film|cinema|screen/.test(key)) return "/images/movie.jpg";
  if (/sport|cricket|football|match|cup|arena/.test(key)) return "/images/sports.jpg";
  if (/comedy|stand.?up|laugh|theatre|play|drama|stage|silk/.test(key)) return "/images/comedy.jpg";
  return "/images/concert.jpg";
}

export function getEventBanner(event: Pick<EventItem, "bannerImageRef" | "posterImageRef" | "eventType" | "categoryName" | "title">): string {
  if (event.bannerImageRef && /^(https?:\/\/|\/)/.test(event.bannerImageRef)) {
    return event.bannerImageRef;
  }
  return getEventImage(event);
}

export function statusLabel(status: string): string {
  return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusBadgeClass(status: string): string {
  const upper = status.toUpperCase();
  if (["CONFIRMED", "VALID", "ACTIVE", "SUCCEEDED"].includes(upper)) {
    return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
  }
  if (["PENDING_PAYMENT", "HELD", "PENDING"].includes(upper)) {
    return "bg-amber-500/15 text-amber-400 border-amber-500/30";
  }
  if (["CANCELLED", "DISABLED", "EXPIRED", "FAILED", "REFUNDED", "USED"].includes(upper)) {
    return "bg-[#FF171F]/15 text-[#FF6B70] border-[#FF171F]/30";
  }
  return "bg-[#242424] text-[#A0A0A0] border-[#292929]";
}
