import type { Pool } from "pg";
import { AppError } from "../../utils/app-error";
import { withTransaction } from "../../utils/transactions";

export type HallType = "SCREEN" | "AUDITORIUM" | "ARENA" | "THEATRE" | "OTHER";
export type HallState = "ACTIVE" | "INACTIVE";

export interface HallRecord {
  id: string; venueId: string; name: string; hallType: HallType; description: string; status: HallState;
  createdAt: string; updatedAt: string;
}
interface HallRowRecord {
  id: string; venue_id: string; name: string; hall_type: HallType; description: string;
  status: HallState; created_at: Date; updated_at: Date;
}
function toHall(row: HallRowRecord): HallRecord {
  return { id: row.id, venueId: row.venue_id, name: row.name, hallType: row.hall_type, description: row.description, status: row.status, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() };
}
function duplicate(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function listHalls(pool: Pool, venueId: string, includeInactive = false): Promise<HallRecord[]> {
  const result = await pool.query<HallRowRecord>(
    `SELECT h.id, h.venue_id, h.name, h.hall_type, h.description, h.status, h.created_at, h.updated_at
     FROM halls h JOIN venues v ON v.id = h.venue_id
     WHERE h.venue_id = $1 ${includeInactive ? "" : "AND h.status = 'ACTIVE' AND v.status = 'ACTIVE'"}
     ORDER BY h.name, h.id`,
    [venueId],
  );
  return result.rows.map(toHall);
}

export async function createHall(pool: Pool, input: { venueId: string; name: string; hallType: HallType; description?: string | undefined }): Promise<HallRecord> {
  try {
    const result = await pool.query<HallRowRecord>(
      `INSERT INTO halls (venue_id, name, hall_type, description)
       SELECT id, $2, $3, $4 FROM venues WHERE id = $1 AND status = 'ACTIVE'
       RETURNING id, venue_id, name, hall_type, description, status, created_at, updated_at`,
      [input.venueId, input.name.trim(), input.hallType, input.description ?? ""],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(400, "VENUE_INACTIVE", "Active venue was not found");
    return toHall(row);
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "HALL_EXISTS", "Hall name already exists in this venue");
    throw error;
  }
}

export async function updateHall(pool: Pool, id: string, input: { name?: string | undefined; hallType?: HallType | undefined; description?: string | undefined; status?: HallState | undefined }): Promise<HallRecord> {
  try {
    const result = await pool.query<HallRowRecord>(
      `UPDATE halls SET name = COALESCE($2, name), hall_type = COALESCE($3, hall_type),
         description = COALESCE($4, description), status = COALESCE($5, status)
       WHERE id = $1 RETURNING id, venue_id, name, hall_type, description, status, created_at, updated_at`,
      [id, input.name?.trim() ?? null, input.hallType ?? null, input.description ?? null, input.status ?? null],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(404, "HALL_NOT_FOUND", "Hall was not found");
    return toHall(row);
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "HALL_EXISTS", "Hall name already exists in this venue");
    throw error;
  }
}

export interface HallRowInput { label: string; displayOrder: number; isActive?: boolean | undefined }
export interface SeatInput { hallRowId: string; seatCategoryId: string; seatNumber: number; seatLabel: string; columnOrder: number }

export async function createHallRow(pool: Pool, hallId: string, input: HallRowInput) {
  try {
    return await withTransaction(pool, async (client) => {
      const hall = await client.query("SELECT id FROM halls WHERE id = $1 AND status = 'ACTIVE' FOR UPDATE", [hallId]);
      if (!hall.rows[0]) throw new AppError(404, "HALL_NOT_FOUND", "Active hall was not found");
      const result = await client.query(
        `INSERT INTO hall_rows (hall_id, label, display_order, is_active)
         VALUES ($1, $2, $3, $4) RETURNING id, hall_id, label, display_order, is_active, created_at, updated_at`,
        [hallId, input.label.trim(), input.displayOrder, input.isActive ?? true],
      );
      return result.rows[0];
    });
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "HALL_ROW_EXISTS", "Row label or display order already exists in this hall");
    throw error;
  }
}

export async function updateHallRow(pool: Pool, hallId: string, rowId: string, input: { label?: string | undefined; displayOrder?: number | undefined; isActive?: boolean | undefined }) {
  try {
    return await withTransaction(pool, async (client) => {
      const hall = await client.query("SELECT id FROM halls WHERE id = $1 FOR UPDATE", [hallId]);
      if (!hall.rows[0]) throw new AppError(404, "HALL_NOT_FOUND", "Hall was not found");
      const result = await client.query(
        `UPDATE hall_rows SET label = COALESCE($3, label), display_order = COALESCE($4, display_order), is_active = COALESCE($5, is_active)
         WHERE id = $2 AND hall_id = $1 RETURNING id, hall_id, label, display_order, is_active, created_at, updated_at`,
        [hallId, rowId, input.label?.trim() ?? null, input.displayOrder ?? null, input.isActive ?? null],
      );
      if (!result.rows[0]) throw new AppError(404, "HALL_ROW_NOT_FOUND", "Seat row was not found");
      return result.rows[0];
    });
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "HALL_ROW_EXISTS", "Row label or display order already exists in this hall");
    throw error;
  }
}

