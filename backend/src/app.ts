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
app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);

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
