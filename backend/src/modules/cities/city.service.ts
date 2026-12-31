import type { Pool } from "pg";
import { AppError } from "../../utils/app-error";

export interface City {
  id: string;
  name: string;
  state: string;
  countryCode: string;
  timezone: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CityRow {
  id: string;
  name: string;
  state: string;
  country_code: string;
  timezone: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

function convert(row: CityRow): City {
  return { id: row.id, name: row.name, state: row.state, countryCode: row.country_code, timezone: row.timezone, isActive: row.is_active, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() };
}

function duplicate(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function listCities(pool: Pool, includeInactive = false): Promise<City[]> {
  const result = await pool.query<CityRow>(
    `SELECT id, name, state, country_code, timezone, is_active, created_at, updated_at
     FROM cities ${includeInactive ? "" : "WHERE is_active = true"} ORDER BY name, state`,
  );
  return result.rows.map(convert);
}

export async function createCity(pool: Pool, input: { name: string; state: string; countryCode: string; timezone: string }): Promise<City> {
  try {
    const result = await pool.query<CityRow>(
      `INSERT INTO cities (name, state, country_code, timezone)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, state, country_code, timezone, is_active, created_at, updated_at`,
      [input.name.trim(), input.state.trim(), input.countryCode.toUpperCase(), input.timezone],
    );
    return convert(result.rows[0]!);
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "CITY_EXISTS", "City already exists");
    throw error;
  }
}

export async function updateCity(pool: Pool, id: string, input: { name?: string | undefined; state?: string | undefined; countryCode?: string | undefined; timezone?: string | undefined; isActive?: boolean | undefined }): Promise<City> {
  const current = await pool.query<CityRow>("SELECT id, name, state, country_code, timezone, is_active, created_at, updated_at FROM cities WHERE id = $1", [id]);
  const row = current.rows[0];
  if (!row) throw new AppError(404, "CITY_NOT_FOUND", "City was not found");
  try {
    const result = await pool.query<CityRow>(
      `UPDATE cities SET name = $2, state = $3, country_code = $4, timezone = $5, is_active = $6
       WHERE id = $1 RETURNING id, name, state, country_code, timezone, is_active, created_at, updated_at`,
      [id, input.name?.trim() ?? row.name, input.state?.trim() ?? row.state, input.countryCode?.toUpperCase() ?? row.country_code, input.timezone ?? row.timezone, input.isActive ?? row.is_active],
    );
    return convert(result.rows[0]!);
  } catch (error) {
    if (duplicate(error)) throw new AppError(409, "CITY_EXISTS", "City already exists");
    throw error;
  }
}
