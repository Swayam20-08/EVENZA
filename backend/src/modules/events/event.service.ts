import type { Pool } from "pg";
import { AppError } from "../../utils/app-error";
import { LocalMediaStorage, type MediaStorage } from "../../storage/media-storage";

export type EventType = "MOVIE" | "CONCERT" | "COMEDY" | "SPORTS" | "THEATRE" | "FESTIVAL" | "OTHER";
export type EventStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export interface EventRecord {
  id: string;
  categoryId: string;
  categoryName: string;
  title: string;
  description: string;
  posterImageRef: string | null;
  bannerImageRef: string | null;
  language: string;
  eventType: EventType;
  ageRestriction: number | null;
  durationMinutes: number | null;
  status: EventStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

interface EventRow {
  id: string;
  category_id: string;
  category_name: string;
  title: string;
  description: string;
  poster_image_ref: string | null;
  banner_image_ref: string | null;
  language: string;
  event_type: EventType;
  age_restriction: number | null;
  duration_minutes: number | null;
  status: EventStatus;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
}

export interface EventInput {
  categoryId: string;
  title: string;
  description?: string | undefined;
  posterImageRef?: string | null | undefined;
  bannerImageRef?: string | null | undefined;
  language: string;
  eventType: EventType;
  ageRestriction?: number | null | undefined;
  durationMinutes?: number | null | undefined;
}

export type EventPatch = { [Field in keyof EventInput]?: EventInput[Field] | undefined };

export interface EventFilters {
  page: number;
  pageSize: number;
  search?: string | undefined;
  categoryId?: string | undefined;
  language?: string | undefined;
  eventType?: EventType | undefined;
  sort: "newest" | "oldest" | "title";
  status?: EventStatus | undefined;
}

const mediaStorage: MediaStorage = new LocalMediaStorage();

function toEvent(row: EventRow): EventRecord {
  return {
    id: row.id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    title: row.title,
    description: row.description,
    posterImageRef: row.poster_image_ref,
    bannerImageRef: row.banner_image_ref,
    language: row.language,
    eventType: row.event_type,
    ageRestriction: row.age_restriction,
    durationMinutes: row.duration_minutes,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    publishedAt: row.published_at?.toISOString() ?? null,
  };
}

const eventSelect = `SELECT e.id, e.category_id, c.name AS category_name, e.title, e.description,
  e.poster_image_ref, e.banner_image_ref, e.language, e.event_type, e.age_restriction,
  e.duration_minutes, e.status, e.created_at, e.updated_at, e.published_at
  FROM events e JOIN event_categories c ON c.id = e.category_id`;

function isForeignKeyViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23503";
}

export async function listEvents(pool: Pool, filters: EventFilters, admin = false) {
  const values: unknown[] = [];
  const where: string[] = [];
  if (!admin) where.push("e.status = 'PUBLISHED'");
  else if (filters.status) {
    values.push(filters.status);
    where.push(`e.status = $${values.length}`);
  }
  const addFilter = (expression: string, value: unknown) => {
    values.push(value);
    where.push(expression.replace("?", `$${values.length}`));
  };
  if (filters.categoryId) addFilter("e.category_id = ?", filters.categoryId);
  if (filters.language) addFilter("lower(e.language) = lower(?)", filters.language);
  if (filters.eventType) addFilter("e.event_type = ?", filters.eventType);
  if (filters.search) {
    const search = filters.search.replace(/[\\%_]/g, "\\$&");
    addFilter("e.title ILIKE ? ESCAPE E'\\\\'", `%${search}%`);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const count = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM events e ${whereSql}`,
    values,
  );
  const orderBy = filters.sort === "title" ? "e.title ASC, e.id ASC" : filters.sort === "oldest" ? "e.created_at ASC, e.id ASC" : "e.created_at DESC, e.id DESC";
  const listValues = [...values, filters.pageSize, (filters.page - 1) * filters.pageSize];
  const result = await pool.query<EventRow>(
    `${eventSelect} ${whereSql} ORDER BY ${orderBy} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    listValues,
  );
  const total = count.rows[0]?.total ?? 0;
  return {
    items: result.rows.map(toEvent),
    pagination: { page: filters.page, pageSize: filters.pageSize, total, totalPages: Math.ceil(total / filters.pageSize) },
  };
}

