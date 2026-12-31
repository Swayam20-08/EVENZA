import { Router } from "express";

export type DatabaseHealthCheck = () => Promise<void>;

export function createHealthRouter(checkDatabase: DatabaseHealthCheck): Router {
  const router = Router();

  router.get("/health", async (_request, response, next) => {
    try {
      await checkDatabase();
      response.status(200).json({ status: "ok", database: "connected" });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
