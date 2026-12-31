import { z } from "zod";
import { pool } from "./pool";

async function main(): Promise<void> {
  try {
    const email = z.string().email().max(320).parse(process.argv[2]).toLowerCase();
    const result = await pool.query(
      `UPDATE users SET role = 'ADMIN'
       WHERE lower(email) = $1 AND status = 'ACTIVE'
       RETURNING id`,
      [email],
    );
    if (result.rowCount !== 1) {
      console.error(JSON.stringify({ level: "error", message: "No active account matched that email" }));
      process.exitCode = 1;
      return;
    }
    console.info(JSON.stringify({ level: "info", message: "Admin role granted" }));
  } catch (error) {
    const message = error instanceof z.ZodError ? "Provide a valid account email" : "Admin role could not be granted";
    console.error(JSON.stringify({ level: "error", message }));
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
