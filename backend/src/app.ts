import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import type { Pool } from "pg";
import { env } from "./config/env";
import { pool } from "./database/pool";
import { errorHandler } from "./middleware/error-handler";
import { createAuthRouter } from "./modules/auth/auth.routes";
import { createAdminRouter } from "./modules/admin/admin.routes";
import { createBookingRouter } from "./modules/bookings/booking.routes";
import { createCategoryRouter } from "./modules/categories/category.routes";
import { createCityRouter } from "./modules/cities/city.routes";
import { createEventRouter } from "./modules/events/event.routes";
import { createHallRouter } from "./modules/halls/hall.routes";
import { createHealthRouter } from "./modules/health/health.routes";
import { createSeatCategoryRouter } from "./modules/seat-categories/seat-category.routes";
import { createTicketRouter } from "./modules/tickets/ticket.routes";
import { createShowRouter } from "./modules/shows/show.routes";
import { createUsersRouter } from "./modules/users/users.routes";
import { createVenueRouter } from "./modules/venues/venue.routes";

export function createApp(checkDatabase: () => Promise<void>, database: Pool = pool) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.trustProxyHops);
  app.use(helmet());
  app.use(cors({ origin: env.frontendOrigin, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use("/api/v1", rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => response.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many requests; try again shortly" } }),
  }));
  app.use(createHealthRouter(checkDatabase));
  app.use("/api/v1/auth", createAuthRouter(database));
  app.use("/api/v1/users", createUsersRouter(database));
  app.use("/api/v1/categories", createCategoryRouter(database));
  app.use("/api/v1/events", createEventRouter(database));
  app.use("/api/v1/cities", createCityRouter(database));
  app.use("/api/v1/venues", createVenueRouter(database));
  app.use("/api/v1/halls", createHallRouter(database));
  app.use("/api/v1/seat-categories", createSeatCategoryRouter(database));
  app.use("/api/v1/shows", createShowRouter(database));
  app.use("/api/v1/bookings", createBookingRouter(database));
  app.use("/api/v1/tickets", createTicketRouter(database));
  app.use("/api/v1/admin", createAdminRouter(database));

  app.use((_request, response) => {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });
  app.use(errorHandler);
  return app;
}