export async function getEvent(pool: Pool, id: string, admin = false): Promise<EventRecord> {
  const result = await pool.query<EventRow>(
    `${eventSelect} WHERE e.id = $1${admin ? "" : " AND e.status = 'PUBLISHED'"}`,
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new AppError(404, "EVENT_NOT_FOUND", "Event was not found");
  return toEvent(row);
}

export async function createEvent(pool: Pool, input: EventInput): Promise<EventRecord> {
  try {
    const result = await pool.query<EventRow>(
      `INSERT INTO events (category_id, title, description, poster_image_ref, banner_image_ref, language,
                           event_type, age_restriction, duration_minutes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, category_id, (SELECT name FROM event_categories WHERE id = category_id) AS category_name,
                 title, description, poster_image_ref, banner_image_ref, language, event_type,
                 age_restriction, duration_minutes, status, created_at, updated_at, published_at`,
      [input.categoryId, input.title, input.description ?? "", mediaStorage.reference(input.posterImageRef), mediaStorage.reference(input.bannerImageRef), input.language, input.eventType, input.ageRestriction ?? null, input.durationMinutes ?? null],
    );
    return toEvent(result.rows[0]!);
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new AppError(400, "CATEGORY_INVALID", "Event category does not exist");
    throw error;
  }
}

export async function updateEvent(pool: Pool, id: string, input: EventPatch): Promise<EventRecord> {
  const fields: Array<[keyof EventInput, string]> = [
    ["categoryId", "category_id"], ["title", "title"], ["description", "description"],
    ["posterImageRef", "poster_image_ref"], ["bannerImageRef", "banner_image_ref"],
    ["language", "language"], ["eventType", "event_type"],
    ["ageRestriction", "age_restriction"], ["durationMinutes", "duration_minutes"],
  ];
  const values: unknown[] = [id];
  const assignments: string[] = [];
  for (const [field, column] of fields) {
    if (Object.hasOwn(input, field)) {
      const value = input[field];
      values.push(field === "posterImageRef" || field === "bannerImageRef" ? mediaStorage.reference(value as string | null | undefined) : value);
      assignments.push(`${column} = $${values.length}`);
    }
  }
  if (assignments.length === 0) throw new AppError(400, "VALIDATION_ERROR", "No event fields were provided");
  try {
    const result = await pool.query<EventRow>(
      `UPDATE events e SET ${assignments.join(", ")}
       FROM event_categories c
       WHERE e.id = $1 AND c.id = e.category_id
       RETURNING e.id, e.category_id, c.name AS category_name, e.title, e.description, e.poster_image_ref,
                 e.banner_image_ref, e.language, e.event_type, e.age_restriction, e.duration_minutes,
                 e.status, e.created_at, e.updated_at, e.published_at`,
      values,
    );
    const row = result.rows[0];
    if (!row) throw new AppError(404, "EVENT_NOT_FOUND", "Event was not found");
    return toEvent(row);
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new AppError(400, "CATEGORY_INVALID", "Event category does not exist");
    throw error;
  }
}

export async function setEventStatus(pool: Pool, id: string, status: EventStatus): Promise<EventRecord> {
  const result = await pool.query<EventRow>(
    `UPDATE events e SET status = $2,
       published_at = CASE WHEN $2 = 'PUBLISHED' THEN COALESCE(e.published_at, now()) ELSE NULL END
     FROM event_categories c
     WHERE e.id = $1 AND c.id = e.category_id
     RETURNING e.id, e.category_id, c.name AS category_name, e.title, e.description, e.poster_image_ref,
               e.banner_image_ref, e.language, e.event_type, e.age_restriction, e.duration_minutes,
               e.status, e.created_at, e.updated_at, e.published_at`,
    [id, status],
  );
  const row = result.rows[0];
  if (!row) throw new AppError(404, "EVENT_NOT_FOUND", "Event was not found");
  return toEvent(row);
}

export async function deleteEvent(pool: Pool, id: string): Promise<void> {
  try {
    const result = await pool.query("DELETE FROM events WHERE id = $1", [id]);
    if (result.rowCount === 0) throw new AppError(404, "EVENT_NOT_FOUND", "Event was not found");
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23503") throw new AppError(409, "EVENT_IN_USE", "Event has scheduled shows or booking history and cannot be deleted");
    throw error;
  }
}
