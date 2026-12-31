import type { Pool, PoolClient } from "pg";

export async function withTransaction<T>(pool: Pool, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let open = false;
  let releaseError: Error | undefined;
  try {
    await client.query("BEGIN");
    open = true;
    const result = await operation(client);
    await client.query("COMMIT");
    open = false;
    return result;
  } catch (error) {
    if (open) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        releaseError = rollbackError instanceof Error ? rollbackError : new Error("Transaction rollback failed");
      }
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}