export async function createSeats(pool: Pool, hallId: string, seats: SeatInput[]) {
  try {
    return await withTransaction(pool, async (client) => {
      const hall = await client.query("SELECT id FROM halls WHERE id = $1 AND status = 'ACTIVE' FOR UPDATE", [hallId]);
      if (!hall.rows[0]) throw new AppError(404, "HALL_NOT_FOUND", "Active hall was not found");
      const created = [];
      for (const seat of seats) {
        const result = await client.query(
          `INSERT INTO seats (hall_id, hall_row_id, seat_category_id, seat_number, seat_label, column_order)
           SELECT $1, r.id, c.id, $4, $5, $6
           FROM hall_rows r CROSS JOIN seat_categories c
           WHERE r.id = $2 AND r.hall_id = $1 AND r.is_active = true AND c.id = $3 AND c.is_active = true
           RETURNING id, hall_id, hall_row_id, seat_category_id, seat_number, seat_label, column_order, is_active, created_at, updated_at`,
          [hallId, seat.hallRowId, seat.seatCategoryId, seat.seatNumber, seat.seatLabel.trim(), seat.columnOrder],
        );
        if (!result.rows[0]) throw new AppError(400, "SEAT_REFERENCE_INVALID", "Seat row or active seat category was not found in this hall");
        created.push(result.rows[0]);
      }
      return created;
    });
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "SEAT_EXISTS", "Seat label, number, or column already exists in this hall row");
    throw error;
  }
}

export async function updateSeat(pool: Pool, id: string, input: { seatCategoryId?: string | undefined; seatNumber?: number | undefined; seatLabel?: string | undefined; columnOrder?: number | undefined; isActive?: boolean | undefined }) {
  try {
    return await withTransaction(pool, async (client) => {
      const found = await client.query<{ hall_id: string }>("SELECT hall_id FROM seats WHERE id = $1", [id]);
      const hallId = found.rows[0]?.hall_id;
      if (!hallId) throw new AppError(404, "SEAT_NOT_FOUND", "Seat was not found");
      await client.query("SELECT id FROM halls WHERE id = $1 FOR UPDATE", [hallId]);
      const updated = await client.query(
        `UPDATE seats s SET seat_category_id = COALESCE($2, s.seat_category_id),
           seat_number = COALESCE($3, s.seat_number), seat_label = COALESCE($4, s.seat_label),
           column_order = COALESCE($5, s.column_order), is_active = COALESCE($6, s.is_active)
         WHERE s.id = $1 AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM seat_categories c WHERE c.id = $2 AND c.is_active = true))
         RETURNING s.id, s.hall_id, s.hall_row_id, s.seat_category_id, s.seat_number, s.seat_label, s.column_order, s.is_active, s.created_at, s.updated_at`,
        [id, input.seatCategoryId ?? null, input.seatNumber ?? null, input.seatLabel?.trim() ?? null, input.columnOrder ?? null, input.isActive ?? null],
      );
      if (!updated.rows[0]) throw new AppError(400, "SEAT_CATEGORY_INVALID", "Active seat category was not found");
      return updated.rows[0];
    });
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "SEAT_EXISTS", "Seat label, number, or column already exists in this hall row");
    throw error;
  }
}

export async function getHallLayout(pool: Pool, hallId: string) {
  const hall = await pool.query<{ id: string; venue_id: string; name: string; hall_type: HallType }>(
    `SELECT h.id, h.venue_id, h.name, h.hall_type FROM halls h JOIN venues v ON v.id = h.venue_id
     JOIN cities c ON c.id = v.city_id WHERE h.id = $1 AND h.status = 'ACTIVE' AND v.status = 'ACTIVE' AND c.is_active = true`,
    [hallId],
  );
  const hallRow = hall.rows[0];
  if (!hallRow) throw new AppError(404, "HALL_NOT_FOUND", "Active hall was not found");
  const result = await pool.query<{ row_id: string; row_label: string; row_order: number; seat_id: string | null; seat_number: number | null; seat_label: string | null; column_order: number | null; category_id: string | null; category_code: string | null; category_name: string | null }>(
    `SELECT r.id AS row_id, r.label AS row_label, r.display_order AS row_order,
       s.id AS seat_id, s.seat_number, s.seat_label, s.column_order,
       c.id AS category_id, c.code AS category_code, c.name AS category_name
     FROM hall_rows r
     LEFT JOIN seats s ON s.hall_row_id = r.id AND s.is_active = true
     LEFT JOIN seat_categories c ON c.id = s.seat_category_id
     WHERE r.hall_id = $1 AND r.is_active = true
     ORDER BY r.display_order, s.column_order, s.seat_number`,
    [hallId],
  );
  const rows = new Map<string, { id: string; label: string; displayOrder: number; seats: Array<Record<string, unknown>> }>();
  for (const row of result.rows) {
    let output = rows.get(row.row_id);
    if (!output) {
      output = { id: row.row_id, label: row.row_label, displayOrder: row.row_order, seats: [] };
      rows.set(row.row_id, output);
    }
    if (row.seat_id) output.seats.push({ id: row.seat_id, seatNumber: row.seat_number, seatLabel: row.seat_label, columnOrder: row.column_order, category: { id: row.category_id, code: row.category_code, name: row.category_name } });
  }
  return { hall: { id: hallRow.id, venueId: hallRow.venue_id, name: hallRow.name, hallType: hallRow.hall_type }, rows: [...rows.values()] };
}
