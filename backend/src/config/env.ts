import { resolve } from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), "../.env") });

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  JWT_ACCESS_SECRET: z.string().min(32),
  QR_TICKET_SECRET: z.string().min(32).optional(),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(120).default(30),
  DATABASE_URL: z.string().url().refine((value) => value.startsWith("postgresql://") || value.startsWith("postgres://"), "must be a PostgreSQL connection URL").optional(),
  TEST_DATABASE_URL: z.string().url().refine((value) => value.startsWith("postgresql://") || value.startsWith("postgres://"), "must be a PostgreSQL connection URL").optional(),
  POSTGRES_DB: z.string().min(1).optional(),
  POSTGRES_USER: z.string().min(1).optional(),
  POSTGRES_PASSWORD: z.string().min(1).optional(),
  POSTGRES_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  POSTGRES_HOST: z.string().min(1).optional(),
});

const result = environmentSchema.safeParse(process.env);
if (!result.success) {
  const details = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
  throw new Error(`Invalid environment configuration: ${details}`);
}

const config = result.data;
const derivedDatabaseUrl = config.POSTGRES_DB && config.POSTGRES_USER && config.POSTGRES_PASSWORD && config.POSTGRES_PORT
  ? `postgresql://${encodeURIComponent(config.POSTGRES_USER)}:${encodeURIComponent(config.POSTGRES_PASSWORD)}@${config.POSTGRES_HOST ?? "localhost"}:${config.POSTGRES_PORT}/${encodeURIComponent(config.POSTGRES_DB)}`
  : undefined;

if (!config.DATABASE_URL && !derivedDatabaseUrl) {
  if (config.NODE_ENV !== "test") throw new Error("Invalid environment configuration: set DATABASE_URL or all POSTGRES_* variables");
}

if (config.NODE_ENV === "test") {
  if (!config.TEST_DATABASE_URL) throw new Error("Invalid environment configuration: TEST_DATABASE_URL is required in test mode");
  const testDatabaseName = decodeURIComponent(new URL(config.TEST_DATABASE_URL).pathname.slice(1));
  if (!/(?:^|_)test$/.test(testDatabaseName)) throw new Error("Invalid environment configuration: test database name must end in _test");
}

export const env = {
  nodeEnv: config.NODE_ENV,
  port: config.PORT,
  frontendOrigin: config.FRONTEND_ORIGIN,
  trustProxyHops: config.TRUST_PROXY_HOPS,
  jwtAccessSecret: config.JWT_ACCESS_SECRET,
  qrTicketSecret: config.QR_TICKET_SECRET ?? config.JWT_ACCESS_SECRET,
  accessTokenTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
  refreshTokenTtlDays: config.REFRESH_TOKEN_TTL_DAYS,
  passwordResetTtlMinutes: config.PASSWORD_RESET_TTL_MINUTES,
  databaseUrl: config.NODE_ENV === "test" ? config.TEST_DATABASE_URL! : config.DATABASE_URL ?? derivedDatabaseUrl!,
};
