import type { Pool } from "pg";
import { AppError } from "../../utils/app-error";

export interface VenueRecord {
  id: string;
  cityId: string;
  cityName: string;
  state: string;
  name: string;
  addressLine1: string;
  addressLine2: string | null;
  locality: string | null;
  postalCode: string;
  description: string;
  imageRef: string | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  updatedAt: string;
}

interface VenueRow {
  id: string; city_id: string; city_name: string; state: string; name: string;
  address_line_1: string; address_line_2: string | null; locality: string | null;
  postal_code: string; description: string; image_ref: string | null;
  status: "ACTIVE" | "INACTIVE"; created_at: Date; updated_at: Date;
}

function convert(row: VenueRow): VenueRecord {
  return { id: row.id, cityId: row.city_id, cityName: row.city_name, state: row.state, name: row.name, addressLine1: row.address_line_1, addressLine2: row.address_line_2, locality: row.locality, postalCode: row.postal_code, description: row.description, imageRef: row.image_ref, status: row.status, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() };
}

const venueSelect = `SELECT v.id, v.city_id, c.name AS city_name, c.state, v.name, v.address_line_1,
  v.address_line_2, v.locality, v.postal_code, v.description, v.image_ref, v.status, v.created_at, v.updated_at
  FROM venues v JOIN cities c ON c.id = v.city_id`;

function duplicate(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function listVenues(pool: Pool, input: { cityId?: string | undefined; page: number; pageSize: number; includeInactive?: boolean | undefined }) {
  const values: unknown[] = [];
  const where: string[] = [];
  if (!input.includeInactive) where.push("v.status = 'ACTIVE' AND c.is_active = true");
  if (input.cityId) { values.push(input.cityId); where.push(`v.city_id = $${values.length}`); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const count = await pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM venues v JOIN cities c ON c.id = v.city_id ${whereSql}`, values);
  const result = await pool.query<VenueRow>(
    `${venueSelect} ${whereSql} ORDER BY v.name, v.id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, input.pageSize, (input.page - 1) * input.pageSize],
  );
  const total = count.rows[0]?.total ?? 0;
  return { items: result.rows.map(convert), pagination: { page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) } };
}

export async function getVenue(pool: Pool, id: string, includeInactive = false) {
  const result = await pool.query<VenueRow>(
    `${venueSelect} WHERE v.id = $1${includeInactive ? "" : " AND v.status = 'ACTIVE' AND c.is_active = true"}`,
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new AppError(404, "VENUE_NOT_FOUND", "Venue was not found");
  const halls = await pool.query<{ id: string; name: string; hall_type: string; status: string }>(
    `SELECT id, name, hall_type, status FROM halls WHERE venue_id = $1 ${includeInactive ? "" : "AND status = 'ACTIVE'"} ORDER BY name, id`,
    [id],
  );
  return { ...convert(row), halls: halls.rows.map((hall) => ({ id: hall.id, name: hall.name, hallType: hall.hall_type, status: hall.status })) };
}

export interface VenueInput {
  cityId: string; name: string; addressLine1: string; addressLine2?: string | null | undefined;
  locality?: string | null | undefined; postalCode: string; description?: string | undefined;
  imageRef?: string | null | undefined;
}
export type VenuePatch = { [Key in keyof VenueInput]?: VenueInput[Key] | undefined } & { status?: "ACTIVE" | "INACTIVE" | undefined };

export async function createVenue(pool: Pool, input: VenueInput): Promise<VenueRecord> {
  try {
    const result = await pool.query<VenueRow>(
      `INSERT INTO venues (city_id, name, address_line_1, address_line_2, locality, postal_code, description, image_ref)
       SELECT c.id, $2, $3, $4, $5, $6, $7, $8 FROM cities c WHERE c.id = $1 AND c.is_active = true
       RETURNING id, city_id, (SELECT name FROM cities WHERE id = city_id) AS city_name,
         (SELECT state FROM cities WHERE id = city_id) AS state, name, address_line_1, address_line_2,
         locality, postal_code, description, image_ref, status, created_at, updated_at`,
      [input.cityId, input.name.trim(), input.addressLine1.trim(), input.addressLine2 ?? null, input.locality ?? null, input.postalCode.trim(), input.description ?? "", input.imageRef ?? null],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(400, "CITY_INVALID", "Active city was not found");
    return convert(row);
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "VENUE_EXISTS", "Venue name already exists in this city");
    throw error;
  }
}

export async function updateVenue(pool: Pool, id: string, input: VenuePatch): Promise<VenueRecord> {
  try {
    const result = await pool.query<VenueRow>(
      `UPDATE venues v SET city_id = COALESCE($2, v.city_id), name = COALESCE($3, v.name),
         address_line_1 = COALESCE($4, v.address_line_1), address_line_2 = CASE WHEN $5 THEN $6 ELSE v.address_line_2 END,
         locality = CASE WHEN $7 THEN $8 ELSE v.locality END, postal_code = COALESCE($9, v.postal_code),
         description = COALESCE($10, v.description), image_ref = CASE WHEN $11 THEN $12 ELSE v.image_ref END,
         status = COALESCE($13, v.status)
       FROM cities c WHERE v.id = $1 AND c.id = COALESCE($2, v.city_id) AND c.is_active = true
       RETURNING v.id, v.city_id, c.name AS city_name, c.state, v.name, v.address_line_1,
         v.address_line_2, v.locality, v.postal_code, v.description, v.image_ref, v.status, v.created_at, v.updated_at`,
      [id, input.cityId ?? null, input.name?.trim() ?? null, input.addressLine1?.trim() ?? null,
        input.addressLine2 !== undefined, input.addressLine2 ?? null, input.locality !== undefined, input.locality ?? null,
        input.postalCode?.trim() ?? null, input.description ?? null, input.imageRef !== undefined, input.imageRef ?? null, input.status ?? null],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(404, "VENUE_OR_CITY_NOT_FOUND", "Venue or active city was not found");
    return convert(row);
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "VENUE_EXISTS", "Venue name already exists in this city");
    throw error;
  }
}
