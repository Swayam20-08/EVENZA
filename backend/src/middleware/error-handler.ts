import type { ErrorRequestHandler } from "express";
import { env } from "../config/env";
import { AppError } from "../utils/app-error";

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  const knownError = error instanceof AppError ? error : undefined;
  const malformedJson = error instanceof SyntaxError && typeof error === "object" && error !== null && "status" in error && error.status === 400 && "body" in error;
  const status = knownError?.status ?? (malformedJson ? 400 : 500);
  const code = knownError?.code ?? (malformedJson ? "INVALID_JSON" : "INTERNAL_ERROR");
  const message = knownError?.message ?? (malformedJson ? "Request body must contain valid JSON" : "Internal server error");
  if (!knownError && !malformedJson) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    console.error(JSON.stringify({ level: "error", message: detail, timestamp: new Date().toISOString() }));
  }

  response.status(status).json({
    error: { code, message },
  });
};
