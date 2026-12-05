import express from "express";
import cors from "cors";
import { env } from "./config/env";
import { allowedFrontendOrigins } from "./config/cors";
import { apiRouter } from "./routes";
import { getHealth, getReadiness } from "./controllers/health.controller";
import { errorHandler } from "./middleware/errorHandler";
import { requestId } from "./middleware/requestId";
import { securityHeaders } from "./middleware/securityHeaders";

export const app = express();
export function parseTrustProxy(value: string | undefined): number | boolean {
  if (value === "true") return 1;
  if (value === "false" || value === undefined) return false;
  const n = Number(value);
  if (Number.isInteger(n) && n > 0) return n;
  return false;
}

app.set("trust proxy", parseTrustProxy(process.env.TRUST_PROXY));

app.use(requestId);
app.use(
  cors({
    origin: allowedFrontendOrigins(env.nodeEnv, env.frontendUrl),
  }),
);
app.use(express.json({ limit: "2mb" }));
app.use(securityHeaders);

app.get("/health", getHealth);
app.get("/health/readiness", getReadiness);
app.use("/api/v1", apiRouter);

app.use(errorHandler);
