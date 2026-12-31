const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:3000/api/v1";
let accessToken: string | null = null;
let authEpoch = 0;
let refreshPromise: Promise<boolean> | null = null;
let sessionRestorePromise: Promise<User | null> | null = null;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
  authEpoch += 1;
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; idempotencyKey?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const send = () => {
    const headers = new Headers({ Accept: "application/json" });
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    if (options.body !== undefined) headers.set("Content-Type", "application/json");
    if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);
    const init: RequestInit = {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers,
      credentials: "include",
    };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);
    if (options.signal) init.signal = options.signal;
    return fetch(`${API_BASE}${path}`, init);
  };

  let response = await send();
  if (response.status === 401 && !path.startsWith("/auth/") && accessToken) {
    const epoch = authEpoch;
    refreshPromise ??= fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then(async (refresh) => {
        if (!refresh.ok) return false;
        const refreshed = (await refresh.json()) as { data?: { accessToken?: string } };
        if (!refreshed.data?.accessToken) return false;
        if (authEpoch !== epoch) return false;
        setAccessToken(refreshed.data.accessToken);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
    if (await refreshPromise) response = await send();
  }

  if (response.status === 204) return undefined as T;
  const json: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = (json as { error?: { message?: string; code?: string } }).error;
    throw new ApiError(
      error?.message ?? "The request could not be completed.",
      response.status,
      error?.code ?? "REQUEST_FAILED",
    );
  }
  return json as T;
}

export async function signIn(email: string, password: string, register = false, fullName = "") {
  const result = await api<{ data: { user: User; accessToken: string } }>(
    `/auth/${register ? "register" : "login"}`,
    {
      body: register ? { fullName, email, password } : { email, password },
    },
  );
  setAccessToken(result.data.accessToken);
  return result.data.user;
}

export async function restoreSession(): Promise<User | null> {
  sessionRestorePromise ??= (async () => {
    try {
      const result = await api<{ data: { user: User; accessToken: string } }>("/auth/refresh", {
        body: {},
      });
      setAccessToken(result.data.accessToken);
      return result.data.user;
    } catch {
      setAccessToken(null);
      return null;
    }
  })().finally(() => {
    sessionRestorePromise = null;
  });
  return sessionRestorePromise;
}

export async function signOut() {
  setAccessToken(null);
  try {
    await api("/auth/logout", { body: {} });
  } finally {
    setAccessToken(null);
  }
}

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: "CUSTOMER" | "ADMIN";
  status?: string;
}

export interface Category {
  id: string;
  name: string;
  slug?: string;
  description?: string | null;
}

export interface City {
  id: string;
  name: string;
  state: string;
  countryCode?: string;
}

export interface EventItem {
  id: string;
  categoryId?: string;
  title: string;
  description?: string | null;
  language?: string;
  eventType?: string;
  posterImageRef?: string | null;
  bannerImageRef?: string | null;
  categoryName?: string;
  ageRestriction?: number | null;
  durationMinutes?: number | null;
  status?: string;
  publishedAt?: string | null;
  createdAt?: string;
}

export interface Show {
  id: string;
  eventId: string;
  eventTitle: string;
  hallId: string;
  hallName: string;
  venueName: string;
  cityName: string;
  startsAt: string;
  endsAt: string;
  status: string;
}

export interface Seat {
  id: string;
  seatId: string;
  rowLabel: string;
  seatLabel: string;
  category: { code: string; name: string };
  price: string;
  status: "AVAILABLE" | "HELD" | "BOOKED" | "BLOCKED";
  holdExpiresAt?: string | null;
}

export interface Ticket {
  id: string;
  status: string;
  issuedAt: string;
  eventTitle: string;
  venueName: string;
  hallName: string;
  rowLabel: string;
  seatLabel: string;
  startsAt: string;
}

export interface Booking {
  id: string;
  status: string;
  totalAmount: string;
  eventTitle: string;
  startsAt: string;
  expiresAt?: string;
  seatCount?: number;
  items?: Array<{ seatLabel: string; rowLabel: string; price: string }>;
}
