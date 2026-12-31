import type { Pool } from "pg";
import { AppError } from "../../utils/app-error";

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  created_at: Date;
  updated_at: Date;
}

function toCategory(row: CategoryRow): Category {
  return { id: row.id, name: row.name, slug: row.slug, description: row.description, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() };
}

export function categorySlug(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function listCategories(pool: Pool): Promise<Category[]> {
  const result = await pool.query<CategoryRow>(
    "SELECT id, name, slug, description, created_at, updated_at FROM event_categories ORDER BY name ASC",
  );
  return result.rows.map(toCategory);
}

export async function getCategory(pool: Pool, id: string): Promise<Category> {
  const result = await pool.query<CategoryRow>(
    "SELECT id, name, slug, description, created_at, updated_at FROM event_categories WHERE id = $1",
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new AppError(404, "CATEGORY_NOT_FOUND", "Category was not found");
  return toCategory(row);
}

export async function createCategory(pool: Pool, input: { name: string; description?: string | null | undefined }): Promise<Category> {
  const slug = categorySlug(input.name);
  if (!slug) throw new AppError(400, "INVALID_CATEGORY_NAME", "Category name cannot form a valid slug");
  try {
    const result = await pool.query<CategoryRow>(
      `INSERT INTO event_categories (name, slug, description)
       VALUES ($1, $2, $3)
       RETURNING id, name, slug, description, created_at, updated_at`,
      [input.name, slug, input.description ?? null],
    );
    return toCategory(result.rows[0]!);
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, "CATEGORY_EXISTS", "Category name or slug already exists");
    throw error;
  }
}

export async function updateCategory(pool: Pool, id: string, input: { name?: string | undefined; description?: string | null | undefined }): Promise<Category> {
  const current = await getCategory(pool, id);
  const name = input.name ?? current.name;
  const slug = categorySlug(name);
  if (!slug) throw new AppError(400, "INVALID_CATEGORY_NAME", "Category name cannot form a valid slug");
  try {
    const result = await pool.query<CategoryRow>(
      `UPDATE event_categories SET name = $2, slug = $3, description = $4
       WHERE id = $1
       RETURNING id, name, slug, description, created_at, updated_at`,
      [id, name, slug, input.description === undefined ? current.description : input.description],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(404, "CATEGORY_NOT_FOUND", "Category was not found");
    return toCategory(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, "CATEGORY_EXISTS", "Category name or slug already exists");
    throw error;
  }
}

export async function deleteCategory(pool: Pool, id: string): Promise<void> {
  try {
    const result = await pool.query("DELETE FROM event_categories WHERE id = $1", [id]);
    if (result.rowCount === 0) throw new AppError(404, "CATEGORY_NOT_FOUND", "Category was not found");
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23503") {
      throw new AppError(409, "CATEGORY_IN_USE", "Category cannot be deleted while events use it");
    }
    throw error;
  }
}
