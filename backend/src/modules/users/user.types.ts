import type { UserRole } from "../../types/auth";

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: "ACTIVE" | "DISABLED";
  createdAt: string;
}

export interface UserRow {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  status: "ACTIVE" | "DISABLED";
  created_at: Date;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}
