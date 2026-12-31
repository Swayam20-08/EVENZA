import type { Pool } from "pg";
import { AppError } from "../../utils/app-error";

export interface SeatCategory {
  id: string; code: string; name: string; description: string; displayOrder: number; isActive: boolean;
  createdAt: string; updatedAt: string;
}
interface CategoryRow {
  id: string; code: string; name: string; description: string; display_order: number; is_active: boolean;
  created_at: Date; updated_at: Date;
}
function convert(row: CategoryRow): SeatCategory {
  return { id: row.id, code: row.code, name: row.name, description: row.description, displayOrder: row.display_order, isActive: row.is_active, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() };
}
function duplicate(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function listSeatCategories(pool: Pool, includeInactive = false): Promise<SeatCategory[]> {
  const result = await pool.query<CategoryRow>(
    `SELECT id, code, name, description, display_order, is_active, created_at, updated_at
     FROM seat_categories ${includeInactive ? "" : "WHERE is_active = true"} ORDER BY display_order, name`,
  );
  return result.rows.map(convert);
}

export async function createSeatCategory(pool: Pool, input: { code: string; name: string; description?: string | undefined; displayOrder: number }): Promise<SeatCategory> {
  try {
    const result = await pool.query<CategoryRow>(
      `INSERT INTO seat_categories (code, name, description, display_order)
       VALUES ($1, $2, $3, $4) RETURNING id, code, name, description, display_order, is_active, created_at, updated_at`,
      [input.code.toUpperCase(), input.name.trim(), input.description ?? "", input.displayOrder],
    );
    return convert(result.rows[0]!);
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "SEAT_CATEGORY_EXISTS", "Seat category code or name already exists");
    throw error;
  }
}

export async function updateSeatCategory(pool: Pool, id: string, input: { code?: string | undefined; name?: string | undefined; description?: string | undefined; displayOrder?: number | undefined; isActive?: boolean | undefined }): Promise<SeatCategory> {
  try {
    const result = await pool.query<CategoryRow>(
      `UPDATE seat_categories SET code = COALESCE($2, code), name = COALESCE($3, name),
         description = COALESCE($4, description), display_order = COALESCE($5, display_order),
         is_active = COALESCE($6, is_active)
       WHERE id = $1 RETURNING id, code, name, description, display_order, is_active, created_at, updated_at`,
      [id, input.code?.toUpperCase() ?? null, input.name?.trim() ?? null, input.description ?? null, input.displayOrder ?? null, input.isActive ?? null],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(404, "SEAT_CATEGORY_NOT_FOUND", "Seat category was not found");
    return convert(row);
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "SEAT_CATEGORY_EXISTS", "Seat category code or name already exists");
    throw error;
  }
}
