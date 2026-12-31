import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, restoreSession, signIn as apiSignIn, signOut as apiSignOut, type Category, type City, type EventItem, type Show, type User } from "../lib/api";
import { loadBookmarks, saveBookmarks } from "../lib/bookmarks";
import { errorMessage } from "../lib/format";

export type Notice = { id: number; kind: "error" | "success" | "info"; text: string } | null;

interface AppContextValue {
  user: User | null;
  authReady: boolean;
  notice: Notice;
  notify: (kind: "error" | "success" | "info", text: string) => void;
  notifyError: (error: unknown) => void;
  clearNotice: () => void;
  signIn: (email: string, password: string, register?: boolean, fullName?: string) => Promise<User>;
  signOut: () => Promise<void>;
  setUser: (user: User | null) => void;

  categories: Category[];
  cities: City[];
  selectedCityId: string;
  selectedCityName: string;
  setSelectedCityId: (id: string) => void;

  events: EventItem[];
  showsByEventId: Record<string, Show[]>;
  eventsLoading: boolean;
  refreshCatalog: () => Promise<void>;

  bookmarks: string[];
  isBookmarked: (eventId: string) => boolean;
  toggleBookmark: (eventId: string, title?: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [selectedCityId, setSelectedCityIdState] = useState<string>(() => {
    try {
      return window.localStorage.getItem("evenza.cityId.v1") ?? "";
    } catch {
      return "";
    }
  });
  const [events, setEvents] = useState<EventItem[]>([]);
  const [showsByEventId, setShowsByEventId] = useState<Record<string, Show[]>>({});
  const [eventsLoading, setEventsLoading] = useState(true);
  const [bookmarks, setBookmarks] = useState<string[]>(() => loadBookmarks());

  const notify = useCallback((kind: "error" | "success" | "info", text: string) => {
    setNotice({ id: Date.now(), kind, text });
  }, []);

  const notifyError = useCallback((error: unknown) => {
    setNotice({ id: Date.now(), kind: "error", text: errorMessage(error) });
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    void restoreSession()
      .then(setUser)
      .finally(() => setAuthReady(true));
  }, []);

  const refreshCatalog = useCallback(async () => {
    setEventsLoading(true);
    try {
      const [eventRes, catRes, cityRes, showRes] = await Promise.all([
        api<{ data: { items: EventItem[] } }>("/events?page=1&pageSize=50&sort=newest"),
        api<{ data: { categories: Category[] } }>("/categories").catch(() => ({ data: { categories: [] } })),
        api<{ data: { cities: City[] } }>("/cities").catch(() => ({ data: { cities: [] } })),
        api<{ data: { shows: Show[] } }>("/shows?page=1&pageSize=100").catch(() => ({ data: { shows: [] } })),
      ]);
      setEvents(eventRes.data.items ?? []);
      setCategories(catRes.data.categories ?? []);
      setCities(cityRes.data.cities ?? []);

      const grouped: Record<string, Show[]> = {};
      for (const show of showRes.data.shows ?? []) {
        grouped[show.eventId] = [...(grouped[show.eventId] ?? []), show];
      }
      setShowsByEventId(grouped);
    } catch {
      // Keep UI functional; pages surface explicit fetch errors when needed.
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  const setSelectedCityId = useCallback((id: string) => {
    setSelectedCityIdState(id);
    try {
      if (id) window.localStorage.setItem("evenza.cityId.v1", id);
      else window.localStorage.removeItem("evenza.cityId.v1");
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const selectedCityName = useMemo(() => {
    if (!selectedCityId) return "All Cities";
    const found = cities.find((city) => city.id === selectedCityId);
    return found ? `${found.name}, ${found.state}` : "All Cities";
  }, [cities, selectedCityId]);

  const signIn = useCallback(async (email: string, password: string, register = false, fullName = "") => {
    const nextUser = await apiSignIn(email, password, register, fullName);
    setUser(nextUser);
    return nextUser;
  }, []);

  const signOut = useCallback(async () => {
    await apiSignOut();
    setUser(null);
  }, []);

  const isBookmarked = useCallback((eventId: string) => bookmarks.includes(eventId), [bookmarks]);

  const toggleBookmark = useCallback((eventId: string, title?: string) => {
    setBookmarks((prev) => {
      const exists = prev.includes(eventId);
      const next = exists ? prev.filter((id) => id !== eventId) : [...prev, eventId];
      saveBookmarks(next);
      setNotice({
        id: Date.now(),
        kind: "info",
        text: exists
          ? `Removed${title ? ` "${title}"` : ""} from saved events.`
          : `Saved${title ? ` "${title}"` : ""} to bookmarks.`,
      });
      return next;
    });
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      user,
      authReady,
      notice,
      notify,
      notifyError,
      clearNotice,
      signIn,
      signOut,
      setUser,
      categories,
      cities,
      selectedCityId,
      selectedCityName,
      setSelectedCityId,
      events,
      showsByEventId,
      eventsLoading,
      refreshCatalog,
      bookmarks,
      isBookmarked,
      toggleBookmark,
    }),
    [
      user,
      authReady,
      notice,
      notify,
      notifyError,
      clearNotice,
      signIn,
      signOut,
      categories,
      cities,
      selectedCityId,
      selectedCityName,
      setSelectedCityId,
      events,
      showsByEventId,
      eventsLoading,
      refreshCatalog,
      bookmarks,
      isBookmarked,
      toggleBookmark,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
